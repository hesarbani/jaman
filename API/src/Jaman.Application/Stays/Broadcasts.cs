using System.Security.Cryptography;
using System.Text;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public record NotificationDirectory(IReadOnlyDictionary<string,string> Roles);
public record BroadcastCommand(Guid Id,string Action,int Revision,string Reason,string? Audience=null,string? Template=null,
    string? Title=null,string? Body=null,DateTimeOffset? ScheduledUtc=null,string? Fingerprint=null,bool Confirm=false);
public record BroadcastRow(Broadcast Message,int Targeted,int Delivered,int Read);
public record BroadcastLog(string Action,string ActorId,string Reason,DateTime AtUtc,int? Revision);
public record BroadcastPage(BroadcastRow[] Rows,int? Eligible,string? Fingerprint,BroadcastLog[] History);
public record InboxCommand(string Action,Guid? Id=null,bool? Offers=null);
public record InboxPage(Notifications[] Items,int Total,int Unread,bool Offers,int Page);

public interface IBroadcastStore
{
    Task<BroadcastPage> BroadcastPage(NotificationDirectory directory,Guid? id,DateTime now,CancellationToken ct);
    Task<Guid> ChangeBroadcast(NotificationDirectory directory,string actor,BroadcastCommand command,DateTime now,CancellationToken ct);
    Task Dispatch(NotificationDirectory directory,DateTime now,RolePolicy policy,CancellationToken ct);
    Task<InboxPage> Inbox(string user,int page,bool unread,CancellationToken ct,string term);
    Task UpdateInbox(string user,InboxCommand command,DateTime now,CancellationToken ct);
}

public class BroadcastHandler(IBroadcastStore store,TimeProvider clock,RolePolicy policy,NotificationDirectory directory)
{
    static void Check(Actor a,string permission)
    {
        if(!a.Can("notifications.read")||!a.Can(permission))throw new RequestError("دسترسی ندارید",403);
    }
    public Task<BroadcastPage> Read(Actor a,Guid? id,CancellationToken ct)
    {
        Check(a,"notifications.read");
        return store.BroadcastPage(directory,id,clock.GetUtcNow().UtcDateTime,ct);
    }
    public static string Fingerprint(Broadcast b,IEnumerable<string> ids)=>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(b.Id+"|"+b.Revision+"|"+string.Join("|",ids.Order(StringComparer.Ordinal)))));
    public Task<Guid> Change(Actor a,BroadcastCommand c,CancellationToken ct)
    {
        Check(a,c.Action=="draft"?"notifications.manage":"notifications.send");
        var now=clock.GetUtcNow().UtcDateTime;
        var reason=c.Reason?.Trim();
        if(c.Id==Guid.Empty||c.Revision<0||reason==null||reason.Length is <3 or >500||
            c.Action is not ("draft" or "send" or "cancel"))throw new RequestError("درخواست یا دلیل اقدام معتبر نیست");
        if(c.Action=="draft")
        {
            if(c.Audience is not ("all" or "host" or "guest" or "booked" or "listed")||
               c.Template is not ("general.v1" or "service.v1" or "offer.v1")||
               c.Title?.Trim().Length is not (>=3 and <=120)||c.Body?.Trim().Length is not (>=3 and <=1500))
                throw new RequestError("گروه، قالب، عنوان و متن اعلان را کامل کنید");
            if(c.ScheduledUtc<=now)throw new RequestError("زمان ارسال باید در آینده باشد");
        }
        else if(!c.Confirm)throw new RequestError("تأیید اقدام ضروری است");
        return store.ChangeBroadcast(directory,a.Id,c with{Reason=reason},now,ct);
    }
    public Task Dispatch(CancellationToken ct)=>store.Dispatch(directory,clock.GetUtcNow().UtcDateTime,policy,ct);
    public Task<InboxPage> Inbox(Actor a,int page,bool unread,CancellationToken ct,string? q=null)=>
        store.Inbox(a.Id,Math.Clamp(page,1,1000000),unread,ct,ListQuery.Term(q));
    public Task UpdateInbox(Actor a,InboxCommand c,CancellationToken ct)
    {
        if(c.Action is not ("read" or "all" or "preferences")||c.Action=="read"&&c.Id==null||
            c.Action=="preferences"&&(c.Offers==null||a.Role=="admin"))
            throw new RequestError("درخواست معتبر نیست");
        return store.UpdateInbox(a.Id,c,clock.GetUtcNow().UtcDateTime,ct);
    }
}
