using Jaman.Application.Stays;

public sealed class BroadcastWorker(SystemMetrics metrics,IServiceScopeFactory scopes,TimeProvider clock,ILogger<BroadcastWorker> logger):BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer=new PeriodicTimer(TimeSpan.FromSeconds(10),clock);
        do
        {
            try
            {
                await using var scope=scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<BroadcastHandler>().Dispatch(ct);
                metrics.Beat("broadcast",true);
            }
            catch(OperationCanceledException) when(ct.IsCancellationRequested){return;}
            catch(Exception e){metrics.Beat("broadcast",false);logger.LogError(e,"Scheduled notification dispatch failed. Will retry.");}
        }while(await timer.WaitForNextTickAsync(ct));
    }
}
