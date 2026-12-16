using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext:IBroadcastStore
{
    IQueryable<Users> ActiveAccounts(DateTime now)=>Set<Users>().Where(u=>u.Enabled&&
        (u.SuspendedUntilUtc==null||u.SuspendedUntilUtc<=now));

    async Task<string[]> AudienceIds(NotificationDirectory directory,Broadcast b,DateTime now,CancellationToken ct)
    {
        var users=from u in ActiveAccounts(now)
                  join r in Set<UserRoles>() on u.Id equals r.UserId
                  where r.RoleId=="guest"||r.RoleId=="host"
                  select new{u.Id,r.RoleId};
        users=b.Audience switch{
            "guest" or "host"=>users.Where(u=>u.RoleId==b.Audience),
            "booked"=>users.Where(u=>u.RoleId=="guest"&&Bookings.Any(x=>x.Guest==u.Id&&x.Status=="confirmed")),
            "listed"=>users.Where(u=>u.RoleId=="host"&&Stays.Any(x=>x.Owner==u.Id&&x.Status=="published")),
            _=>users
        };
        if(b.Template=="offer.v1")users=users.Where(u=>Set<NotificationPreference>().Any(x=>x.UserId==u.Id&&x.Offers));
        var matches=await users.ToArrayAsync(ct);
        return matches.Where(u=>directory.Roles.TryGetValue(u.Id,out var role)&&role==u.RoleId)
            .Select(u=>u.Id).Distinct().ToArray();
    }

    public async Task<BroadcastPage> BroadcastPage(NotificationDirectory directory,Guid? id,DateTime now,CancellationToken ct)
    {
        var recipients=Set<BroadcastRecipient>();
        var rows=await Set<Broadcast>().AsNoTracking().Where(b=>id==null||b.Id==id)
            .OrderByDescending(b=>b.UpdatedUtc).Select(b=>new BroadcastRow(b,
                recipients.Count(x=>x.BroadcastId==b.Id),
                recipients.Count(x=>x.BroadcastId==b.Id&&x.NotificationId!=null),
                recipients.Count(x=>x.BroadcastId==b.Id&&Set<Notifications>().Any(n=>n.Id==x.NotificationId&&n.ReadUtc!=null))))
            .ToArrayAsync(ct);
        if(id==null)return new(rows,null,null,[]);
        var b=rows.SingleOrDefault()?.Message??throw new RequestError("اعلان پیدا نشد",404);
        var ids=b.State=="draft"?await AudienceIds(directory,b,now,ct):null;
        var history=await Set<AuditEntry>().Where(x=>x.ResourceId==id&&x.Action.StartsWith("broadcast.")&&x.Revision!=null)
            .OrderByDescending(x=>x.Revision).Select(x=>new BroadcastLog(x.Action,x.ActorId,x.Reason,x.AtUtc,x.Revision)).ToArrayAsync(ct);
        return new(rows,ids?.Length,ids==null?null:BroadcastHandler.Fingerprint(b,ids),history);
    }

    void Deliver(Broadcast b,IEnumerable<BroadcastRecipient> rows,DateTime now)
    {
        foreach(var row in rows)
        {
            var n=new Notifications{UserId=row.UserId,Title=b.Title,Body=b.Body,Kind="broadcast."+b.Template,CreatedUtc=now};
            row.NotificationId=n.Id;
            Add(n);
        }
        b.State="sent";
        b.SentUtc=now;
    }
    void BroadcastAudit(Broadcast b,string action,string reason,DateTime now,string actor)
    {
        b.UpdatedUtc=now;
        b.Revision++;
        Add(new AuditEntry(Guid.NewGuid(),actor,"broadcast."+action,b.Id,now,reason)
            {Revision=b.Revision,Target=b.Title,ActorRole="admin"});
    }
    public async Task<Guid> ChangeBroadcast(NotificationDirectory directory,string actor,BroadcastCommand c,DateTime now,CancellationToken ct)
    {
        try
        {
            await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            var b=await Set<Broadcast>().FindAsync([c.Id],ct);
            if(b==null)
            {
                if(c.Action!="draft"||c.Revision!=0)throw new RequestError("اعلان پیدا نشد",404);
                b=new Broadcast{Id=c.Id};
                Add(b);
            }
            if(c.Revision!=b.Revision||b.State is "cancelled" or "sent"||b.State=="scheduled"&&c.Action!="cancel")
                throw new RequestError("اعلان تغییر کرده یا قبلاً ارسال شده است",409);
            var action=c.Action;
            if(action=="draft")
            {
                b.ActorId=actor;b.Title=c.Title!.Trim();b.Body=c.Body!.Trim();b.Audience=c.Audience!;
                b.Template=c.Template!;b.ScheduledUtc=c.ScheduledUtc?.UtcDateTime;
            }
            else if(action=="cancel")b.State="cancelled";
            else
            {
                var ids=await AudienceIds(directory,b,now,ct);
                if(ids.Length==0||c.Fingerprint!=BroadcastHandler.Fingerprint(b,ids))
                    throw new RequestError("مخاطبان تغییر کرده‌اند یا گیرنده‌ای ندارید. پیش‌نمایش را تازه کنید",409);
                if(b.ScheduledUtc<=now)throw new RequestError("زمان انتخابی گذشته است. پیش‌نویس را اصلاح کنید",409);
                var targets=ids.Select(i=>new BroadcastRecipient{BroadcastId=b.Id,UserId=i}).ToArray();
                AddRange(targets);
                b.ActorId=actor;
                if(b.ScheduledUtc==null)Deliver(b,targets,now);
                else{b.State="scheduled";action="schedule";}
            }
            BroadcastAudit(b,action,c.Reason,now,actor);
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return b.Id;
        }
        catch(Exception e) when(e is DbUpdateConcurrencyException||e.GetBaseException() is SqlException{Number:2601 or 2627 or 1205}||
            Database.ProviderName=="Microsoft.EntityFrameworkCore.Sqlite"&&
            (e.GetBaseException().Message.Contains("UNIQUE constraint")||e.GetBaseException().Message.Contains("database is locked")))
        {throw new RequestError("اعلان هم‌زمان تغییر کرد. صفحه را تازه کنید",409);}
    }

    public async Task Dispatch(NotificationDirectory directory,DateTime now,RolePolicy policy,CancellationToken ct)
    {
        var due=await Set<Broadcast>().Where(x=>x.State=="scheduled"&&x.ScheduledUtc<=now)
            .OrderBy(x=>x.ScheduledUtc).Select(x=>x.Id).Take(20).ToArrayAsync(ct);
        foreach(var id in due)
        {
            await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            var b=await Set<Broadcast>().SingleOrDefaultAsync(x=>x.Id==id&&x.State=="scheduled"&&x.ScheduledUtc<=now,ct);
            if(b==null)continue;
            var grants=policy.Effective(b.ActorId,await Grants(b.ActorId,ct));
            if(!policy.Admins.Contains(b.ActorId)||!grants.Contains("notifications.send")||
                !await ActiveAccounts(now).AnyAsync(u=>u.Id==b.ActorId&&Set<UserRoles>().Any(r=>r.UserId==u.Id&&r.RoleId=="admin"),ct))
            {
                b.State="cancelled";
                BroadcastAudit(b,"cancel","لغو خودکار به علت تغییر دسترسی فرستنده",now,b.ActorId);
            }
            else
            {
                var allowed=(await AudienceIds(directory,b,now,ct)).ToHashSet();
                var targets=await Set<BroadcastRecipient>().Where(x=>x.BroadcastId==id).ToListAsync(ct);
                Deliver(b,targets.Where(r=>allowed.Contains(r.UserId)),now);
                BroadcastAudit(b,"dispatch","اجرای زمان‌بندی و بررسی دوباره مخاطبان",now,b.ActorId);
            }
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            ChangeTracker.Clear();
        }
    }

    public async Task<InboxPage> Inbox(string user,int page,bool unread,CancellationToken ct,string term)
    {
        var q=Set<Notifications>().AsNoTracking().Where(n=>n.UserId==user);
        var count=await q.CountAsync(n=>n.ReadUtc==null,ct);
        if(unread)q=q.Where(n=>n.ReadUtc==null);
        if(term.Length>0)q=q.Where(n=>n.Title.Replace("ي","ی").Replace("ك","ک").Contains(term)||n.Body.Replace("ي","ی").Replace("ك","ک").Contains(term));
        var total=await q.CountAsync(ct);
        page=Math.Min(page,Math.Max(1,(total+19)/20));
        var items=await q.OrderByDescending(n=>n.CreatedUtc).ThenBy(n=>n.Id).Skip((page-1)*20).Take(20).ToArrayAsync(ct);
        return new(items,total,count,await Set<NotificationPreference>().AnyAsync(x=>x.UserId==user&&x.Offers,ct),page);
    }
    public async Task UpdateInbox(string user,InboxCommand c,DateTime now,CancellationToken ct)
    {
        if(c.Action=="preferences")
        {
            var item=await Set<NotificationPreference>().FindAsync([user],ct);
            if(item==null){item=new NotificationPreference{UserId=user};Add(item);}
            item.Offers=c.Offers!.Value;item.UpdatedUtc=now;
            await SaveChangesAsync(ct);
            return;
        }
        var q=Set<Notifications>().Where(n=>n.UserId==user);
        if(c.Action=="read")q=q.Where(n=>n.Id==c.Id);
        await q.Where(n=>n.ReadUtc==null).ExecuteUpdateAsync(s=>s.SetProperty(n=>n.ReadUtc,now),ct);
    }
}
