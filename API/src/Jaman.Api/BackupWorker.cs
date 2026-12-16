using Jaman.Application.Stays;
using Jaman.Infrastructure.Persistence;

public sealed class BackupWorker(IServiceScopeFactory scopes,BackupOptions options,ILogger<BackupWorker> log):BackgroundService
{
    public static BackupOptions Configure(WebApplicationBuilder builder,bool sqlite,string connection)
    {
        if(sqlite)return new(null,null,0);
        var config=builder.Configuration;
        var local=builder.Environment.IsDevelopment()&&new Microsoft.Data.SqlClient.SqlConnectionStringBuilder(connection)
            .DataSource.Equals(@"(localdb)\MSSQLLocalDB",StringComparison.OrdinalIgnoreCase);
        var folder=config["Backup:Directory"];
        var cert=config["Backup:Certificate"];
        var worker=config.GetConnectionString("BackupWorker");
        var hours=config.GetValue<int>("Backup:IntervalHours");
        if(local&&string.IsNullOrWhiteSpace(folder))
            folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Jaman","Backups");
        if(string.IsNullOrWhiteSpace(folder)||!Path.IsPathFullyQualified(folder)||hours is <0 or >720||
            !local&&(string.IsNullOrWhiteSpace(cert)||string.IsNullOrWhiteSpace(worker)))return new(null,null,0);
        if(local)Directory.CreateDirectory(folder);
        return new(folder,string.IsNullOrWhiteSpace(cert)?null:cert,hours,worker);
    }
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        if(!options.Enabled)return;
        using var timer=new PeriodicTimer(TimeSpan.FromSeconds(4));
        do
        {
            try
            {
                await using var scope=scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<SqlBackupRunner>().Tick(ct);
            }
            catch(OperationCanceledException) when(ct.IsCancellationRequested){return;}
            catch(Exception e){log.LogError("Backup worker unavailable ({Type})",e.GetType().Name);}
        }while(await timer.WaitForNextTickAsync(ct));
    }
}
