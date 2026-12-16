using System.Text.Json;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public record RiskRule(string Key, string Label, int Threshold, int Minutes, int Priority);
public record Signal(Guid Reference, DateTime AtUtc);
public record RiskHit(string UserId, Signal[] Signals);
public record FraudQuery(string? UserId, string? Q, string? Status, string? Rule, int? Priority, int Page);
public record ReviewCommand(string Action, Guid? Id, int? Revision, string? Reason, string? PublicReason,
    string? UserId, int? Priority);
public record AppealCommand(Guid Id, int Revision, string Reason);
public record CaseRow(Guid Id, string UserId, string Name, string Rule, int Priority, string Status, string? ReviewerId,
    string? DecisionBy, int Revision, DateTime CreatedUtc, DateTime UpdatedUtc);
public record ReviewPage(int Total,int Pending,int InReview,int Appeals,int High,int Matches,int Size, CaseRow[] Items);
public record AppealRow(Guid Id,int Revision,string Status,string? PublicReason,DateTime UpdatedUtc);

public interface IFraudStore
{
    Task<ReviewPage> Queue(FraudQuery query,CancellationToken ct);
    Task<RiskHit[]> Signals(RiskRule rule,DateTime from,DateTime now,CancellationToken ct);
    Task<bool> Eligible(string userId,CancellationToken ct);
    Task<FraudCase?> FindCase(Guid id,CancellationToken ct);
    Task<FraudEvent[]> Timeline(Guid id,CancellationToken ct);
    Task<AppealRow[]> Appeals(string userId,CancellationToken ct);
    Task<bool> Record(FraudCase item,FraudEvent entry,string? notification,CancellationToken ct);
}

public sealed class FraudHandler(IFraudStore db,TimeProvider clock)
{
    public static readonly RiskRule[] Rules=[
        new("payments","پرداخت‌های ناموفق",5,30,3),
        new("devices","ورود از دستگاه‌های متفاوت",5,60,2),
        new("cancellations","لغوهای مکرر توسط یک حساب",4,1440,2)
    ];
    static void Check(Actor actor,bool write=false)
    {
        if(!actor.Can(write?"fraud.review":"fraud.read"))throw new RequestError("اجازهٔ دسترسی به این عملیات را ندارید",403);
    }
    static string Text(string? value)
    {
        if(value?.Trim() is not {Length:>=5 and <=500} text)throw new RequestError("توضیح باید بین ۵ و ۵۰۰ نویسه باشد");
        return text;
    }
    static RequestError Stale()=>new("وضعیت پرونده تغییر کرده است. فهرست را تازه کنید.",409);
    static RequestError Missing()=>new("پرونده پیدا نشد",404);
    public async Task<object> List(Actor actor,FraudQuery query,CancellationToken ct)
    {
        Check(actor);
        if(query.Page is <1 or >100000 || query.Q?.Length>100 || query.UserId?.Length>80 || query.Priority is <1 or >3 ||
           query.Status is not (null or "" or "new" or "review" or "dismissed" or "confirmed" or "appealed" or "upheld" or "overturned") ||
           query.Rule is not (null or "" or "manual") && !Rules.Any(r=>r.Key==query.Rule))
            throw new RequestError("فیلتر نامعتبر است");
        return new { Rules, Page=await db.Queue(query,ct) };
    }
    public async Task<object> Detail(Actor actor,Guid id,CancellationToken ct)
    {
        Check(actor);
        var item=await db.FindCase(id,ct)??throw Missing();
        return new {item.Revision, Signals=JsonSerializer.Deserialize<Signal[]>(item.Evidence),
            Events=await db.Timeline(id,ct)};
    }
    public async Task<int> Scan(CancellationToken ct)
    {
        int count=0;
        var now=clock.GetUtcNow().UtcDateTime;
        foreach(var rule in Rules)
        {
            foreach(var hit in await db.Signals(rule,now.AddMinutes(-rule.Minutes),now,ct))
            {
                var item=new FraudCase { UserId=hit.UserId,Rule=rule.Key,Priority=rule.Priority,
                    Fingerprint=rule.Key+":"+hit.UserId+":"+hit.Signals[0].Reference.ToString("N"),
                    Evidence=JsonSerializer.Serialize(hit.Signals),CreatedUtc=now };
                if(await Save(item,null,"detected",rule.Label,null,null,ct))count++;
            }
        }
        return count;
    }

