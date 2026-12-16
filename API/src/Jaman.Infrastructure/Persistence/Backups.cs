using Microsoft.EntityFrameworkCore;
using Microsoft.Data.SqlClient;
using Jaman.Application.Stays;
using Jaman.Domain;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext:IBackupStore
{
    public Task<BackupJob?> Backup(Guid id,CancellationToken ct)=>Set<BackupJob>().SingleOrDefaultAsync(x=>x.Id==id,ct);
    public async Task<bool> Tested(Guid id,CancellationToken ct)=>
        await Set<BackupJob>().Where(x=>x.SourceId==id&&x.Kind=="test"&&x.State!="prepared")
            .OrderByDescending(x=>x.CreatedUtc).Select(x=>x.State).FirstOrDefaultAsync(ct)=="done";
    public async Task<object> BackupPage(int page,bool history,Guid? source,CancellationToken ct)
    {
        var all=Set<BackupJob>().AsNoTracking().Where(x=>x.State!="prepared");
        var full=all.Where(x=>x.Kind=="full"&&x.State=="done");
        var query=history?all:full;
        if(source!=null)query=query.Where(x=>x.SourceId==source||x.Id==source);
        var rows=await query.OrderByDescending(x=>x.CreatedUtc).ThenBy(x=>x.Id).Skip((page-1)*10).Take(10)
            .Select(x=>new{x.Id,x.Kind,x.State,x.CreatedUtc,x.StartedUtc,x.FinishedUtc,x.ActorId,x.SourceId,x.Bytes,
                x.Encrypted,x.Reason,x.Failure,x.Target,
                test=all.Where(t=>t.SourceId==x.Id&&t.Kind=="test").OrderByDescending(t=>t.CreatedUtc)
                    .Select(t=>t.State).FirstOrDefault()}).ToArrayAsync(ct);
        return new{rows,total=await query.CountAsync(ct),count=await full.CountAsync(ct),
            latest=await full.MaxAsync(x=>x.FinishedUtc,ct),
            tested=await all.Where(x=>x.Kind=="test"&&x.State=="done").MaxAsync(x=>x.FinishedUtc,ct),
            failed=await all.CountAsync(x=>x.State=="failed",ct),
            active=await all.Where(x=>x.Active!=null).Select(x=>new{x.Id,x.Kind,x.State,x.StartedUtc}).SingleOrDefaultAsync(ct)};
    }

    public async Task StoreJob(BackupJob job,AuditEntry audit,CancellationToken ct)
    {
        if(job.State=="prepared")Add(job);
        Add(audit);
        try{await SaveChangesAsync(ct);}
        catch(Exception e) when(e is DbUpdateConcurrencyException||e.GetBaseException() is SqlException{Number:2601 or 2627 or 1205})
        {throw new RequestError("عملیات دیگری در حال اجراست یا درخواست ثبت شده است",409);}
    }
}
