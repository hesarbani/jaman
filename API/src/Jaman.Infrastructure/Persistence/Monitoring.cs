using Microsoft.EntityFrameworkCore;
using Jaman.Domain;
using Jaman.Application.Stays;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext:IMonitoringStore
{
    public async Task<DatabaseHealth> Inspect(DateTime now,DateTime cutoff,DateOnly today,CancellationToken ct)
    {
        var timer=System.Diagnostics.Stopwatch.StartNew();
        await Stays.AsNoTracking().Select(x=>x.Id).Take(1).ToListAsync(ct);
        timer.Stop();
        bool ready=!Database.IsSqlServer()||!(await Database.GetPendingMigrationsAsync(ct)).Any();
        var scheduled=Set<Broadcast>().Where(x=>x.State=="scheduled");
        return new(ready,timer.ElapsedMilliseconds,new(
            await scheduled.CountAsync(x=>x.ScheduledUtc<=now,ct),
            await scheduled.CountAsync(x=>x.ScheduledUtc>now,ct),
            await Bookings.CountAsync(x=>x.Status=="requested"&&(x.CreatedUtc<=cutoff||x.Arrival<today),ct),
            await Tickets.CountAsync(x=>x.State!="closed"&&x.State!="waiting",ct),
            await Set<Dispute>().CountAsync(x=>x.ClosedUtc==null&&x.DueUtc<now,ct)));
    }
    public async Task<MonitoringIncident[]> Incidents(bool history,CancellationToken ct)
    {
        var rows=Set<MonitoringIncident>();
        var active=rows.Where(x=>x.ResolvedUtc==null).OrderByDescending(x=>x.OpenedUtc);
        if(!history)return await active.ToArrayAsync(ct);
        return (await active.AsNoTracking().ToArrayAsync(ct)).Concat(await rows.AsNoTracking()
            .Where(x=>x.ResolvedUtc!=null).OrderByDescending(x=>x.ResolvedUtc).Take(50).ToArrayAsync(ct)).ToArray();
    }
    public async Task SaveIncidents(IEnumerable<MonitoringIncident> added,AuditEntry? audit,CancellationToken ct)
    {
        AddRange(added);
        if(audit!=null)Add(audit);
        try{await SaveChangesAsync(ct);}
        catch(DbUpdateConcurrencyException){throw new RequestError("وضعیت هشدار تغییر کرده است",409);}
    }
}
