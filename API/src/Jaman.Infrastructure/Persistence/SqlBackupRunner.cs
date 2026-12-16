using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Jaman.Application.Stays;
using Jaman.Domain;

namespace Jaman.Infrastructure.Persistence;

// The session lock covers both claiming the job and the SQL operation, including across IIS processes.
public sealed class SqlBackupRunner(JamanDbContext db,BackupOptions options,TimeProvider clock)
{
    DateTime Now=>clock.GetUtcNow().UtcDateTime;
    static string Quote(string name)=>"["+name.Replace("]","]]")+"]";
    static string Literal(string value)=>"N'"+value.Replace("'","''")+"'";
    static SqlCommand Command(SqlConnection conn,string sql,string? file=null)
    {
        var cmd=new SqlCommand(sql,conn){CommandTimeout=14400};
        if(file!=null)cmd.Parameters.Add("@file",SqlDbType.NVarChar,4000).Value=file;
        return cmd;
    }
    static async Task Execute(SqlConnection conn,string sql,CancellationToken ct,string? file=null)
    {
        using var cmd=Command(conn,sql,file);
        await cmd.ExecuteNonQueryAsync(ct);
    }
    public async Task Tick(CancellationToken ct)
    {
        if(!options.Enabled||!db.Database.IsSqlServer())return;
        var jobs=db.Set<BackupJob>();
        var interval=options.IntervalHours;
        var due=Now.AddHours(-interval);
        async Task<bool> Schedule()=>interval>0&&!await jobs.AnyAsync(x=>x.Kind=="full"&&x.State!="prepared"&&x.CreatedUtc>=due,ct);
        if(!await jobs.AnyAsync(x=>x.Active!=null,ct)&&!await Schedule())return;
        var main=new SqlConnectionStringBuilder(db.Database.GetConnectionString());
        var name=main.InitialCatalog;
        var settings=options.WorkerConnection==null?main:new SqlConnectionStringBuilder(options.WorkerConnection);
        if(!string.Equals(main.DataSource,settings.DataSource,StringComparison.OrdinalIgnoreCase)||string.IsNullOrWhiteSpace(name))
            throw new InvalidOperationException("Backup server mismatch");
        settings.InitialCatalog="master";
        settings.Pooling=false;
        await using var conn=new SqlConnection(settings.ConnectionString);
        await conn.OpenAsync(ct);
        using var acquire=Command(conn,"DECLARE @result int; EXEC @result=sp_getapplock @Resource=@key,@LockMode='Exclusive',@LockOwner='Session',@LockTimeout=0; SELECT @result");
        acquire.Parameters.AddWithValue("@key","Jaman.Backup."+name.ToUpperInvariant());
        if((int)(await acquire.ExecuteScalarAsync(ct))!<0)return;
        var job=await jobs.SingleOrDefaultAsync(x=>x.Active!=null,ct);
        if(job==null)
        {
            if(!await Schedule())return;
            job=new BackupJob{CreatedUtc=Now,Reason="نسخه دوره‌ای",State="queued",Encrypted=options.Certificate!=null,Active=1};
            db.Add(job);
        }
        if(job.State=="running")
        {
            // Previous owner lost its SQL session. Never replay a possibly completed restore.
            job.Failure="interrupted";
        }
        else
        {
            job.State="running";
            job.StartedUtc=Now;
            await db.SaveChangesAsync(ct);
            try
            {
                var source=job.SourceId==null?null:await db.Backup(job.SourceId.Value,ct);
                if(job.Kind=="restore"&&!await db.Tested(job.SourceId!.Value,ct))job.Failure="test";
                else await Run(conn,name,job,source,ct);
            }
            catch(Exception e) when(!ct.IsCancellationRequested)
            {
                job.Failure=e is SqlException sql?sql.Number switch
                {
                    3201 or 3241 or 3013=>"media",229 or 262 or 916=>"permission", -2=>"timeout",_=>"sql"
                }:"validation";
            }
        }
        job.Active=null;
        job.FinishedUtc=Now;
        job.State=job.Failure==null?"done":"failed";
        db.Add(new AuditEntry(Guid.NewGuid(),job.ActorId??"system","backup."+job.State,job.Id,Now,job.Failure??job.Kind)
            {ActorRole=job.ActorId==null?"system":"admin",SessionId=job.SessionId,Target=job.Target??job.Kind,StatusCode=job.Failure==null?200:500});
        await db.SaveChangesAsync(ct);
    }

