using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : ISecurityStore
{
    static bool DuplicateSession(DbUpdateException e) =>
        e.InnerException is SqlException { Number:2601 or 2627 } ||
        e.InnerException?.Message.Contains("UNIQUE constraint failed")==true;

    public async Task<Guid?> TrackSession(Sessions candidate, DateTime now, bool touch, CancellationToken ct)
    {
        var query=Set<Sessions>().AsNoTracking().Where(s=>s.TokenHash==candidate.TokenHash);
        var row=await query.SingleOrDefaultAsync(ct);
        if (row==null)
        {
            Add(candidate);
            if (AuditActor?.Role=="admin")
                Add(new AuditEntry(Guid.NewGuid(),candidate.UserId,"session.started",Guid.Empty,now,"")
                    {SessionId=candidate.Id,Target=candidate.UserId});
            try
            {
                await SaveChangesAsync(ct);
                Entry(candidate).State=EntityState.Detached;
                return candidate.Id;
            }
            catch(DbUpdateException e) when (DuplicateSession(e))
            {
                ChangeTracker.Clear();
                row=await query.SingleAsync(ct);
            }
        }
        if(row.UserId!=candidate.UserId || row.RevokedUtc!=null || row.ExpiresUtc<=now) return null;
        if(touch && (row.LastSeenUtc==null || row.LastSeenUtc<now.AddMinutes(-1)))
        {
            var updated=await query.Where(s=>s.RevokedUtc==null && s.ExpiresUtc>now)
                .ExecuteUpdateAsync(b=>b.SetProperty(s=>s.LastSeenUtc,now),ct);
            if(updated==0) return null;
        }
        return row.Id;
    }

    public Task<Sessions?> FindSession(Guid id,CancellationToken ct) =>
        Set<Sessions>().AsNoTracking().SingleOrDefaultAsync(s=>s.Id==id,ct);

    public async Task<SessionPage> SessionsPage(SessionFilter filter, Guid current, Actor actor, RolePolicy policy,
        DateTime now, CancellationToken ct)
    {
        const int size=12;
        var query=from s in Set<Sessions>().AsNoTracking()
                  join u in Set<Users>() on s.UserId equals u.Id
                  select new { Session=s, Name=u.DisplayName };
        if (filter.Device is Guid id)
        {
            var anchor=await FindSession(id,ct);
            if(anchor?.DeviceKey==null) throw new RequestError("دستگاه پیدا نشد",404);
            query=query.Where(x=>x.Session.UserId==anchor.UserId && x.Session.DeviceKey==anchor.DeviceKey);
        }
        if(!string.IsNullOrEmpty(filter.UserId))query=query.Where(x=>x.Session.UserId==filter.UserId);
        if(!string.IsNullOrEmpty(filter.Platform))query=query.Where(x=>(x.Session.Platform??"Other")==filter.Platform);
        if(!string.IsNullOrWhiteSpace(filter.Q))
        {
            var text=filter.Q.Trim();
            query=query.Where(x=>x.Name.Contains(text) || x.Session.UserId.Contains(text)
                || (x.Session.ClientName??"").Contains(text) || (x.Session.Platform??"").Contains(text));
        }
        var active=query.Where(x=>x.Session.RevokedUtc==null && x.Session.ExpiresUtc>now);
        var revoked=query.Where(x=>x.Session.RevokedUtc!=null);
        var total=await query.CountAsync(ct);
        var live=await active.CountAsync(ct);
        var ended=await revoked.CountAsync(ct);
        var devices=await active.Where(x=>x.Session.DeviceKey!=null).Select(x=>x.Session.DeviceKey).Distinct().CountAsync(ct);
        query=filter.Status switch {
            "active"=>active, "revoked"=>revoked,
            "expired"=>query.Where(x=>x.Session.RevokedUtc==null && x.Session.ExpiresUtc<=now), _=>query
        };
        var matches=filter.Group?devices:await query.CountAsync(ct);
        var counts=new Dictionary<Guid,int>();
        if(filter.Group)
        {
            var groups=await active.Where(x=>x.Session.DeviceKey!=null)
                .GroupBy(x=>x.Session.DeviceKey)
                .OrderByDescending(g=>g.Max(x=>x.Session.LastSeenUtc)).ThenBy(g=>g.Key)
                .Skip((filter.Page-1)*size).Take(size)
                .Select(g=>new {Count=g.Count(),Id=g.OrderByDescending(x=>x.Session.LastSeenUtc)
                    .ThenByDescending(x=>x.Session.Id).Select(x=>x.Session.Id).First()}).ToArrayAsync(ct);
            counts=groups.ToDictionary(g=>g.Id,g=>g.Count);
            var ids=counts.Keys.ToArray();
            query=active.Where(x=>ids.Contains(x.Session.Id));
        }
        var rows=await query.OrderByDescending(x=>x.Session.RevokedUtc??x.Session.LastSeenUtc??x.Session.StartedUtc)
            .ThenByDescending(x=>x.Session.Id).Skip(filter.Group?0:(filter.Page-1)*size).Take(size)
            .Select(x=>new {x.Name,x.Session,Host=Set<UserRoles>().Any(r=>r.UserId==x.Session.UserId && r.RoleId=="host"),
                Admin=Set<UserRoles>().Any(r=>r.UserId==x.Session.UserId && r.RoleId=="admin")}).ToArrayAsync(ct);
        return new(total,live,ended,devices,matches,size,now,rows.Select(x=>{
            var s=x.Session;
            bool admin=x.Admin||policy.Admins.Contains(s.UserId);
            return new SessionView(s.Id,s.UserId,x.Name,admin?"admin":x.Host?"host":"guest",
                s.DeviceKey==null?"":s.DeviceKey[..Math.Min(10,s.DeviceKey.Length)],s.Platform??"Other",s.ClientName??"Other",
                s.StartedUtc,s.LastSeenUtc,s.ExpiresUtc,s.RevokedUtc,s.EndKind,s.EndedBy,s.EndReason,s.Id==current,
                s.Id!=current && s.RevokedUtc==null && s.ExpiresUtc>now && SecurityHandler.CanManage(actor,policy,s.UserId,admin),counts.GetValueOrDefault(s.Id));
        }).ToArray());
    }

    public async Task EndSessions(Sessions anchor, Guid current, string scope, Actor actor, string reason,
        DateTime now, CancellationToken ct)
    {
        if(scope!="logout" && actor.Id!=anchor.UserId &&
           await Set<UserRoles>().AnyAsync(r=>r.UserId==anchor.UserId && r.RoleId=="admin",ct)
           && !actor.Can("roles.manage")) throw new RequestError("اجازه لغو نشست مدیر دیگر را ندارید",403);
        var query=Set<Sessions>().Where(s=>s.UserId==anchor.UserId && s.RevokedUtc==null && s.ExpiresUtc>now);
        if(scope!="logout")query=query.Where(s=>s.Id!=current);
        query=scope switch {
            "account"=>query, "device"=>query.Where(s=>s.DeviceKey==anchor.DeviceKey),
            _=>query.Where(s=>s.Id==anchor.Id)
        };
        var rows=await query.ToArrayAsync(ct);
        if(!rows.Any(s=>s.Id==anchor.Id)) throw new RequestError("نشست فعال نیست. فهرست را تازه کنید.",409);
        foreach(var row in rows)
        {
            row.RevokedUtc=now;
            row.EndKind=scope;
            row.EndedBy=actor.Id;
            row.EndReason=reason;
            Add(new AuditEntry(Guid.NewGuid(),actor.Id,"session."+scope,row.Id,now,reason) { Target=row.UserId });
        }
        if(scope!="logout") Add(new Notifications {
            UserId=anchor.UserId,Kind="session.revoked",CreatedUtc=now,Title="پایان نشست",
            Body=actor.Role=="guest"&&actor.Id==anchor.UserId
                ? "از طریق تنظیمات حسابتان از یک یا چند دستگاه خارج شدید. اگر شما این کار را انجام نداده‌اید با پشتیبانی تماس بگیرید."
                : "مدیریت یک یا چند نشست حساب شما را پایان داد. در صورت نیاز با پشتیبانی تماس بگیرید."
        });
        try { await SaveChangesAsync(ct); }
        catch(DbUpdateConcurrencyException) {throw new RequestError("وضعیت نشست تغییر کرده است. فهرست را تازه کنید.",409);}
    }
}
