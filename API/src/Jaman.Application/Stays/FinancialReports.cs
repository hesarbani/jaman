using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using Jaman.Domain;

namespace Jaman.Application.Stays;

public record FinancialQuery(DateOnly? From,DateOnly? To,string? Owner,string? Kind);
public record FinancialExport(FinancialQuery? Filter,string Fingerprint,string Mode,string Reason);
public record FinancialRange(DateOnly From,DateOnly To,string? Owner,string? Kind)
{
    public DateTime Start=>ActivityHandler.Midnight(From);
    public DateTime End=>ActivityHandler.Midnight(To.AddDays(1));
}
public record FinancialEntry(Guid Id,string Kind,DateTime AtUtc,string Owner,string Name,Guid? BookingId,
    string? Provider,string? Reference,[property:JsonNumberHandling(JsonNumberHandling.WriteAsString)] long AmountIrr)
{
    public DateOnly Day=>DateOnly.FromDateTime(FinancialReports.Tehran(AtUtc));
}
public record FinancialTotals(int Count,string Captured,string Refunded,string Paid,string Net,string Commission,
    string PendingRefund,string PendingPayout);
public record FinancialPeriod(DateOnly Day,FinancialTotals Totals);
public record FinancialOwner(string Id,string Name,FinancialTotals Totals);
public record FinancialReport(FinancialRange Range,FinancialTotals Totals,FinancialPeriod[] Days,FinancialOwner[] Owners,
    FinancialEntry[] Items,string Fingerprint,DateTime GeneratedUtc);
public interface IFinancialReportStore
{
    Task<FinancialEntry[]> ReadFinancialEntries(FinancialRange range,CancellationToken ct);
    Task LogExport(AuditEntry item,CancellationToken ct);
}
public interface IReportWorkbook
{
    string Create(FinancialReport report,bool details);
}
public sealed class FinancialReports(IFinancialReportStore store,WorkspaceHandler workspace,IReportWorkbook excel)
{
    public const int Limit=5000;
    static readonly TimeZoneInfo Zone=TimeZoneInfo.FindSystemTimeZoneById("Asia/Tehran");
    public static DateTime Tehran(DateTime utc)=>TimeZoneInfo.ConvertTimeFromUtc(utc,Zone);
    static void Check(Actor actor,bool export=false)
    {
        if(!actor.Can("financialreports.read") || export && !actor.Can("financialreports.export"))
            throw new RequestError("دسترسی به این گزارش مالی ندارید",403);
    }
    static string R(decimal amount)=>amount.ToString("0",CultureInfo.InvariantCulture);
    static FinancialTotals Total(IEnumerable<FinancialEntry> entries)
    {
        int count=0;
        decimal received=0,returned=0,paid=0,fee=0,pendingRefund=0,pendingPayout=0;
        foreach(var e in entries)
        {
            count++;
            switch(e.Kind)
            {
                case "capture": received+=e.AmountIrr; break;
                case "refund": returned+=e.AmountIrr; break;
                case "payout": paid+=e.AmountIrr; break;
                case "commission": fee+=e.AmountIrr; break;
                case "pendingRefund": pendingRefund+=e.AmountIrr; break;
                case "pendingPayout": pendingPayout+=e.AmountIrr; break;
                default:throw new InvalidOperationException();
            }
        }
        return new(count,R(received),R(returned),R(paid),R(received-returned-paid),R(fee),R(pendingRefund),R(pendingPayout));
    }
    async Task<FinancialReport> Build(FinancialQuery q,CancellationToken ct)
    {
        var to=q.To??workspace.Today;
        if(to.Year<1900 || to>workspace.Today || q.Owner?.Length>80 ||
            q.Kind is not (null or "capture" or "refund" or "payout" or "commission" or "pendingRefund" or "pendingPayout"))
            throw new RequestError("فیلتر گزارش مالی معتبر نیست");
        var from=q.From??to.AddDays(-29);
        if(from.Year<1900 || from>to || to.DayNumber-from.DayNumber>=366)
            throw new RequestError("بازه گزارش باید بین ۱ تا ۳۶۶ روز باشد");
        var range=new FinancialRange(from,to,string.IsNullOrWhiteSpace(q.Owner)?null:q.Owner.Trim(),q.Kind);
        var entries=await store.ReadFinancialEntries(range,ct);
        var items=entries.OrderByDescending(x=>x.AtUtc).ThenBy(x=>x.Kind,StringComparer.Ordinal).ThenBy(x=>x.Id).ToArray();
        var byDay=items.ToLookup(x=>x.Day);
        var days=Enumerable.Range(0,to.DayNumber-from.DayNumber+1).Select(offset=>from.AddDays(offset))
            .Select(day=>new FinancialPeriod(day,Total(byDay[day]))).ToArray();
        var owners=items.GroupBy(x=>x.Owner).Select(g=>new FinancialOwner(g.Key,g.First().Name,Total(g)))
            .OrderByDescending(x=>decimal.Parse(x.Totals.Captured,CultureInfo.InvariantCulture)).ThenBy(x=>x.Id,StringComparer.Ordinal).ToArray();
        var hash=Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new{range,items})));
        return new(range,Total(items),days,owners,items,hash,DateTime.UtcNow);
    }
    public async Task<object> Report(Actor actor,FinancialQuery query,int page,string view,CancellationToken ct)
    {
        Check(actor);
        const int size=15;
        if(page is <1 or >1000000 || view is not ("overview" or "owners" or "entries"))throw new RequestError("صفحه معتبر نیست");
        var r=await Build(query,ct);
        var skip=(page-1)*size;
        var owners=view=="owners"?r.Owners.Skip(skip).Take(size):r.Owners.Take(5);
        var items=view=="entries"?r.Items.Skip(skip).Take(size):r.Items.Take(5);
        return new {r.Range.From,r.Range.To,r.Range.Owner,r.Range.Kind,r.Totals,r.Days,r.GeneratedUtc,r.Fingerprint,
            OwnerCount=r.Owners.Length,Owners=owners,Items=items,Page=page,Size=size,Limit};
    }
    public async Task<string> Export(Actor actor,FinancialExport request,CancellationToken ct)
    {
        Check(actor,true);
        if(request.Mode is not ("summary" or "full") || request.Reason?.Trim() is not {Length:>=5 and <=500} reason ||
            request.Fingerprint is not {Length:64} || request.Filter==null)throw new RequestError("نوع خروجی، دلیل و نسخه گزارش را بررسی کنید");
        var r=await Build(request.Filter,ct);
        if(request.Fingerprint!=r.Fingerprint)throw new RequestError("اطلاعات مالی تغییر کرده است. گزارش را به‌روز کنید",409);
        if(r.Items.Length==0)throw new RequestError("ردیفی برای دریافت وجود ندارد");
        if(request.Mode=="full" && r.Items.Length>Limit)throw new RequestError("برای خروجی کامل بازه را به ۵۰۰۰ ردیف محدود کنید");
        var file=excel.Create(r,request.Mode=="full");
        await store.LogExport(new AuditEntry(Guid.NewGuid(),actor.Id,"financialreport.export",Guid.Empty,DateTime.UtcNow,reason)
            {Target=$"{r.Range.From:yyyy-MM-dd} / {r.Range.To:yyyy-MM-dd} · {request.Mode} · {r.Items.Length} · {r.Fingerprint[..12]}"},ct);
        return file;
    }
}
