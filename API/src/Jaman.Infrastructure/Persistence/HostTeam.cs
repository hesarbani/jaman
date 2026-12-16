using System.Data;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Jaman.Application.Stays;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : ITeamStore
{
    static void ConfigureTeams(ModelBuilder model)
    {
        model.Entity<HostTeam>(b =>
        {
            b.ToTable("HostTeams", t=>t.HasCheckConstraint("CK_HostTeam",
                "[OwnerId]<>[MemberId] AND [Role] IN ('viewer','booking','calendar','manager') AND [State] IN ('invited','active','paused','revoked','declined','left') AND [Revision]>0"));
            b.Property(x=>x.Role).HasMaxLength(16);
            b.Property(x=>x.State).HasMaxLength(16);
            b.Property(x=>x.Revision).IsConcurrencyToken();
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.OwnerId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.MemberId).OnDelete(DeleteBehavior.Restrict);
            b.HasIndex(x=>new{x.OwnerId,x.MemberId}).IsUnique();
            b.HasIndex(x=>new{x.MemberId,x.State});
        });
        model.Entity<TeamStay>(b =>
        {
            b.ToTable("TeamStays");
            b.HasKey(x=>new{x.TeamId,x.StayId});
            b.HasOne<HostTeam>().WithMany().HasForeignKey(x=>x.TeamId);
            b.HasOne<Stay>().WithMany().HasForeignKey(x=>x.StayId).OnDelete(DeleteBehavior.Restrict);
        });
    }

    IQueryable<Users> TeamHosts(DateTime now) => Set<Users>().Where(u=>u.Enabled &&
        (u.SuspendedUntilUtc==null || u.SuspendedUntilUtc<=now) &&
        Set<UserRoles>().Any(r=>r.UserId==u.Id && r.RoleId=="host"));

    static string Effective(HostTeam t,DateTime now)=>t.State=="invited" && t.ExpiresUtc<=now?"expired":t.State;
    static RequestError TeamDenied()=>new("این دسترسی در دسترس نیست.",403);
    static RequestError TeamConflict()=>new("وضعیت همکاری تغییر کرده است. فهرست را تازه کنید.",409);

    public async Task<object> TeamList(Actor actor,DateTime now,CancellationToken ct)
    {
        var teams=await (from t in Set<HostTeam>().AsNoTracking()
            join u in Set<Users>() on (t.OwnerId==actor.Id?t.MemberId:t.OwnerId) equals u.Id
            where t.OwnerId==actor.Id || t.MemberId==actor.Id
            orderby t.UpdatedUtc descending
            select new {t,u.DisplayName,enabled=TeamHosts(now).Any(x=>x.Id==u.Id)}).ToArrayAsync(ct);
        var ids=teams.Select(x=>x.t.Id).ToArray();
        var scope=await (from m in Set<TeamStay>() join t in Set<HostTeam>() on m.TeamId equals t.Id
            join s in Stays on m.StayId equals s.Id
            where ids.Contains(m.TeamId) && s.Owner==t.OwnerId
            orderby s.Title select new {m.TeamId,s.Id,s.Title,s.City}).ToArrayAsync(ct);
        var events=await Set<AuditEntry>().Where(x=>ids.Contains(x.ResourceId)&&x.Action.StartsWith("team."))
            .OrderByDescending(x=>x.AtUtc).Take(100).Select(x=>new{x.ResourceId,x.Action,x.AtUtc,x.Revision}).ToArrayAsync(ct);
        return new { code=actor.Id,items=teams.Select(x=>{
            var t=x.t;
            var state=Effective(t,now);
            return new {t.Id,t.Role,state,t.Revision,t.ExpiresUtc,t.UpdatedUtc,owner=t.OwnerId==actor.Id,
                x.DisplayName,x.enabled,stays=scope.Where(s=>s.TeamId==t.Id &&
                    (t.OwnerId==actor.Id || state is "active" or "invited" or "paused")).Select(s=>new{s.Id,s.Title,s.City}),
                history=events.Where(e=>e.ResourceId==t.Id).Take(10).Select(e=>new{e.Action,e.AtUtc,e.Revision})};
        })};
    }

    public async Task<Guid> UpdateTeam(Actor actor,TeamChange c,DateTime now,CancellationToken ct)
    {
        HostTeam t;
        if(c.Action=="invite")
        {
            var member=await TeamHosts(now).Where(u=>u.Id==c.MemberId).Select(u=>u.Id).SingleOrDefaultAsync(ct);
            if(member==null || member!=c.MemberId || member==actor.Id) throw new RequestError("شناسه حساب میزبان معتبر نیست.");
            var old=await Set<HostTeam>().SingleOrDefaultAsync(x=>x.OwnerId==actor.Id && x.MemberId==member,ct);
            if(old!=null)throw new RequestError("همکار از قبل در فهرست است. از همان ردیف اقدام کنید.",409);
            t=new HostTeam {OwnerId=actor.Id,MemberId=member,Role=c.Role!};
            Add(t);
        }
        else
        {
            var memberAction=c.Action is "accept" or "decline" or "leave";
            t=await Set<HostTeam>().SingleOrDefaultAsync(x=>x.Id==c.Id &&
                (memberAction?x.MemberId==actor.Id:x.OwnerId==actor.Id),ct)??throw TeamDenied();
            if(t.Revision!=c.Revision)throw TeamConflict();
        }
        var state=Effective(t,now);
        var next=c.Action switch
        {
            "invite"=>"invited",
            "edit" when state is "invited" or "active" or "paused" or "expired" or "revoked" or "declined" or "left"=>"invited",
            "renew" when state is "expired" or "revoked" or "declined" or "left"=>"invited",
            "accept" when state=="invited"=>"active",
            "decline" when state=="invited"=>"declined",
            "pause" when state=="active"=>"paused",
            "resume" when state=="paused"=>"active",
            "leave" when state is "active" or "paused"=>"left",
            "revoke" when state is "active" or "paused" or "invited" or "expired"=>"revoked",
            _=>throw TeamConflict()
        };
        var current=await Set<TeamStay>().Where(s=>s.TeamId==t.Id).ToArrayAsync(ct);
        if(next is "invited" or "active")
        {
            var ids=c.StayIds??current.Select(s=>s.StayId).ToArray();
            if(ids.Length==0||await Stays.CountAsync(x=>ids.Contains(x.Id)&&x.Owner==t.OwnerId,ct)!=ids.Length)
                throw new RequestError("فقط اقامتگاه‌های خود مالک قابل واگذاری هستند.",403);
            if(await TeamHosts(now).CountAsync(x=>x.Id==t.OwnerId || x.Id==t.MemberId,ct)!=2) throw TeamDenied();
            if(c.Action=="edit"&&state is ("active" or "invited" or "paused") && c.Role==t.Role &&
                current.Select(x=>x.StayId).ToHashSet().SetEquals(ids))throw new RequestError("نقش یا اقامتگاه را تغییر دهید.");
            if(c.Role!=null)t.Role=c.Role;
            RemoveRange(current.Where(s=>!ids.Contains(s.StayId)));
            foreach(var id in ids.Except(current.Select(x=>x.StayId))) Add(new TeamStay(t.Id,id));
        }
        if(next=="invited") t.ExpiresUtc=now.AddDays(7);
        t.UpdatedUtc=now;
        t.State=next;
        t.Revision++;
        Add(new AuditEntry(Guid.NewGuid(),actor.Id,"team."+c.Action,t.Id,now,t.Role){Revision=t.Revision,Target=t.MemberId});
        var message=next switch {
            "invited"=>"دعوت همکاری دریافت کردید. نقش و اقامتگاه‌ها را پیش از پذیرش بررسی کنید.",
            "active"=>"همکاری فعال شد.","declined"=>"دعوت همکاری رد شد.","left"=>"همکار از تیم خارج شد.",
            "paused"=>"دسترسی همکاری متوقف شد.",_=>"دسترسی همکاری لغو شد."};
        Add(new Notifications{UserId=actor.Id==t.OwnerId?t.MemberId:t.OwnerId,Title="تیم و همکاران",
            Kind="host.team",Body=actor.Name+" · "+message,CreatedUtc=now});
        await SaveChangesAsync(ct);
        return t.Id;
    }

    public async Task<HostTeam> TeamAccess(Actor actor,Guid stayId,DateTime now,CancellationToken ct)
    {
        return await (from t in Set<HostTeam>().AsNoTracking()
            join m in Set<TeamStay>() on t.Id equals m.TeamId
            join s in Stays on m.StayId equals s.Id
            where m.StayId==stayId && t.OwnerId==s.Owner && t.MemberId==actor.Id && t.State=="active" &&
                TeamHosts(now).Any(u=>u.Id==t.OwnerId) && TeamHosts(now).Any(u=>u.Id==actor.Id)
            select t).SingleOrDefaultAsync(ct)??throw TeamDenied();
    }
    public async Task<object> TeamBoard(Actor actor,Guid stayId,DateOnly start,DateTime now,CancellationToken ct)
    {
        var t=await TeamAccess(actor,stayId,now,ct);
        var stay=await Stays.Where(s=>s.Id==stayId && s.Owner==t.OwnerId)
            .Select(s=>new{s.Id,s.Title,s.City,s.Version}).SingleAsync(ct);
        var end=start.AddDays(28);
        var limits=await Set<NightLimit>().Where(l=>l.StayId==stayId && l.Night>=start && l.Night<end)
            .Select(l=>new{l.Night,l.Revision,blocked=l.BlockReason!=null}).ToArrayAsync(ct);
        var occupied=await Occupied(stayId,start,end,ct);
        var booking=t.Role is "booking" or "manager";
        var reservations=await Bookings.Where(b=>booking && b.StayId==stayId && b.Status!="cancelled" &&
            b.Departure>start && b.Arrival<end).OrderBy(b=>b.Arrival)
            .Select(b=>new{b.Id,b.Arrival,b.Departure,b.Guests,b.Status}).ToArrayAsync(ct);
        return new {stay,start,t.Revision,t.Role,occupied,limits,reservations};
    }
}