    async Task<bool> Save(FraudCase item,string? actor,string action,string reason,string? message,string? notification,CancellationToken ct)
    {
        item.Revision=checked(item.Revision+1);
        item.UpdatedUtc=clock.GetUtcNow().UtcDateTime;
        if(message!=null)item.PublicReason=message;
        var entry=new FraudEvent {CaseId=item.Id,Revision=item.Revision,ActorId=actor,Action=action,
            Reason=reason,PublicReason=message,AtUtc=item.UpdatedUtc};
        var saved=await db.Record(item,entry,notification,ct);
        if(!saved && actor!=null)throw Stale();
        return saved;
    }

    public async Task<string> Change(Actor actor,ReviewCommand cmd,CancellationToken ct)
    {
        Check(actor,true);
        if(cmd.Action=="scan") return (await Scan(ct)).ToString();
        var reason=Text(cmd.Reason);
        if(cmd.Action=="manual")
        {
            if(cmd.UserId is not {Length:>0 and <=80} || cmd.UserId==actor.Id ||
                cmd.Priority is not (1 or 2 or 3) || !await db.Eligible(cmd.UserId,ct))
                throw new RequestError("شناسهٔ مسافر یا مالک و اولویت را بررسی کنید");
            var created=new FraudCase { UserId=cmd.UserId,Rule="manual",Priority=cmd.Priority.Value,
                Fingerprint="manual:"+Guid.NewGuid().ToString("N"), Evidence="[]", CreatedUtc=clock.GetUtcNow().UtcDateTime };
            await Save(created,actor.Id,"manual",reason,null,null,ct);
            return created.Id.ToString();
        }
        if(cmd.Id==null || cmd.Revision==null)throw new RequestError("شناسه و نسخه لازم است");
        var item=await db.FindCase(cmd.Id.Value,ct)??throw Missing();
        if(item.Revision!=cmd.Revision)throw Stale();
        if(actor.Id==item.UserId)throw new RequestError("بررسی حساب خودتان مجاز نیست",403);
        string? message=null,notification=null;
        switch(cmd.Action)
        {
            case "claim" when item.Status=="new":
                item.Status="review"; item.ReviewerId=actor.Id; break;
            case "release" when item.Status=="review" && (item.ReviewerId==actor.Id || actor.Can("roles.manage")):
                item.Status="new"; item.ReviewerId=null; break;
            case "note" when item.Status=="review" && item.ReviewerId==actor.Id: break;
            case "dismissed" or "confirmed" when item.Status=="review" && item.ReviewerId==actor.Id:
                item.Status=cmd.Action; item.DecisionBy=actor.Id;
                if(item.Status=="confirmed")
                {
                    message=Text(cmd.PublicReason);
                    notification="نتیجهٔ بررسی حساب در پشتیبانی ثبت شد. می‌توانید اعتراض خود را ارسال کنید.";
                }
                break;
            case "upheld" or "overturned" when item.Status=="appealed":
                if(actor.Id==item.DecisionBy) throw new RequestError("اعتراض باید توسط کارشناس دیگری بررسی شود",403);
                message=Text(cmd.PublicReason);
                item.Status=cmd.Action;item.ReviewerId=actor.Id;
                notification="نتیجهٔ بازبینی اعتراض در بخش پشتیبانی در دسترس است.";
                break;
            default: throw Stale();
        }
        await Save(item,actor.Id,cmd.Action,reason,message,notification,ct);
        return item.Id.ToString();
    }

    public Task<AppealRow[]> Mine(Actor actor,CancellationToken ct) =>
        actor.Role is "guest" or "host" ? db.Appeals(actor.Id,ct) : throw new RequestError("دسترسی ندارید",403);

    public async Task Appeal(Actor actor,AppealCommand cmd,CancellationToken ct)
    {
        var item=await db.FindCase(cmd.Id,ct);
        if(actor.Role is not ("guest" or "host") || item==null || item.UserId!=actor.Id || item.PublicReason==null)throw Missing();
        if(item.Status!="confirmed" || cmd.Revision!=item.Revision)throw Stale();
        item.Status="appealed";item.ReviewerId=null;
        await Save(item,actor.Id,"appealed",Text(cmd.Reason),null,null,ct);
    }
}
