using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public record StartPayment(Guid RequestId,long ExpectedIrr);
public record VerifyPayment(Guid PaymentId,string? Authority=null,string? Simulation=null);
public record GatewayResult(string State,string? Reference=null);
public interface IGuestGateway
{
    string Provider {get;}
    bool Enabled {get;}
    bool Sandbox {get;}
    bool Simulated {get;}
    string? Redirect(string authority);
    Task<string?> Create(Payments payment,CancellationToken ct);
    Task<GatewayResult> Verify(Payments payment,string authority,string? simulation,CancellationToken ct);
}

public record GuestPaymentRow(Guid Id,string Provider,string Status,long AmountIrr,DateTime CreatedUtc,string? Reference,DateTime? PaidUtc,long ReturnedIrr);
public record PaymentPage(Guid BookingId,long AmountIrr,string State,bool Enabled,bool Sandbox,bool Simulated,
    string Provider,string? RedirectUrl,GuestPaymentRow[] Attempts);

public sealed record PaymentContext(Reservation Booking,List<Payments> Attempts,List<PaymentTransactions> Entries,bool Entered,bool Review);
public interface IGuestPaymentStore
{
    Task<PaymentContext> PaymentContext(Guid id,string guest,bool locked,CancellationToken ct);
    Task<T> PaymentChange<T>(Guid id,string guest,Func<PaymentContext,Task<T>> action,CancellationToken ct);
    Task PostCapture(PaymentContext context,PaymentTransactions entry,bool review,CancellationToken ct);
    void RecordPaymentEvent(Payments payment,string guest,string action,DateTime now,PaymentTransactions? entry=null);
}
public sealed class GuestPaymentHandler(IGuestPaymentStore db,IGuestGateway gateway,WorkspaceHandler clock,TimeProvider time)
{
    static string Guest(Actor a)=>a.Role=="guest"?a.Id:throw new RequestError("دسترسی ندارید",403);
    DateTime Now=>time.GetUtcNow().UtcDateTime;
    bool Eligible(PaymentContext c)=>c.Booking.Status=="confirmed" && c.Booking.Arrival>=clock.Today && !c.Entered;
    static string? Token(PaymentContext c,Payments p)=>c.Entries.FirstOrDefault(x=>x.PaymentId==p.Id&&x.Provider==p.Provider&&
        x.Kind=="authorize"&&x.ExternalId.StartsWith("AUTH-")&&x.AmountIrr==p.AmountIrr)?.ExternalId[5..];
    static bool Settled(Payments p)=>p.Status is "paid" or "partial" or "refunded";
    PaymentPage Page(PaymentContext c)
    {
        var b=c.Booking;
        var list=c.Attempts.OrderByDescending(Settled).ThenByDescending(p=>p.Status=="pending").ThenByDescending(p=>p.CreatedUtc).ToArray();
        var rows=list.Select(p=>{
            var captures=c.Entries.Where(x=>x.PaymentId==p.Id&&x.Kind=="capture"&&x.Status=="success").ToArray();
            var cap=captures.Length==1&&captures[0].AmountIrr==p.AmountIrr&&captures[0].Provider==p.Provider?captures[0]:null;
            var returned=c.Entries.Where(x=>x.PaymentId==p.Id&&x.Kind=="refund"&&x.Status=="success").Sum(x=>x.AmountIrr);
            return new GuestPaymentRow(p.Id,p.Provider,p.Status,p.AmountIrr,p.CreatedUtc,cap?.ExternalId,cap?.CreatedUtc,returned);
        }).ToArray();
        var p=list.FirstOrDefault();
        var authority=p==null?null:Token(c,p);
        var state=p!=null&&Settled(p)?p.Status:!Eligible(c)?b.Status=="requested"?"waiting":"closed":
            !gateway.Enabled?"disabled":p?.Status=="pending"?
            p.Provider!=gateway.Provider||p.AmountIrr!=b.TotalIrr?"review":
            authority!=null?"pending":p.RequestKey.StartsWith("guest-")?
                p.CreatedUtc<Now.AddMinutes(-2)?"stalled":"processing":"review":"ready";
        if(c.Review||list.Count(x=>Settled(x)||x.Status=="pending")>1||
            list.Any(x=>Settled(x)&&(x.AmountIrr!=b.TotalIrr||rows.First(r=>r.Id==x.Id).Reference==null))||
            c.Entries.Any(x=>x.Kind=="capture"&&x.Status=="success"&&!list.Any(p=>p.Id==x.PaymentId&&Settled(p)))||
            p!=null&&Settled(p)&&b.Status=="cancelled"&&p.Status!="refunded")state="review";
        return new(b.Id,b.TotalIrr,state,gateway.Enabled,gateway.Sandbox,gateway.Simulated,gateway.Provider,
            state=="pending"?gateway.Redirect(authority!):null,rows);
    }
    public async Task<PaymentPage> Read(Actor a,Guid id,CancellationToken ct)=>
        Page(await db.PaymentContext(id,Guest(a),false,ct));

