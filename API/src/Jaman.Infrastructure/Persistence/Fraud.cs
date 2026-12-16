using Microsoft.EntityFrameworkCore;
using Microsoft.Data.SqlClient;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IFraudStore
{
    IQueryable<string> Reviewable => Set<UserRoles>().Where(r=>(r.RoleId=="host"||r.RoleId=="guest") &&
        !Set<UserRoles>().Any(a=>a.UserId==r.UserId && a.RoleId=="admin")).Select(r=>r.UserId).Distinct();
    public async Task<bool> Eligible(string userId,CancellationToken ct)=>
        (await Reviewable.SingleOrDefaultAsync(x=>x==userId,ct))==userId;

    public async Task<ReviewPage> Queue(FraudQuery filter,CancellationToken ct)
    {
        const int size=12;
        var q=from c in Set<FraudCase>().AsNoTracking() join u in Set<Users>() on c.UserId equals u.Id
              select new {c.Id,c.UserId,Name=u.DisplayName,c.Rule,c.Priority,c.Status,c.ReviewerId,c.DecisionBy,
                  c.Revision,c.CreatedUtc,c.UpdatedUtc};
        if(!string.IsNullOrEmpty(filter.UserId))q=q.Where(x=>x.UserId==filter.UserId);
        if(!string.IsNullOrWhiteSpace(filter.Q))
        {
            var text=filter.Q.Trim();
            if(Guid.TryParse(text,out var id))q=q.Where(x=>x.Id==id);
            else q=q.Where(x=>x.Name.Contains(text)||x.UserId.Contains(text));
        }
        if(!string.IsNullOrEmpty(filter.Rule))q=q.Where(x=>x.Rule==filter.Rule);
        var total=await q.CountAsync(ct);
        var pending=await q.CountAsync(x=>x.Status=="new",ct);
        var review=await q.CountAsync(x=>x.Status=="review",ct);
        var appeals=await q.CountAsync(x=>x.Status=="appealed",ct);
        var high=await q.CountAsync(x=>x.Priority==3,ct);
        if(!string.IsNullOrEmpty(filter.Status))q=q.Where(x=>x.Status==filter.Status);
        if(filter.Priority!=null)q=q.Where(x=>x.Priority==filter.Priority);
        var matches=await q.CountAsync(ct);
        var items=await q.OrderBy(x=>x.Status=="appealed"?0:x.Status=="new"||x.Status=="review"?1:2)
            .ThenByDescending(x=>x.Priority).ThenByDescending(x=>x.UpdatedUtc).ThenBy(x=>x.Id)
            .Skip((filter.Page-1)*size).Take(size)
            .Select(c=>new CaseRow(c.Id,c.UserId,c.Name,c.Rule,c.Priority,c.Status,c.ReviewerId,c.DecisionBy,
                c.Revision,c.CreatedUtc,c.UpdatedUtc)).ToArrayAsync(ct);
        return new(total,pending,review,appeals,high,matches,size,items);
    }
    public Task<FraudCase?> FindCase(Guid id,CancellationToken ct)=>Set<FraudCase>().SingleOrDefaultAsync(x=>x.Id==id,ct);
    public Task<FraudEvent[]> Timeline(Guid id,CancellationToken ct)=>Set<FraudEvent>().AsNoTracking()
        .Where(x=>x.CaseId==id).OrderByDescending(x=>x.Revision).ToArrayAsync(ct);
    public Task<AppealRow[]> Appeals(string userId,CancellationToken ct)=>Set<FraudCase>().AsNoTracking()
        .Where(x=>x.UserId==userId && x.PublicReason!=null)
        .OrderByDescending(x=>x.UpdatedUtc).Select(x=>new AppealRow(x.Id,x.Revision,x.Status,x.PublicReason,x.UpdatedUtc))
        .ToArrayAsync(ct);

    public async Task<RiskHit[]> Signals(RiskRule rule,DateTime since,DateTime now,CancellationToken ct)
    {
        var users=Reviewable.Where(id=>!Set<FraudCase>().Any(c=>c.UserId==id && c.Rule==rule.Key &&
            (c.CreatedUtc>=since || c.Status=="new" || c.Status=="review" || c.Status=="appealed")));
        var events=rule.Key switch {
            "payments"=>from p in Set<Payments>() join b in Bookings on p.BookingId equals b.Id
                where p.Status=="failed" && p.CreatedUtc>=since && p.CreatedUtc<=now
                select new {User=b.Guest,Ref=p.Id,At=p.CreatedUtc,Key=(string?)null},
            "devices"=>from s in Set<Sessions>() where s.StartedUtc>=since && s.StartedUtc<=now && s.DeviceKey!=null
                select new {User=s.UserId,Ref=s.Id,At=s.StartedUtc!.Value,Key=s.DeviceKey},
            "cancellations"=>from c in Set<Cancellations>() where c.ActorId!=null && c.CreatedUtc>=since && c.CreatedUtc<=now
                select new {User=c.ActorId!,Ref=c.BookingId,At=c.CreatedUtc,Key=(string?)null},
            _=>throw new InvalidOperationException()
        };
        var hits=new List<RiskHit>();
        var candidates=await events.Where(x=>users.Contains(x.User)).GroupBy(x=>x.User)
            .Where(g=>g.Count()>=rule.Threshold).Select(g=>g.Key).ToArrayAsync(ct);
        foreach(var user in candidates)
        {
            var rows=events.Where(x=>x.User==user);
            var samples=rule.Key=="devices"
                ? await rows.GroupBy(x=>x.Key).Select(g=>g.OrderByDescending(x=>x.At).ThenBy(x=>x.Ref).First()).ToArrayAsync(ct)
                : await rows.OrderByDescending(x=>x.At).ThenBy(x=>x.Ref).Take(rule.Threshold).ToArrayAsync(ct);
            var signals=samples.OrderByDescending(x=>x.At).ThenBy(x=>x.Ref).DistinctBy(x=>x.Ref)
                .Take(rule.Threshold).Select(x=>new Signal(x.Ref,x.At)).ToArray();
            if(signals.Length==rule.Threshold)hits.Add(new(user,signals));
        }
        return hits.ToArray();
    }
    public async Task<bool> Record(FraudCase item,FraudEvent entry,string? notification,CancellationToken ct)
    {
        if(item.Revision==1)Add(item);
        Add(entry);
        if(entry.ActorId!=null) Add(new AuditEntry(Guid.NewGuid(),entry.ActorId,"fraud."+entry.Action,item.Id,entry.AtUtc,"") { Target=item.UserId, Revision=entry.Revision });
        if(notification!=null)Add(new Notifications{UserId=item.UserId,Kind="fraud.result",Title="بررسی حساب",
            Body=notification,CreatedUtc=entry.AtUtc});
        try {await SaveChangesAsync(ct);ChangeTracker.Clear();return true;}
        catch(DbUpdateException e) when(e is DbUpdateConcurrencyException ||
            e.InnerException is SqlException {Number:2601 or 2627} ||
            e.InnerException?.Message.Contains("UNIQUE constraint failed")==true)
        { ChangeTracker.Clear();return false; }
    }
}
