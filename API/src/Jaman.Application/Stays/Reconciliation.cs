using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public record BankQuery(string? Provider,DateOnly? From,DateOnly? To,string? State,int Page);
public record BankStatement(DateOnly Day,string Source,string Provider,string Csv);
public record BankCommand(Guid Id,string Action,string Reason,Guid RunId,int Revision,Guid? LineId=null,
    BankStatement? Statement=null,string? Fingerprint=null,Guid? PreviousId=null);
public record BankExport(Guid RunId,string Reason);
public record BankEntry(string Reference,string Kind,long Amount);
public record LocalEntry(Guid Id,string Reference,string Kind,long Amount,bool Valid);
public record ReconciliationFile(ReconciliationRun Run,ReconciliationLine[] Lines,ReconciliationEvent[] Events,bool Stale);
public record ReconciliationPreview(ReconciliationRun? Previous,ReconciliationLine[] Lines,string Fingerprint);
public interface IReconciliationStore
{
    Task<object> Runs(BankQuery query,CancellationToken ct);
    Task<ReconciliationFile> File(Guid id,CancellationToken ct);
    Task<ReconciliationPreview> Preview(BankStatement statement,Guid id,CancellationToken ct);
    Task SaveReconciliation(Actor actor,BankCommand command,CancellationToken ct);
    Task LogExport(AuditEntry item,CancellationToken ct);
}
public static class DailyMatch
{
    public const int Limit=1000;
    public static BankStatement Validate(BankStatement? s,DateOnly today)
    {
        if(s==null || s.Day.Year<1900 || s.Day>today || s.Source is not ("bank" or "gateway" or "payout") ||
            s.Provider is not {Length:>0 and <=60} || s.Provider.Trim()!=s.Provider || s.Provider.Any(char.IsControl) ||
            s.Csv is not {Length:>0 and <=51200})throw new RequestError("منبع، تاریخ یا فایل گزارش معتبر نیست");
        return s.Source=="payout"?s with {Provider="Jaman"}:s;
    }
    public static BankEntry[] Parse(BankStatement s)
    {
        var lines=s.Csv.TrimStart('\uFEFF').TrimEnd('\r','\n').Split('\n');
        if(lines.Length>Limit+1 || lines[0].TrimEnd('\r')!="date,reference,kind,amountIrr")
            throw new RequestError("سربرگ فایل معتبر نیست یا بیش از ۱۰۰۰ ردیف دارد");
        var rows=new List<BankEntry>();
        for(int i=1;i<lines.Length;i++)
        {
            var c=lines[i].TrimEnd('\r').Split(',');
            if(c.Length!=4 || c[0]!=s.Day.ToString("yyyy-MM-dd",CultureInfo.InvariantCulture) ||
               c[1].Length is 0 or >160 || !char.IsAsciiLetterOrDigit(c[1][0]) ||
               c[1].Any(ch=>!char.IsAsciiLetterOrDigit(ch) && !"-_./:".Contains(ch)) ||
               (s.Source=="payout"?c[2]!="payout" || !Guid.TryParseExact(c[1],"D",out _):c[2] is not ("capture" or "refund")) ||
               !long.TryParse(c[3],NumberStyles.None,CultureInfo.InvariantCulture,out var amount) || amount<=0)
                throw new RequestError($"تاریخ، مرجع، نوع یا مبلغ ریالی در سطر {i+1} معتبر نیست");
            rows.Add(new(s.Source=="payout"?c[1].ToLowerInvariant():c[1],c[2],amount));
        }
        return rows.ToArray();
    }
    public static string Hash(BankStatement s,BankEntry[] report,LocalEntry[] local)=>
        Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new{s.Day,s.Provider,s.Source,
            Report=report.OrderBy(x=>x.Reference,StringComparer.Ordinal).ThenBy(x=>x.Kind).ThenBy(x=>x.Amount),
            Local=local.OrderBy(x=>x.Id)})));

    public static ReconciliationLine[] Compare(Guid id,BankStatement s,BankEntry[] report,LocalEntry[] local)
    {
        if(local.Length>Limit)throw new RequestError("تعداد اسناد روز از سقف ۱۰۰۰ عبور کرده است");
        if(report.Length+local.Length==0)throw new RequestError("در این روز و منبع هیچ ردیفی برای تطبیق وجود ندارد");
        var docs=local.ToDictionary(x=>x.Reference,StringComparer.Ordinal);
        var counts=report.GroupBy(x=>x.Reference).ToDictionary(x=>x.Key,x=>x.Count());
        var lines=new List<ReconciliationLine>();
        void Add(BankEntry? b,LocalEntry? l,string issue)=>lines.Add(new(){
            RunId=id,Position=lines.Count+1,Reference=b?.Reference??l!.Reference,
            ReportKind=b?.Kind,ReportIrr=b?.Amount,SystemKind=l?.Kind,SystemIrr=l?.Amount,Issue=issue,
            State=issue=="matched"?"matched":"open",TransactionId=s.Source=="payout"?null:l?.Id,
            SettlementId=s.Source=="payout"?l?.Id:null});
        foreach(var b in report)
        {
            docs.Remove(b.Reference,out var l);
            Add(b,l,counts[b.Reference]>1?"duplicate":l==null?"extra":!l.Valid?"ledger":
                l.Kind!=b.Kind?"kind":l.Amount!=b.Amount?"amount":"matched");
        }
        foreach(var l in docs.Values.OrderBy(x=>x.Reference,StringComparer.Ordinal))Add(null,l,"missing");
        return lines.ToArray();
    }
    public static decimal Signed(string? kind,long? amount)=>kind=="capture"?(decimal)(amount??0):-(decimal)(amount??0);
    public static object Totals(ReconciliationLine[] lines)
    {
        var reported=lines.Sum(x=>Signed(x.ReportKind,x.ReportIrr));
        var system=lines.Sum(x=>Signed(x.SystemKind,x.SystemIrr));
        return new {ReportIrr=reported.ToString(),SystemIrr=system.ToString(),DifferenceIrr=(reported-system).ToString(),
            Matched=lines.Count(x=>x.State=="matched"),Open=lines.Count(x=>x.State=="open"),Reviewed=lines.Count(x=>x.State=="reviewed"),
            Resolved=lines.Count(x=>x.State=="resolved"),Count=lines.Length};
    }
}

