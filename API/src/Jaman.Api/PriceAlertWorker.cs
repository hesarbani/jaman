using Jaman.Application.Stays;

public sealed class PriceAlertWorker(IServiceScopeFactory scopes,TimeProvider time,ILogger<PriceAlertWorker> logger):BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer=new PeriodicTimer(TimeSpan.FromMinutes(1),time);
        do{
            try{
                await using var scan=scopes.CreateAsyncScope();
                var ids=await scan.ServiceProvider.GetRequiredService<PriceAlertHandler>().Due(ct);
                foreach(var id in ids){
                    ct.ThrowIfCancellationRequested();
                    try{
                        await using var scope=scopes.CreateAsyncScope();
                        await scope.ServiceProvider.GetRequiredService<PriceAlertHandler>().CheckDue(id,ct);
                    }catch(RequestError e)when(e.Code is 404 or 409){}
                    catch(Exception ex)when(!ct.IsCancellationRequested){logger.LogWarning(ex,"Price alert check failed for {Id}",id);}
                }
            }catch(OperationCanceledException)when(ct.IsCancellationRequested){return;}
            catch(Exception ex){logger.LogError(ex,"Price alert scan failed");}
        }while(await timer.WaitForNextTickAsync(ct));
    }
}
