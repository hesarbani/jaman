using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public record RefundPolicy(bool Enabled,bool Demo);
public record RefundQuery(string? Q,string? Status,DateOnly? From,DateOnly? To,int Page=1);
public record RefundFilter(RefundQuery Query,DateTime? Start,DateTime? End);
public record RefundExport(RefundQuery? Filter,string Reason);
public record RefundCommand(Guid Id,Guid PaymentId,Guid? RefundId,int Revision,string Action,string Reason,string AmountIrr,string Fingerprint);
public record RefundRow(Guid Id,Guid PaymentId,Guid BookingId,string Title,string Payer,string Provider,string State,
    DateTime CreatedUtc,string AmountIrr,string? Reference,string? Gateway);
public record RefundPage(int Page,int Size,int Total,object Groups,RefundRow[] Items);
public record RefundFile(MoneyRow Payment,Refunds? Request,RefundDecision[] History,long Captured,long Returned,long PolicyLimit,
    long Pending,long Available,string? CancellationReason,Guid? CancellationId,string Fingerprint,string[] Blocks,
    PaymentTransactions? Transaction,LedgerTransfers? Source);
public interface IRefundStore
{
    Task<RefundPage> RefundList(RefundFilter filter,bool export,CancellationToken ct);
    Task<RefundFile> InspectRefund(Guid id,bool payment,CancellationToken ct);
    Task ChangeRefund(Actor actor,RefundCommand command,long amount,RefundPolicy policy,CancellationToken ct);
    Task LogExport(AuditEntry item,CancellationToken ct);
}
public sealed class RefundHandler(IRefundStore store,RefundPolicy policy,IFinanceWorkbook workbook)
{
    static void Check(Actor a,string permission="refunds.read")
    {
        if(!a.Can("refunds.read") || !a.Can(permission))throw new RequestError("دسترسی به این عملیات استرداد ندارید",403);
    }
    static string Reason(string? reason)=>reason?.Trim() is {Length:>=5 and <=500} value?value:
        throw new RequestError("دلیل را بین ۵ تا ۵۰۰ نویسه بنویسید");
    static RefundFilter Filter(RefundQuery q)
    {
        if(q.Page is <1 or >1000000 || q.Q?.Length>100 || q.From>q.To || q.From?.Year is <1900 or >9998 ||
            q.To?.Year is <1900 or >9998 || q.Status is not (null or "waiting" or "reviewed" or "approved" or "held" or "paid" or "failed" or "rejected" or "candidate"))
            throw new RequestError("فیلتر نامعتبر است");
        return new(q with {Q=q.Q?.Trim()},q.From is {} a?ActivityHandler.Midnight(a):null,q.To is {} b?ActivityHandler.Midnight(b.AddDays(1)):null);
    }
    public Task<RefundPage> List(Actor actor,RefundQuery query,CancellationToken ct)
    {
        Check(actor);
        return store.RefundList(Filter(query),false,ct);
    }
    public static string State(Refunds? r)=>r==null?"candidate":r.Status=="pending" || r.Stage=="rejected"?r.Stage:r.Status;
    public static string[] Actions(Actor actor,RefundFile f,RefundPolicy policy)
    {
        var p=f.Payment;
        var r=f.Request;
        if(!policy.Enabled || actor.Id==p.Owner || actor.Id==p.Guest || r?.TransactionId!=null || r!=null && r.Status!="pending")return [];
        var review=actor.Can("refunds.review");
        var approve=actor.Can("refunds.approve");
        var clear=f.Blocks.Length==0;
        if(r==null)return clear && review?["request"]:[];
        var first=f.History.FirstOrDefault();
        var actions=new List<string>();
        if(r.Stage=="waiting" && clear && review)actions.Add("review");
        if(r.Stage=="reviewed" && clear && approve && first is {Action:"request" or "review"} && first.ActorId!=actor.Id &&
            !f.History.Any(x=>x.Action=="request" && x.ActorId==actor.Id))actions.Add("approve");
        if(r.Stage=="approved" && clear && policy.Demo && approve && f.Source!=null && first?.Action=="approve")actions.Add("simulate");
        if(r.Stage!="held" && (review || approve))actions.Add("hold");
        if(r.Stage=="held" && review)actions.Add("resume");
        if(r.Stage!="approved" && approve)actions.Add("reject");
        return actions.ToArray();
    }
    public async Task<object> Detail(Actor actor,Guid id,bool payment,CancellationToken ct)
    {
        Check(actor);
        var f=await store.InspectRefund(id,payment,ct);
        var r=f.Request;
        var p=f.Payment;
        var notes=actor.Can("refunds.review") || actor.Can("refunds.approve");
        return new {p.PaymentId,p.BookingId,p.Payer,p.Title,p.Host,p.Provider,PaymentStatus=p.Status,PaymentIrr=p.AmountIrr.ToString(),
            RefundId=r?.Id,State=State(r),Revision=r?.Revision??0,AmountIrr=(r?.AmountIrr??f.Available).ToString(),CreatedUtc=r?.CreatedUtc??p.AtUtc,
            CapturedIrr=f.Captured.ToString(),ReturnedIrr=f.Returned.ToString(),PendingIrr=f.Pending.ToString(),LimitIrr=f.PolicyLimit.ToString(),
            AvailableIrr=f.Available.ToString(),CancellationReason=notes?f.CancellationReason:null,f.Fingerprint,f.Blocks,policy.Enabled,
            Gateway=f.Transaction?.Status,Reference=f.Transaction?.ExternalId,ProcessedUtc=f.Transaction?.CreatedUtc,
            Actions=Actions(actor,f,policy),History=f.History.Select(x=>new{x.Revision,x.Action,x.ActorId,x.AtUtc,Reason=notes?x.Reason:null})};
    }
    public Task Change(Actor actor,RefundCommand c,CancellationToken ct)
    {
        Check(actor);
        if(!policy.Enabled)throw new RequestError("تصمیم‌گیری استرداد غیرفعال است",403);
        if(c.Id==Guid.Empty || c.PaymentId==Guid.Empty || c.Revision<0 || c.Fingerprint is not {Length:64} ||
            c.Action is not ("request" or "review" or "approve" or "reject" or "hold" or "resume" or "simulate") ||
            (c.Action=="request")!=(c.RefundId==null) || c.AmountIrr is not {Length:>0 and <=19} ||
            !c.AmountIrr.All(char.IsAsciiDigit) || !long.TryParse(c.AmountIrr,out var amount) || amount<=0)
            throw new RequestError("عملیات یا مبلغ استرداد معتبر نیست");
        Check(actor,c.Action is "approve" or "reject" or "simulate" || c.Action=="hold" && actor.Can("refunds.approve")?"refunds.approve":"refunds.review");
        return store.ChangeRefund(actor,c with {Reason=Reason(c.Reason)},amount,policy,ct);
    }
    public async Task<string> Export(Actor actor,RefundExport command,CancellationToken ct)
    {
        Check(actor,"refunds.export");
        var reason=Reason(command.Reason);
        var filter=Filter(command.Filter??throw new RequestError("فیلتر الزامی است"));
        if(filter.Query.Status=="candidate")throw new RequestError("خروجی فقط برای درخواست‌های ثبت‌شده است");
        var list=await store.RefundList(filter,true,ct);
        if(list.Total==0)throw new RequestError("ردیفی یافت نشد");
        var file=workbook.RefundSheet(list.Items);
        await store.LogExport(new AuditEntry(Guid.NewGuid(),actor.Id,"refund.export",Guid.Empty,DateTime.UtcNow,reason){Target=list.Total+" ردیف"},ct);
        return file;
    }
}
