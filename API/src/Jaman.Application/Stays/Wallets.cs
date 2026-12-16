using System.Globalization;
using Jaman.Domain;

namespace Jaman.Application.Stays;

public sealed record WalletPolicy(string? AdjustmentCode);
public record WalletQuery(string? Q,string? Kind,string? Status,string? UserId,int Page);
public record StatementQuery(DateOnly? From=null,DateOnly? To=null,string? Direction=null,string? Q=null,int Page=1);
public record WalletFilter(DateTime? Start,DateTime? End,string? Direction,string? Q,int Page);
public record WalletExport(Guid WalletId,StatementQuery? Filter,string? Reason);
public record WalletCommand(Guid Id,string Action,string Reason,Guid WalletId=default,int Revision=0,
    string? AmountIrr=null,Guid? OriginalId=null,string? UserId=null,string? Kind=null);
public record WalletEntry(Guid Id,string Counterparty,string Direction,string AmountIrr,DateTime PostedUtc,
    Guid? TransactionId,Guid? SettlementId,Guid? CommissionId,Guid? OriginalId,bool CanReverse);
public record Statement(int Total,int Page,WalletEntry[] Items);
public interface IWalletStore
{
    Task<object> WalletList(WalletQuery query,CancellationToken ct);
    Task<object> WalletQueue(string? status,Guid? walletId,int page,bool reasons,CancellationToken ct);
    Task<object> WalletDetail(Guid id,WalletFilter f,bool reasons,WalletPolicy policy,CancellationToken ct);
    Task<Statement> WalletStatement(Guid id,WalletFilter f,bool export,CancellationToken ct);
    Task WalletChange(Actor actor,WalletCommand command,long amount,WalletPolicy policy,CancellationToken ct);
    Task LogExport(AuditEntry item,CancellationToken ct);
}
public sealed class WalletHandler(IWalletStore store,WalletPolicy policy,IFinanceWorkbook workbook)
{
    static void Check(Actor actor,string permission="wallets.read")
    {
        if(!actor.Can("wallets.read") || !actor.Can(permission))
            throw new RequestError("مجوز این عملیات کیف پول را ندارید",403);
    }
    static bool Reasons(Actor actor)=>actor.Can("wallets.approve") || actor.Can("wallets.adjust") || actor.Can("wallets.manage");
    static string Reason(string? raw)
    {
        var reason=raw?.Trim();
        if(reason is not {Length:>=5 and <=500})throw new RequestError("دلیل را بین ۵ تا ۵۰۰ نویسه بنویسید");
        return reason;
    }
    internal static WalletFilter Filter(StatementQuery q)
    {
        if(q.Page is <1 or >1000000 || q.Q?.Length>100 || q.From>q.To || q.From?.Year is <1900 or >9998 ||
            q.To?.Year is <1900 or >9998 || q.Direction is not (null or "credit" or "debit"))
            throw new RequestError("فیلتر گردش کیف پول معتبر نیست");
        return new(q.From is {} start?ActivityHandler.Midnight(start):null,
            q.To is {} end?ActivityHandler.Midnight(end.AddDays(1)):null,q.Direction,q.Q?.Trim(),q.Page);
    }
    public Task<object> List(Actor actor,WalletQuery q,CancellationToken ct)
    {
        Check(actor);
        if(q.Page is <1 or >1000000 || q.Q?.Length>100 || q.UserId?.Length>80 ||
            q.Kind is not (null or "guest" or "host" or "platform" or "clearing") ||
            q.Status is not (null or "active" or "frozen" or "pending" or "negative"))
            throw new RequestError("فیلتر کیف پول معتبر نیست");
        return store.WalletList(q with {Q=q.Q?.Trim()},ct);
    }
    public Task<object> Detail(Actor actor,Guid id,StatementQuery q,CancellationToken ct)
    {
        Check(actor);
        return store.WalletDetail(id,Filter(q),Reasons(actor),policy,ct);
    }
    public Task<object> Queue(Actor actor,string? status,Guid? walletId,int page,CancellationToken ct)
    {
        Check(actor);
        if(page is <1 or >1000000 || status is not (null or "pending" or "approved" or "rejected" or "cancelled"))
            throw new RequestError("فیلتر درخواست‌ها معتبر نیست");
        return store.WalletQueue(status,walletId,page,Reasons(actor),ct);
    }
    public Task Change(Actor actor,WalletCommand cmd,CancellationToken ct)
    {
        Check(actor);
        var permission=cmd.Action switch {
            "create" or "freeze" or "unfreeze"=>"wallets.manage",
            "credit" or "debit" or "reverse"=>"wallets.adjust",
            "approve" or "reject"=>"wallets.approve",
            "cancel"=>"wallets.read",
            _=>throw new RequestError("عملیات نامعتبر است")
        };
        Check(actor,permission);
        long amount=0;
        if(cmd.Id==Guid.Empty || cmd.Revision<0 ||
           (cmd.Action=="create" && (cmd.Kind is not ("host" or "guest") || cmd.UserId is not {Length:>0 and <=80})) ||
           (cmd.Action is "freeze" or "unfreeze" or "credit" or "debit" or "reverse" && cmd.WalletId==Guid.Empty) ||
           (cmd.Action=="reverse")!=cmd.OriginalId.HasValue ||
           (cmd.Action is "credit" or "debit" ? !long.TryParse(cmd.AmountIrr,NumberStyles.None,CultureInfo.InvariantCulture,out amount) || amount<=0 : cmd.AmountIrr!=null))
            throw new RequestError("شناسه، نوع یا مبلغ ریالی معتبر نیست");
        return store.WalletChange(actor,cmd with {Reason=Reason(cmd.Reason)},amount,policy,ct);
    }
    public async Task<string> Export(Actor actor,WalletExport cmd,CancellationToken ct)
    {
        Check(actor,"wallets.export");
        var reason=Reason(cmd.Reason);
        var result=await store.WalletStatement(cmd.WalletId,Filter(cmd.Filter??new()),true,ct);
        if(result.Total==0)throw new RequestError("گردشی برای دریافت وجود ندارد");
        var file=workbook.Statement(cmd.WalletId,result.Items);
        await store.LogExport(new AuditEntry(Guid.NewGuid(),actor.Id,"wallet.export",cmd.WalletId,DateTime.UtcNow,reason)
            {Target=result.Total+" ردیف"},ct);
        return file;
    }
}
