using Jaman.Application.Stays;
using Jaman.Domain;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IActivityStore
{
    public Actor? AuditActor {get;set;}
    public string? AuditRequest {get;set;}
    public Guid? AuditSession {get;set;}

    public override async Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess,CancellationToken cancellationToken=default)
    {
        foreach(var entry in ChangeTracker.Entries<AuditEntry>())
        {
            if(entry.State is EntityState.Deleted or EntityState.Modified)throw new InvalidOperationException("Immutable audit record");
            var x=entry.Entity;
            if(entry.State!=EntityState.Added || AuditActor==null || AuditActor.Id!=x.ActorId)continue;
            x.ActorRole=AuditActor.Role;
            if(AuditActor.Role=="admin")x.ActorName=AuditActor.Name[..Math.Min(160,AuditActor.Name.Length)];
            x.SessionId??=AuditSession;
            x.RequestId=AuditRequest;
            x.StatusCode??=x.Action=="session.logout"?204:200;
        }
        if (sms != null) await CaptureMessages(sms,cancellationToken);
        return await base.SaveChangesAsync(acceptAllChangesOnSuccess,cancellationToken);
    }

    public async Task LogExport(AuditEntry item,CancellationToken ct)
    {
        Add(item);
        await SaveChangesAsync(ct);
    }

    public async Task<ActivityResult> SearchActivity(ActivityFilter f,int skip,int take,CancellationToken ct)
    {
        var q=f.Query;
        var rows=Set<AuditEntry>().AsNoTracking().Where(x=>x.AtUtc<=f.Snapshot &&
            (x.ActorRole=="admin" || (x.ActorRole==null && x.ActorId!="system" &&
                (x.Action.StartsWith("role.") || x.Action.StartsWith("account.") ||
                 x.Action=="host.suspended" || x.Action=="host.resumed" || x.Action=="ticket.replied" ||
                 x.Action=="stay.published" || x.Action=="stay.rejected" ||
                 (x.Action.StartsWith("fraud.") && x.Action!="fraud.appealed") ||
                 (f.Admins.Contains(x.ActorId) && (x.Action.StartsWith("session.") || x.Action=="booking.cancelled"))))));
        if(!f.IncludeFraud)rows=rows.Where(x=>!x.Action.StartsWith("fraud."));
        if(f.Start is {} start)rows=rows.Where(x=>x.AtUtc>=start);
        if(f.End is {} end)rows=rows.Where(x=>x.AtUtc<end);
        if(q.ActorId!=null)rows=rows.Where(x=>x.ActorId==q.ActorId);
        if(q.Category!=null)rows=rows.Where(x=>x.Action.StartsWith(q.Category+"."));
        rows=q.Outcome switch {
            "success"=>rows.Where(x=>x.StatusCode<400),
            "denied"=>rows.Where(x=>x.StatusCode==401 || x.StatusCode==403),
            "failed"=>rows.Where(x=>x.StatusCode>=400 && x.StatusCode!=401 && x.StatusCode!=403),
            "legacy"=>rows.Where(x=>x.StatusCode==null),
            _=>rows
        };
        if(q.Q is {Length:>0} term)
        {
            Guid.TryParse(term,out var id);
            rows=rows.Where(x=>x.ActorId.Contains(term) || (x.ActorName!=null && x.ActorName.Contains(term)) ||
                (x.Target!=null && x.Target.Contains(term)) || x.RequestId==term || x.Action.Contains(term) ||
                (id!=Guid.Empty && (x.ResourceId==id || x.Id==id)));
        }
        var stats=await rows.GroupBy(x=>1).Select(g=>new {Total=g.Count(),Managers=g.Select(x=>x.ActorId).Distinct().Count(),
            Denied=g.Count(x=>x.StatusCode==401 || x.StatusCode==403),Failed=g.Count(x=>x.StatusCode>=400 && x.StatusCode!=401 && x.StatusCode!=403)})
            .SingleOrDefaultAsync(ct);
        if(stats==null)return new(0,0,0,0,[]);
        var items=await rows.OrderByDescending(x=>x.AtUtc).ThenByDescending(x=>x.Id).Skip(skip).Take(take).ToArrayAsync(ct);
        return new(stats.Total,stats.Managers,stats.Denied,stats.Failed,items);
    }
}
