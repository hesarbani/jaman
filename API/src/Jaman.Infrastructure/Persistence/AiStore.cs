using Microsoft.EntityFrameworkCore;
using Microsoft.Data.SqlClient;
using Jaman.Application.Stays;
using Jaman.Domain;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext:IAiStore
{
    public Task<AiPolicy[]> Policies(CancellationToken ct)=>Set<AiPolicy>().ToArrayAsync(ct);
    public Task<AiRun?> Run(Guid id,CancellationToken ct)=>Set<AiRun>().SingleOrDefaultAsync(x=>x.Id==id,ct);
    public Task<AiUsage[]> AiTotals(DateTime start,DateTime end,CancellationToken ct)
    {
        var cutoff=DateTime.UtcNow.AddSeconds(-30);
        return Set<AiRun>().AsNoTracking().Where(x=>x.AtUtc>=start&&x.AtUtc<end)
            .GroupBy(x=>x.Feature).Select(g=>new AiUsage(g.Key,g.Count(),g.Sum(x=>x.Cost),
                g.Count(x=>x.Status!="ok"&&x.Status!="local"&&(x.Status!="pending"||x.AtUtc<cutoff)),
                g.Count(x=>x.Decision==null&&(x.Status=="ok"||x.Status=="local")),
                g.Count(x=>x.Decision!=null),g.Count(x=>x.Decision=="approve"),
                g.Average(x=>x.Score),g.Average(x=>x.LatencyMs))).ToArrayAsync(ct);
    }

    public async Task<object> Runs(string? feature,string filter,int page,DateTime now,CancellationToken ct)
    {
        var cutoff=now.AddSeconds(-30);
        var q=Set<AiRun>().AsNoTracking();
        if(feature!=null)q=q.Where(x=>x.Feature==feature);
        q=filter switch{
            "waiting"=>q.Where(x=>x.Decision==null&&(x.Status=="ok"||x.Status=="local")),
            "errors"=>q.Where(x=>x.Status!="ok"&&x.Status!="local"&&(x.Status!="pending"||x.AtUtc<cutoff)),
            "reviewed"=>q.Where(x=>x.Decision!=null),
            _=>q
        };
        var total=await q.CountAsync(ct);
        var items=await q.OrderByDescending(x=>x.AtUtc).ThenBy(x=>x.Id).Skip((page-1)*10).Take(10).ToArrayAsync(ct);
        foreach(var x in items.Where(x=>x.Status=="pending"&&x.AtUtc<cutoff))x.Status="interrupted";
        return new{items,total};
    }

    public async Task SaveAi(AiPolicy? policy,AiRun? run,AuditEntry? audit,CancellationToken ct)
    {
        if(policy!=null&&Entry(policy).State==EntityState.Detached)Add(policy);
        if(run!=null&&Entry(run).State==EntityState.Detached)Add(run);
        if(audit!=null)Add(audit);
        try{await SaveChangesAsync(ct);}
        catch(Exception e) when(e is DbUpdateConcurrencyException||e.GetBaseException() is SqlException{Number:2601 or 2627 or 1205}||
            Database.ProviderName=="Microsoft.EntityFrameworkCore.Sqlite"&&e.GetBaseException().Message.Contains("UNIQUE constraint"))
        {throw new RequestError("تنظیمات یا مصرف هم‌زمان تغییر کرد. صفحه را تازه کنید",409);}
    }
}
