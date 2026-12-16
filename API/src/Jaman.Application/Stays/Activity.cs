using System.Text;
using Jaman.Domain;

namespace Jaman.Application.Stays;

public record ActivityQuery(string? ActorId=null,string? Category=null,string? Outcome=null,string? Q=null,
    DateOnly? From=null,DateOnly? To=null,DateTimeOffset? Snapshot=null,int Page=1);
public record ActivityExport(ActivityQuery? Filter,string? Reason);
public record ActivityFilter(ActivityQuery Query,DateTime? Start,DateTime? End,DateTime Snapshot,bool IncludeFraud,string[] Admins);
public record ActivityResult(int Total,int Managers,int Denied,int Failed,AuditEntry[] Items);
public interface IActivityStore
{
    Task<ActivityResult> SearchActivity(ActivityFilter filter,int skip,int take,CancellationToken ct);
    Task LogExport(AuditEntry item,CancellationToken ct);
}

public sealed class ActivityHandler(IActivityStore store,RolePolicy policy)
{
    const int Size=20, Limit=5000;
    static readonly TimeZoneInfo Tehran=TimeZoneInfo.FindSystemTimeZoneById("Asia/Tehran");
    public static DateTime Midnight(DateOnly day)
    {
        var local=day.ToDateTime(TimeOnly.MinValue);
        // Some historical Iranian spring transitions skipped midnight.
        while(Tehran.IsInvalidTime(local))local=local.AddMinutes(1);
        return TimeZoneInfo.ConvertTimeToUtc(local,Tehran);
    }

    ActivityFilter Validate(Actor actor,ActivityQuery query)
    {
        if(!actor.Can("audit.read"))throw new RequestError("مجوز مشاهدهٔ گزارش را ندارید",403);
        var now=DateTime.UtcNow;
        if(query.Page is <1 or >1000000 || query.Q?.Length>100 || query.ActorId?.Length>80 ||
            query.Category is not (null or "account" or "host" or "role" or "session" or "fraud" or "stay" or "booking" or "ticket" or "audit" or "payment" or "wallet" or "commission" or "payout" or "refund" or "reconciliation" or "financialreport" or "location" or "amenity" or "review" or "campaign" or "dispute" or "content" or "broadcast" or "integration" or "monitoring" or "backup" or "ai" or "verification") ||
            query.Outcome is not (null or "success" or "denied" or "failed" or "legacy") ||
            query.From?.Year is <1900 or >9998 || query.To?.Year is <1900 or >9998 || query.From>query.To ||
            query.Snapshot?.UtcDateTime>now)
            throw new RequestError("فیلتر یا بازهٔ زمانی معتبر نیست",400);
        return new(query with { Q=query.Q?.Trim() },query.From is {} start?Midnight(start):null,
            query.To is {} end?Midnight(end.AddDays(1)):null,query.Snapshot?.UtcDateTime??now,actor.Can("fraud.read"),policy.Admins);
    }

    bool ShowReason(Actor actor,AuditEntry row)=>row.Action.Split('.')[0] switch
    {
        "account"=>row.Target!=null && actor.Can(policy.Admins.Contains(row.Target)?"admins.manage":"users.manage")
            && (policy.Admins.Contains(row.Target)?policy.Accounts.AdminIds:policy.Accounts.Ids).Contains(actor.Id),
        "host"=>actor.Can("hosts.manage") && policy.Hosts.Ids.Contains(actor.Id),
        "role"=>actor.Can("roles.manage"),
        "session"=>actor.Can("sessions.manage") && policy.Root(actor.Id),
        "verification"=>actor.Can("verification.inspect"),
        "ai"=>actor.Can("ai.read"),
        "backup"=>actor.Can("backup.read"),
        "monitoring"=>actor.Can("monitoring.read"),
        "integration"=>actor.Can("integrations.read"),
        "broadcast"=>actor.Can("notifications.read"),
        "content"=>actor.Can("content.read"),
        "dispute"=>actor.Can("disputes.manage")||actor.Can("disputes.finance"),
        "campaign"=>actor.Can("campaigns.manage"),
        "review"=>actor.Can("reviews.manage"),
        "amenity"=>actor.Can("amenities.manage"),
        "location"=>actor.Can("locations.manage"),
        "stay"=>actor.Can("stays.review"),
        "booking"=>actor.Can("bookings.manage"),
        "financialreport"=>actor.Can("financialreports.export"),
        "reconciliation"=>actor.Can("reconciliation.export"),
        "refund"=>actor.Can("refunds.export"),
        "payout"=>actor.Can("payouts.export"),
        "commission"=>actor.Can("commissions.export"),
        "wallet"=>actor.Can("wallets.export"),
        "payment"=>actor.Can("payments.export"),
        "audit"=>actor.Can("audit.export"),
        _=>false
    };

