using System.Text.Json.Serialization;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public record FinanceQuery(string View="payments",string? Q=null,string? Status=null,string? Kind=null,
    string? Review=null,string? Provider=null,DateOnly? From=null,DateOnly? To=null,
    int Page=1,int Size=10,string? Guest=null);
public record FinanceFilter(FinanceQuery Query,DateTime? Start,DateTime? End);
public record FinanceExport(FinanceQuery? Filter,string? Reason);
public record ReviewPayment(Guid PaymentId,int Revision,string? State,string? Reason);

public sealed class MoneyRow
{
    public Guid Id {get;init;}
    public Guid PaymentId {get;init;}
    public Guid BookingId {get;init;}
    public string Title {get;init;}="";
    public string Guest {get;init;}="";
    public string Payer {get;init;}="";
    public string Owner {get;init;}="";
    public string Host {get;init;}="";
    public string Provider {get;init;}="";
    public string? Reference {get;init;}
    public string Kind {get;init;}="";
    public string Status {get;init;}="";
    [JsonNumberHandling(JsonNumberHandling.WriteAsString)]
    public long AmountIrr {get;init;}
    public DateTime AtUtc {get;init;}
    public string? Review {get;init;}
    public bool Mismatch {get;init;}
}

public record MoneyGroup(string Status,string Kind,int Count,string AmountIrr);
public record FinancePage(int Total,int Page,int Size,MoneyGroup[] Groups,MoneyRow[] Items);
public interface IFinanceStore
{
    Task<FinancePage> FinanceList(FinanceFilter filter,bool export,CancellationToken ct);
    Task<object?> PaymentDetail(Guid id,bool history,CancellationToken ct);
    Task<PaymentReview?> LastReview(Guid id,CancellationToken ct);
    Task SaveFinance(AuditEntry log,PaymentReview? review,CancellationToken ct);
}
public interface IFinanceWorkbook
{
    string BankSheet(ReconciliationFile file);
    string RefundSheet(RefundRow[] rows);
    string PayoutSheet(PayoutRow[] rows);
    string CommissionSheet(Allocation[] entries);
    string Create(MoneyRow[] rows);
    string Statement(Guid id,WalletEntry[] entries);
}

public sealed class FinanceHandler(IFinanceStore db,IFinanceWorkbook workbook)
{
    static void Check(Actor actor,string permission="payments.read")
    {
        if(!actor.Can("payments.read") || !actor.Can(permission))
            throw new RequestError("مجوز این عملیات مالی را ندارید",403);
    }
    static string Reason(string? reason)
    {
        var text=reason?.Trim();
        if(text is not {Length:>=5 and <=500})throw new RequestError("دلیل را بین ۵ تا ۵۰۰ نویسه بنویسید");
        return text;
    }
    static FinanceFilter Filter(FinanceQuery q)
    {
        if(q.View is not ("transactions" or "payments" or "reviews") || q.Page is <1 or >1000000 ||
           q.Size is not (10 or 20 or 50) || q.Q?.Length>160 || q.Provider?.Length>60 || q.Guest?.Length>80 ||
           q.From?.Year is <1900 or >9998 || q.To?.Year is <1900 or >9998 || q.From>q.To ||
           q.Review is not (null or "open" or "escalated" or "closed" or "mismatch" or "unreviewed") ||
           (q.View=="transactions"
              ? q.Kind is not (null or "authorize" or "capture" or "refund" or "void") || q.Status is not (null or "success" or "failed" or "pending")
              : q.Kind!=null || q.Status is not (null or "paid" or "pending" or "failed" or "expired" or "partial" or "refunded")))
            throw new RequestError("فیلتر مالی معتبر نیست");
        return new(q with {Q=q.Q?.Trim(),Provider=q.Provider?.Trim()},
            q.From is {} start?ActivityHandler.Midnight(start):null,q.To is {} end?ActivityHandler.Midnight(end.AddDays(1)):null);
    }

    public Task<FinancePage> List(Actor actor,FinanceQuery query,CancellationToken ct)
    {
        Check(actor);
        return db.FinanceList(Filter(query),false,ct);
    }
    public async Task<object> Detail(Actor actor,Guid id,CancellationToken ct)
    {
        Check(actor);
        return await db.PaymentDetail(id,actor.Can("payments.review"),ct)??throw new RequestError("پرداخت پیدا نشد",404);
    }
    public async Task Review(Actor actor,ReviewPayment cmd,CancellationToken ct)
    {
        Check(actor,"payments.review");
        var reason=Reason(cmd.Reason);
        var previous=await db.LastReview(cmd.PaymentId,ct);
        if((previous?.Revision??0)!=cmd.Revision)throw new RequestError("پرونده تغییر کرده است. دوباره باز کنید",409);
        var valid=(previous?.State,cmd.State) switch {
            (null or "closed","open")=>true,
            ("open","escalated")=>true,
            ("open" or "escalated","closed")=>true,
            _=>false
        };
        if(!valid)throw new RequestError("تغییر وضعیت مجاز نیست",409);
        if(cmd.State=="closed" && previous?.ActorId==actor.Id)
            throw new RequestError("بستن پرونده به بررسی مدیر دیگری نیاز دارد",403);
        var row=new PaymentReview{PaymentId=cmd.PaymentId,Revision=cmd.Revision+1,ActorId=actor.Id,
            Reason=reason,State=cmd.State!,CreatedUtc=DateTime.UtcNow};
        await db.SaveFinance(new AuditEntry(Guid.NewGuid(),actor.Id,"payment."+row.State,cmd.PaymentId,row.CreatedUtc,"")
            {Revision=row.Revision},row,ct);
    }
    public async Task<string> Export(Actor actor,FinanceExport command,CancellationToken ct)
    {
        Check(actor,"payments.export");
        var reason=Reason(command.Reason);
        var f=Filter(command.Filter??throw new RequestError("فیلتر الزامی است"));
        var result=await db.FinanceList(f,true,ct);
        if(result.Items.Length==0) throw new RequestError("ردیفی برای دریافت وجود ندارد");
        var file=workbook.Create(result.Items);
        await db.SaveFinance(new AuditEntry(Guid.NewGuid(),actor.Id,"payment.export",Guid.Empty,DateTime.UtcNow,reason)
            {Target=f.Query.View+" "+result.Items.Length},null,ct);
        return file;
    }
}