    async Task Run(SqlConnection conn,string name,BackupJob job,BackupJob? source,CancellationToken ct)
    {
        var file=Path.Combine(options.Directory!,"jaman-"+(source??job).Id.ToString("N")+".bak");
        if(job.Kind=="full")
        {
            if(job.Encrypted!=(options.Certificate!=null))throw new InvalidOperationException();
            var encryption=options.Certificate==null?"":", ENCRYPTION(ALGORITHM=AES_256, SERVER CERTIFICATE="+Quote(options.Certificate)+")";
            await Execute(conn,"BACKUP DATABASE "+Quote(name)+" TO DISK=@file WITH COPY_ONLY,CHECKSUM,NOINIT,NAME="+
                Literal("Jaman "+job.Id.ToString("N"))+encryption,ct,file);
        }
        else if(source is not {Kind:"full",State:"done"})throw new InvalidOperationException();
        using(var header=Command(conn,"RESTORE HEADERONLY FROM DISK=@file",file))
        await using(var r=await header.ExecuteReaderAsync(ct))
        {
            if(!await r.ReadAsync(ct)||!name.Equals((string)r["DatabaseName"],StringComparison.OrdinalIgnoreCase)||
                (string)r["BackupName"]!="Jaman "+(source??job).Id.ToString("N")||
                Convert.ToInt32(r["BackupType"])!=1||!(bool)r["HasBackupChecksums"]||(bool)r["IsDamaged"]||
                job.Encrypted&&(r["KeyAlgorithm"] as string)?.Trim()!="AES_256")throw new InvalidOperationException();
            job.SetId=(Guid)r["BackupSetGUID"];
            job.Bytes=Convert.ToInt64(r["CompressedBackupSize"]);
            if(source!=null&&(source.SetId!=job.SetId||source.Bytes!=job.Bytes)||await r.ReadAsync(ct))
                throw new InvalidOperationException();
        }
        await Execute(conn,"RESTORE VERIFYONLY FROM DISK=@file WITH CHECKSUM",ct,file);
        if(source==null)return;

        string target=(job.Kind=="test"?"JamanTest_":"JamanRecovery_")+job.Id.ToString("N");
        string safe=Quote(target);
        using var paths=Command(conn,"SELECT CONVERT(nvarchar(4000),SERVERPROPERTY('InstanceDefaultDataPath')),CONVERT(nvarchar(4000),SERVERPROPERTY('InstanceDefaultLogPath')),DB_ID("+Literal(target)+")");
        string data,log;
        await using(var reader=await paths.ExecuteReaderAsync(ct))
        {
            await reader.ReadAsync(ct);
            if(!reader.IsDBNull(2))throw new InvalidOperationException();
            data=reader.GetString(0);log=reader.GetString(1);
        }
        var moves=new List<string>();
        using(var list=Command(conn,"RESTORE FILELISTONLY FROM DISK=@file",file))
        await using(var reader=await list.ExecuteReaderAsync(ct))
        {
            while(await reader.ReadAsync(ct))
            {
                var type=(string)reader["Type"];
                if(type is not ("D" or "L"))throw new InvalidOperationException();
                var path=Path.Combine(type=="L"?log:data,target+"_"+moves.Count+(type=="L"?".ldf":".mdf"));
                moves.Add("MOVE "+Literal((string)reader["LogicalName"])+" TO "+Literal(path));
            }
        }
        await Execute(conn,"RESTORE DATABASE "+safe+" FROM DISK=@file WITH CHECKSUM,RECOVERY,"+string.Join(",",moves),ct,file);
        job.Target=target;
        try
        {
            using var check=Command(conn,"DBCC CHECKDB ("+safe+") WITH NO_INFOMSGS,ALL_ERRORMSGS,TABLERESULTS");
            await using(var result=await check.ExecuteReaderAsync(ct))
            {
                do{if(await result.ReadAsync(ct))throw new InvalidOperationException();}while(await result.NextResultAsync(ct));
            }
            await Execute(conn,"SELECT TOP(1) [Id] FROM "+safe+".dbo.Users; SELECT TOP(1) [Id] FROM "+safe+".dbo.Stays;",ct);
            if(job.Kind=="restore")
            {
                await Execute(conn,"ALTER DATABASE "+safe+" SET READ_ONLY",ct);
                using var ready=Command(conn,"SELECT is_read_only FROM sys.databases WHERE name="+Literal(target)+" AND state=0");
                if(await ready.ExecuteScalarAsync(ct) is not true)throw new InvalidOperationException();
            }
        }
        finally
        {
            // Only a new, successfully created drill database is eligible for automatic removal.
            if(job.Kind=="test")
            {
                await Execute(conn,"DROP DATABASE "+safe,CancellationToken.None);
                job.Target=null;
            }
        }
    }
}