    public async Task<object> Report(Actor actor,ActivityQuery query,CancellationToken ct)
    {
        var f=Validate(actor,query);
        var r=await store.SearchActivity(f,(query.Page-1)*Size,Size,ct);
        return new { r.Total,r.Managers,r.Denied,r.Failed,query.Page,Size,f.Snapshot,
            Items=r.Items.Select(x=>x with {Reason=ShowReason(actor,x)?x.Reason:"",AtUtc=DateTime.SpecifyKind(x.AtUtc,DateTimeKind.Utc),
                ResourceId=x.Action.StartsWith("session.") && !actor.Can("sessions.read")?Guid.Empty:x.ResourceId,
                SessionId=actor.Can("sessions.read")?x.SessionId:null}) };
    }

    static string Cell(string? value)
    {
        var v=(value??"").Replace('\r',' ').Replace('\n',' ').Replace('\t',' ').Trim();
        if(v.Length>0 && "=+-@＝＋－＠".Contains(v[0]))v="'"+v;
        return "\""+v.Replace("\"","\"\"")+"\"";
    }

    public async Task<string> Export(Actor actor,ActivityExport command,CancellationToken ct)
    {
        if(!actor.Can("audit.export"))throw new RequestError("مجوز دریافت خروجی را ندارید",403);
        var reason=command.Reason?.Trim();
        if(reason is not {Length:>=5 and <=500} || command.Filter==null)
            throw new RequestError("دلیل دریافت خروجی را بین ۵ تا ۵۰۰ نویسه بنویسید",400);
        var f=Validate(actor,command.Filter);
        var r=await store.SearchActivity(f,0,Limit+1,ct);
        if(r.Total>Limit || r.Items.Length>Limit)throw new RequestError("بازه را به حداکثر ۵۰۰۰ رویداد محدود کنید",400);
        var csv=new StringBuilder("زمان تهران,شناسه مدیر,نام مدیر,عملیات,هدف,شناسه منبع,نسخه,کد پاسخ,شناسه درخواست,شناسه رویداد\r\n");
        foreach(var x in r.Items)
        {
            var time=TimeZoneInfo.ConvertTimeFromUtc(x.AtUtc,Tehran);
            csv.AppendJoin(",",new[]{Cell(time.ToString("yyyy-MM-dd HH:mm:ss",System.Globalization.CultureInfo.InvariantCulture)),
                Cell(x.ActorId),Cell(x.ActorName),Cell(x.Action),Cell(x.Target),Cell(x.ResourceId==Guid.Empty || x.Action.StartsWith("session.")?null:x.ResourceId.ToString()),
                Cell(x.Revision?.ToString()),Cell(x.StatusCode?.ToString()??"قدیمی"),Cell(x.RequestId),Cell(x.Id.ToString())}).Append("\r\n");
        }
        await store.LogExport(new AuditEntry(Guid.NewGuid(),actor.Id,"audit.export",Guid.Empty,DateTime.UtcNow,reason)
            {Target=$"{r.Items.Length} رویداد"},ct);
        return csv.ToString();
    }
}
