using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Infrastructure.Persistence;

internal static class ActivityAudit
{
    // Match route templates, never persist raw URLs, request bodies, credentials or search text.
    static string? Operation(HttpContext http)
    {
        var route=(http.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText;
        var read=HttpMethods.IsGet(http.Request.Method);
        return route switch
        {
            "/api/v1/admin/financial-reports" => "financialreport.read",
            "/api/v1/admin/financial-reports/export" => "financialreport.export",
            "/api/v1/admin/reconciliation" => read?"reconciliation.list":"reconciliation.change",
            "/api/v1/admin/reconciliation/{id:guid}" => "reconciliation.read",
            "/api/v1/admin/reconciliation/preview" => "reconciliation.preview",
            "/api/v1/admin/reconciliation/export" => "reconciliation.export",
            "/api/v1/admin/refunds" => read?"refund.list":"refund.change",
            "/api/v1/admin/refunds/{id:guid}" => "refund.read",
            "/api/v1/admin/refunds/export" => "refund.export",
            "/api/v1/admin/payouts" => read?"payout.list":"payout.change",
            "/api/v1/admin/payouts/{id:guid}" => "payout.read",
            "/api/v1/admin/payouts/export" => "payout.export",
            "/api/v1/admin/commissions" => read?"commission.list":"commission.change",
            "/api/v1/admin/commissions/export" => "commission.export",
            "/api/v1/admin/commissions/preview" => "commission.preview",
            "/api/v1/admin/wallets" => "wallet.list",
            "/api/v1/admin/wallets/requests" => "wallet.requests",
            "/api/v1/admin/wallets/{id:guid}" => "wallet.read",
            "/api/v1/admin/wallets/change" => "wallet.change",
            "/api/v1/admin/wallets/export" => "wallet.export",
            "/api/v1/admin/payments" => "payment.list",
            "/api/v1/admin/payments/{id:guid}" => "payment.read",
            "/api/v1/admin/payments/review" => "payment.review",
            "/api/v1/admin/payments/export" => "payment.export",
            "/api/v1/admin/activity" => "audit.read",
            "/api/v1/admin/activity/export" => "audit.export",
            "/api/v1/admin/accounts" => "account.list",
            "/api/v1/admin/users/{id}" => "account.read",
            "/api/v1/admin/users/{id}/history" => "account.history",
            "/api/v1/admin/users/{id}/status" => "account.change",
            "/api/v1/admin/hosts" => "host.list",
            "/api/v1/admin/hosts/{id}/history" => "host.history",
            "/api/v1/admin/hosts/{id}/status" => "host.change",
            "/api/v1/admin/notifications"=>read?"broadcast.list":"broadcast.change",
            "/api/v1/admin/ownership"=>read?"ownership.list":"ownership.change",
            "/api/v1/admin/verification"=>read?"verification.list":"verification.change",
            "/api/v1/admin/ai"=>read?null:"ai.change",
            "/api/v1/admin/backup"=>read?null:"backup.change",
            "/api/v1/admin/monitoring"=>read?null:"monitoring.ack",
            "/api/v1/admin/integrations"=>read?"integration.list":"integration.change",
            "/api/v1/admin/blog"=>read?"blog.list":"blog.change",
            "/api/v1/admin/content"=>read?"content.list":"content.change",
            "/api/v1/admin/disputes" => read?"dispute.list":"dispute.change",
            "/api/v1/admin/campaigns" => read?"campaign.list":"campaign.change",
            "/api/v1/admin/reviews" => read?"review.list":"review.change",
            "/api/v1/admin/amenities" => read?"amenity.list":"amenity.change",
            "/api/v1/admin/locations" => read?"location.list":"location.change",
            "/api/v1/admin/roles" => read?"role.read":"role.change",
            "/api/v1/admin/sessions" => "session.read",
            "/api/v1/admin/sessions/revoke" => "session.revoke",
            "/api/v1/admin/fraud" => read?"fraud.list":"fraud.change",
            "/api/v1/admin/fraud/{id:guid}" => "fraud.read",
            "/api/v1/stays/{id:guid}/review" => "stay.review",
            "/api/v1/bookings/{id:guid}" => "booking.change",
            "/api/v1/tickets/{id:guid}" => read?"ticket.read":"ticket.change",
            "/api/v1/auth/logout" => "session.logout",
            _ => null
        };
    }

    public static async ValueTask<object?> Execute(EndpointFilterInvocationContext context, EndpointFilterDelegate next,
        Actor actor, Guid session, string requestId)
    {
        if(actor.Role!="admin") return await next(context);
        var http=context.HttpContext;
        var operation=Operation(http);
        if(operation==null)return await next(context);
        var scan=operation=="fraud.change" && context.Arguments.OfType<ReviewCommand>().Any(c=>c.Action=="scan");
        if(scan)operation="fraud.scan";
        object? result;
        try { result=await next(context); }
        catch(RequestError e)
        {
            await Record(http,actor,operation,e.Code,session,requestId);
            throw;
        }
        catch(Exception e) when (e is not OperationCanceledException)
        {
            await Record(http,actor,operation,500,session,requestId);
            throw;
        }
        var code=(result as IStatusCodeHttpResult)?.StatusCode??200;
        // Domain changes write their own audit rows in the same transaction.
        if(HttpMethods.IsGet(http.Request.Method) || scan || operation=="reconciliation.preview" || code>=400)
            await Record(http,actor,operation,code,session,requestId);
        return result;
    }

    public static async Task Record(HttpContext http,Actor actor,string action,int code,Guid? session,string requestId)
    {
        if(actor.Role!="admin")return;
        // Failed commands may have uncommitted changes. Never save them along with the failure event.
        await using var scope=http.RequestServices.CreateAsyncScope();
        var db=scope.ServiceProvider.GetRequiredService<JamanDbContext>();
        var id=http.Request.RouteValues["id"]?.ToString();
        Guid.TryParse(id,out var resource);
        var target=id is {Length:>0 and <=80} && id.All(c=>char.IsAsciiLetterOrDigit(c)||c is '-' or '_')?id:null;
        db.AuditActor=actor;
        db.AuditRequest=requestId;
        db.Add(new AuditEntry(Guid.NewGuid(),actor.Id,action,resource,DateTime.UtcNow,"")
        { Target=target, StatusCode=code,SessionId=session });
        await db.SaveChangesAsync(CancellationToken.None);
    }
}