public sealed class ReconciliationHandler(IReconciliationStore store,WorkspaceHandler workspace,IFinanceWorkbook workbook)
{
    static void Check(Actor a,string permission="read")
    {
        if(!a.Can("reconciliation.read") || !a.Can("reconciliation."+permission))throw new RequestError("مجوز این عملیات مغایرت‌گیری را ندارید",403);
    }
    static string Reason(string? reason)=>reason?.Trim() is {Length:>=5 and <=500} value?value:
        throw new RequestError("دلیل را بین ۵ تا ۵۰۰ نویسه بنویسید");
    public Task<object> List(Actor actor,BankQuery q,CancellationToken ct)
    {
        Check(actor);
        if(q.Page is <1 or >1000000 || q.Provider?.Length>60 || q.From>q.To || q.State is not (null or "open" or "closed" or "archived"))
            throw new RequestError("فیلتر گزارش معتبر نیست");
        return store.Runs(q,ct);
    }
    public async Task<object> Preview(Actor actor,BankStatement s,CancellationToken ct)
    {
        Check(actor,"import");
        var result=await store.Preview(DailyMatch.Validate(s,workspace.Today),Guid.Empty,ct);
        return new {result.Fingerprint,PreviousId=result.Previous?.Id,Revision=result.Previous?.Revision??0,
            Duplicate=result.Previous?.Fingerprint==result.Fingerprint,Totals=DailyMatch.Totals(result.Lines),
            Issues=result.Lines.GroupBy(x=>x.Issue).Select(g=>new{Issue=g.Key,Count=g.Count()})};
    }

    public static string[] Actions(Actor actor,ReconciliationFile file,ReconciliationLine? line)
    {
        var r=file.Run;
        var approve=actor.Can("reconciliation.approve");
        if(r.State=="archived")return [];
        if(r.State=="closed")return line==null && approve?["reopen"]:[];
        if(file.Stale)return [];
        if(line==null)return approve && actor.Id!=r.CreatedBy && file.Lines.All(x=>x.State is "matched" or "resolved")?["close"]:[];
        if(line.State=="open" && actor.Can("reconciliation.review"))return ["review"];
        if(line.State=="reviewed" && approve && file.Events.First(x=>x.LineId==line.Id).ActorId!=actor.Id)return ["resolve","return"];
        if(line.State=="resolved" && approve)return ["return"];
        return [];
    }
    public async Task<object> Detail(Actor actor,Guid id,CancellationToken ct)
    {
        Check(actor);
        var f=await store.File(id,ct);
        var r=f.Run;
        var show=actor.Can("reconciliation.review") || actor.Can("reconciliation.approve") || actor.Can("reconciliation.import");
        return new {r.Id,r.CreatedBy,r.CreatedUtc,r.Day,r.Provider,r.Source,r.Version,r.State,r.Revision,f.Stale,
            Totals=DailyMatch.Totals(f.Lines),Actions=Actions(actor,f,null),
            Lines=f.Lines.Select(x=>new{x.Id,x.Position,x.Reference,x.ReportKind,x.SystemKind,ReportIrr=x.ReportIrr?.ToString(),
                SystemIrr=x.SystemIrr?.ToString(),x.TransactionId,x.SettlementId,x.Issue,x.State,Actions=Actions(actor,f,x)}),
            History=f.Events.Select(x=>new{x.Revision,x.LineId,x.Action,x.ActorId,x.AtUtc,Reason=show?x.Reason:null})};
    }
    public Task Change(Actor actor,BankCommand c,CancellationToken ct)
    {
        Check(actor);
        if(c.Id==Guid.Empty || c.RunId==Guid.Empty || c.Revision<0 ||
           c.Action is not ("import" or "review" or "resolve" or "return" or "close" or "reopen") ||
           (c.Action is "review" or "resolve" or "return")!=c.LineId.HasValue)
            throw new RequestError("فرمان نامعتبر است");
        Check(actor,c.Action=="import"?"import":c.Action=="review"?"review":"approve");
        if(c.Action=="import")c=c with {Statement=DailyMatch.Validate(c.Statement,workspace.Today)};
        return store.SaveReconciliation(actor,c with {Reason=Reason(c.Reason)},ct);
    }
    public async Task<string> Export(Actor actor,BankExport command,CancellationToken ct)
    {
        Check(actor,"export");
        var reason=Reason(command.Reason);
        var f=await store.File(command.RunId,ct);
        var result=workbook.BankSheet(f);
        await store.LogExport(new AuditEntry(Guid.NewGuid(),actor.Id,"reconciliation.export",command.RunId,DateTime.UtcNow,reason),ct);
        return result;
    }
}
