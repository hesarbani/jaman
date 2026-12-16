using Jaman.Domain;

namespace Jaman.Application.Stays;

public record BackupOptions(string? Directory,string? Certificate,int IntervalHours,string? WorkerConnection=null)
{
    public bool Enabled=>Directory!=null;
}
public record BackupCommand(string? Action,Guid? Id,Guid? SourceId,string? Reason,bool Confirm=false,string? Code=null);
public interface IBackupStore
{
    Task<object> BackupPage(int page,bool history,Guid? source,CancellationToken ct);
    Task<BackupJob?> Backup(Guid id,CancellationToken ct);
    Task<bool> Tested(Guid id,CancellationToken ct);
    Task StoreJob(BackupJob job,AuditEntry audit,CancellationToken ct);
}

public class BackupHandler(IBackupStore store,BackupOptions options,TimeProvider time)
{
    static void Check(Actor actor,string permission)
    {
        if(!actor.Can("backup.read")||!actor.Can("backup."+permission))throw new RequestError("دسترسی ندارید",403);
    }
    public async Task<object> Read(Actor actor,int page,bool history,Guid? source,CancellationToken ct)
    {
        Check(actor,"read");
        if(page is <1 or >100000)throw new RequestError("شماره صفحه معتبر نیست");
        return new {options.Enabled,encrypted=options.Certificate!=null,options.IntervalHours,
            now=time.GetUtcNow().UtcDateTime,data=await store.BackupPage(page,history,source,ct)};
    }

    public async Task<object> Change(Actor actor,Guid session,BackupCommand c,CancellationToken ct)
    {
        Check(actor,"read");
        var now=time.GetUtcNow().UtcDateTime;
        BackupJob job;
        bool submit=c.Action=="confirm";
        if(submit)
        {
            if(c.Id==null||!c.Confirm)throw new RequestError("تأیید نهایی الزامی است");
            job=await store.Backup(c.Id.Value,ct)??throw new RequestError("درخواست پیدا نشد",404);
            if(job.ActorId!=actor.Id||job.SessionId!=session)throw new RequestError("درخواست متعلق به این نشست نیست",403);
            if(job.State!="prepared"||now>=job.CreatedUtc.AddMinutes(5))
                throw new RequestError("درخواست منقضی یا قبلاً اجرا شده است",409);
            if(c.Code?.Trim().ToUpperInvariant()!=job.Id.ToString("N")[..6].ToUpperInvariant())
                throw new RequestError("کد تأیید صحیح نیست");
        }
        else
        {
            if(c.Action is not ("full" or "test" or "restore")||c.Confirm||c.Id!=null||
                (c.Action=="full")!=(c.SourceId==null)||c.Reason?.Trim() is not {Length:>=5 and <=500} reason)
                throw new RequestError("نوع عملیات، نسخه و دلیل ۵ تا ۵۰۰ حرفی را بررسی کنید");
            job=new(){Kind=c.Action,SourceId=c.SourceId,ActorId=actor.Id,SessionId=session,CreatedUtc=now,
                Reason=reason,Encrypted=options.Certificate!=null};
        }
        Check(actor,job.Kind);
        if(!options.Enabled)throw new RequestError("ذخیره‌سازی پشتیبان SQL Server پیکربندی نشده است",409);
        if(job.SourceId is Guid id)
        {
            var source=await store.Backup(id,ct);
            if(source is not {Kind:"full",State:"done"})throw new RequestError("نسخه معتبر پیدا نشد",404);
            job.Encrypted=source.Encrypted;
            if(job.Kind=="restore"&&!await store.Tested(id,ct))throw new RequestError("ابتدا آزمون بازیابی موفق لازم است",409);
        }
        if(submit)
        {
            // Order attempts by confirmation, including requests prepared in different tabs.
            job.CreatedUtc=now;
            job.State="queued";
            job.Active=1;
        }
        await store.StoreJob(job,new AuditEntry(Guid.NewGuid(),actor.Id,"backup."+(submit?job.Kind:"prepare"),
            job.Id,now,job.Reason){Target=job.SourceId?.ToString()??job.Kind},ct);
        return new {job.Id,job.Kind,job.SourceId,job.State,job.Reason,expiresUtc=job.CreatedUtc.AddMinutes(5)};
    }
}
