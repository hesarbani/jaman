using Jaman.Application.Stays;

public sealed class FraudWorker(SystemMetrics metrics,IServiceScopeFactory scopes,TimeProvider clock,ILogger<FraudWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer=new PeriodicTimer(TimeSpan.FromMinutes(5),clock);
        do
        {
            try
            {
                await using var scope=scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<FraudHandler>().Scan(ct);
                metrics.Beat("fraud",true);
            }
            catch(OperationCanceledException) when(ct.IsCancellationRequested){return;}
            catch(Exception e){metrics.Beat("fraud",false);logger.LogError(e,"Fraud scan failed. Retrying on next interval");}
        } while(await timer.WaitForNextTickAsync(ct));
    }
}
