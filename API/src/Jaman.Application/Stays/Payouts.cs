using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public sealed record PayoutPolicy(bool Enabled,int DelayDays);
public record PayoutQuery(string? Q,string? Status,string? HostId,DateOnly? From,DateOnly? To,int Page=1);
public record PayoutFilter(PayoutQuery Query,DateTime? Start,DateTime? End);
public record PayoutCommand(Guid Id,Guid SettlementId,int Revision,string Action,string Reason,string Fingerprint);
public record PayoutExport(PayoutQuery? Filter,string Reason);
public record PayoutRow(Guid Id,string HostId,string Name,string WalletCode,string LastFour,string AmountIrr,
    string State,int Revision,DateTime CreatedUtc,DateTime? PaidUtc,int Items,bool Verified);
public record PayoutPage(int Total,int Page,int Size,object Groups,PayoutRow[] Items);
public record PayoutItem(Guid BookingId,string Title,DateOnly Departure,string GrossIrr,string? FeeIrr,string AmountIrr,
    Guid? PaymentId,bool Matched);
public record PayoutCheck(string Title,bool Passed);
public record PayoutFile(Settlements Request,string Name,string WalletCode,string LastFour,string BalanceIrr,
    string ReservedIrr,string CoverIrr,string Fingerprint,PayoutItem[] Items,PayoutCheck[] Checks,PayoutDecision[] History,bool Posted);
public interface IPayoutStore
{
    Task<PayoutPage> PayoutList(PayoutFilter filter,bool export,CancellationToken ct);
    Task<PayoutFile> PayoutReview(Guid id,PayoutPolicy policy,DateOnly today,CancellationToken ct);
    Task ApplyPayout(Actor actor,PayoutCommand command,PayoutPolicy policy,DateOnly today,CancellationToken ct);
    Task LogExport(AuditEntry item,CancellationToken ct);
}

public sealed class PayoutHandler(IPayoutStore store,PayoutPolicy policy,WorkspaceHandler workspace,IFinanceWorkbook workbook)
{
    static void Check(Actor actor,string permission="payouts.read")
    {
        if(!actor.Can("payouts.read") || !actor.Can(permission))throw new RequestError("مجوز این عملیات تسویه را ندارید",403);
    }
    static string Reason(string? raw)
    {
        if(raw?.Trim() is not {Length:>=5 and <=500})throw new RequestError("دلیل را بین ۵ تا ۵۰۰ نویسه بنویسید");
        return raw.Trim();
    }
    static PayoutFilter Filter(PayoutQuery query)
    {
        if(query.Page is <1 or >1000000 || query.Q?.Length>100 || query.HostId?.Length>80 ||
            query.From>query.To || query.From?.Year is <1900 or >9998 || query.To?.Year is <1900 or >9998 ||
            query.Status is not (null or "waiting" or "reviewed" or "held" or "approved" or "rejected" or "paid" or "failed" or "cancelled"))
            throw new RequestError("فیلتر تسویه معتبر نیست");
        return new(query with {Q=query.Q?.Trim()},query.From is {} a?ActivityHandler.Midnight(a):null,
            query.To is {} b?ActivityHandler.Midnight(b.AddDays(1)):null);
    }
    public Task<PayoutPage> List(Actor actor,PayoutQuery query,CancellationToken ct)
    {
        Check(actor);
        return store.PayoutList(Filter(query),false,ct);
    }
    public async Task<object> Mine(Actor actor,int page,CancellationToken ct,string? q=null,string? status=null,DateOnly? from=null,DateOnly? to=null)
    {
        if(actor.Role!="host")throw new RequestError("دسترسی ندارید",403);
        var list=await store.PayoutList(Filter(new(ListQuery.Term(q),status,actor.Id,from,to,page)),false,ct);
        return new {list.Page,list.Size,list.Total,Items=list.Items.Select(x=>new{x.Id,x.AmountIrr,x.LastFour,x.State,x.CreatedUtc,x.PaidUtc})};
    }

    public async Task<object> Detail(Actor actor,Guid id,CancellationToken ct)
    {
        Check(actor);
        var file=await store.PayoutReview(id,policy,workspace.Today,ct);
        var x=file.Request;
        var reasons=actor.Can("payouts.review") || actor.Can("payouts.approve");
        return new {x.Id,x.UserId,x.WalletId,x.Stage,x.Status,x.CreatedUtc,x.PaidUtc,x.Revision,AmountIrr=x.AmountIrr.ToString(),
            file.Name,file.WalletCode,file.LastFour,file.BalanceIrr,file.ReservedIrr,file.CoverIrr,file.Fingerprint,
            file.Items,file.Checks,policy.Enabled,policy.DelayDays,
            Actions=Actions(actor,file,policy),
            History=file.History.Select(r=>new{r.Revision,r.ActorId,r.Action,r.AtUtc,r.LastFour,AmountIrr=r.AmountIrr.ToString(),Reason=reasons?r.Reason:null})};
    }

    public static string[] Actions(Actor actor,PayoutFile file,PayoutPolicy policy)
    {
        var x=file.Request;
        if(!policy.Enabled || file.Posted || x.Status!="pending" || actor.Id==x.UserId || x.PaidUtc!=null)return [];
        var canReview=actor.Can("payouts.review");
        var canApprove=actor.Can("payouts.approve");
        var clear=file.Checks.All(c=>c.Passed);
        var actions=new List<string>();
        if(x.Stage=="waiting" && canReview && clear)actions.Add("review");
        if(x.Stage=="reviewed" && clear && canApprove && file.History.FirstOrDefault() is {Action:"review"} first &&
            first.ActorId!=actor.Id && first.Fingerprint==file.Fingerprint)actions.Add("approve");
        if(x.Stage is "waiting" or "reviewed" or "approved" && (canReview||canApprove))actions.Add("hold");
        if(x.Stage=="held" && canReview)actions.Add("resume");
        if(x.Stage is "waiting" or "held" or "reviewed" && canReview)actions.Add("reject");
        return actions.ToArray();
    }
    public Task Change(Actor actor,PayoutCommand command,CancellationToken ct)
    {
        Check(actor);
        if(!policy.Enabled)throw new RequestError("تصمیم‌گیری تسویه در این محیط غیرفعال است",403);
        if(command.Id==Guid.Empty || command.SettlementId==Guid.Empty || command.Revision<0 ||
           command.Fingerprint is not {Length:64} || command.Action is not ("review" or "approve" or "hold" or "resume" or "reject"))
            throw new RequestError("عملیات نامعتبر است");
        Check(actor,command.Action=="approve" || command.Action=="hold" && actor.Can("payouts.approve")?"payouts.approve":"payouts.review");
        return store.ApplyPayout(actor,command with {Reason=Reason(command.Reason)},policy,workspace.Today,ct);
    }
    public async Task<string> Export(Actor actor,PayoutExport command,CancellationToken ct)
    {
        Check(actor,"payouts.export");
        var reason=Reason(command.Reason);
        var rows=await store.PayoutList(Filter(command.Filter??throw new RequestError("فیلتر الزامی است")),true,ct);
        if(rows.Total==0)throw new RequestError("ردیفی برای دریافت وجود ندارد");
        var file=workbook.PayoutSheet(rows.Items);
        await store.LogExport(new AuditEntry(Guid.NewGuid(),actor.Id,"payout.export",Guid.Empty,DateTime.UtcNow,reason)
            {Target=rows.Total+" ردیف"},ct);
        return file;
    }
}