    public async Task<PaymentPage> Start(Actor a,Guid id,StartPayment command,CancellationToken ct)
    {
        var guest=Guest(a);
        if(!gateway.Enabled)throw new RequestError("درگاه پرداخت فعال نیست",503);
        if(command.RequestId==Guid.Empty)throw new RequestError("شناسه تلاش پرداخت معتبر نیست");
        var key="guest-"+command.RequestId.ToString("N");
        Payments? created=await db.PaymentChange<Payments?>(id,guest,c=>{
            if(c.Booking.TotalIrr!=command.ExpectedIrr||command.ExpectedIrr<=0)
                throw new RequestError("مبلغ رزرو تغییر کرده است. دوباره بررسی کنید.",409);
            if(c.Attempts.Any(x=>x.RequestKey==key))return Task.FromResult<Payments?>(null);
            var view=Page(c);
            if(view.State=="stalled"){
                var stale=c.Attempts.Single(x=>x.Id==view.Attempts[0].Id);
                stale.Status="expired";
                db.RecordPaymentEvent(stale,guest,"expired",Now);
            }else if(view.State!="ready"){
                if(view.State is "pending" or "processing" or "paid")return Task.FromResult<Payments?>(null);
                throw new RequestError("این رزرو در وضعیت قابل پرداخت نیست.",409);
            }
            var p=new Payments{BookingId=id,AmountIrr=c.Booking.TotalIrr,Provider=gateway.Provider,RequestKey=key,Status="pending",CreatedUtc=Now};
            db.RecordPaymentEvent(p,guest,"started",Now);
            return Task.FromResult<Payments?>(p);
        },ct);
        if(created==null)return await Read(a,id,ct);
        // No database lock is held during the provider request. Never expose an uncommitted authority.
        var authority=await gateway.Create(created,ct);
        await db.PaymentChange(id,guest,c=>{
            var p=c.Attempts.Single(x=>x.Id==created.Id);
            if(p.Status!="pending")return Task.FromResult(false);
            if(authority==null||!Eligible(c)){
                p.Status="failed";
                db.RecordPaymentEvent(p,guest,"failed",Now);
            }else db.RecordPaymentEvent(p,guest,"authorized",Now,new PaymentTransactions{PaymentId=p.Id,Provider=p.Provider,
                AmountIrr=p.AmountIrr,CreatedUtc=Now,Kind="authorize",Status="pending",ExternalId="AUTH-"+authority});
            return Task.FromResult(true);
        },ct);
        return await Read(a,id,ct);
    }

    public async Task<PaymentPage> Verify(Actor a,Guid id,VerifyPayment command,CancellationToken ct)
    {
        var guest=Guest(a);
        var context=await db.PaymentContext(id,guest,false,ct);
        var attempt=context.Attempts.SingleOrDefault(p=>p.Id==command.PaymentId)??throw new RequestError("پرداخت پیدا نشد",404);
        if(attempt.Status!="pending")return Page(context);
        var token=Token(context,attempt);
        if(!gateway.Enabled||attempt.Provider!=gateway.Provider||token==null||command.Authority!=null&&command.Authority!=token||
           command.Simulation!=null&&!gateway.Simulated)throw new RequestError("شناسه یا درگاه پرداخت معتبر نیست.",409);
        if(gateway.Simulated&&!Eligible(context))throw new RequestError("مهلت پرداخت پایان یافته است.",409);
        var result=await gateway.Verify(attempt,token,command.Simulation,ct);
        if(result.State=="unknown")throw new RequestError("نتیجه پرداخت قطعی نیست. بدون پرداخت دوباره، وضعیت را استعلام کنید.",503);
        await db.PaymentChange(id,guest,async c=>{
            var p=c.Attempts.Single(x=>x.Id==attempt.Id);
            if(p.Status!="pending")return false;
            if(Token(c,p)!=token||p.AmountIrr!=attempt.AmountIrr||p.Provider!=attempt.Provider)
                throw new RequestError("اطلاعات پرداخت تغییر کرده است.",409);
            var accepted=result.State=="paid"&&!string.IsNullOrWhiteSpace(result.Reference);
            var now=Now;
            var review=!Eligible(c)||p.AmountIrr!=c.Booking.TotalIrr||c.Attempts.Any(Settled);
            var entry=new PaymentTransactions{PaymentId=p.Id,Provider=p.Provider,CreatedUtc=now,AmountIrr=p.AmountIrr,
                Kind=accepted?"capture":"void",Status="success",ExternalId=accepted?result.Reference!:"VOID-"+p.Id.ToString("N")};
            var authorization=c.Entries.Single(x=>x.PaymentId==p.Id&&x.Kind=="authorize");
            authorization.Status=accepted?"success":"failed";
            p.Status=accepted?"paid":"failed";
            db.RecordPaymentEvent(p,guest,p.Status,now,entry);
            if(accepted)await db.PostCapture(c,entry,review,ct);
            return true;
        },ct);
        return await Read(a,id,ct);
    }
}
