using System.Diagnostics;
using Jaman.Application.Stays;

public sealed class TrafficRecorder(RequestDelegate next,SystemMetrics metrics)
{
    public async Task InvokeAsync(HttpContext http)
    {
        var path=http.Request.Path;
        if(!path.StartsWithSegments("/api/v1")||path.StartsWithSegments("/api/v1/health")||
           path.StartsWithSegments("/api/v1/admin/monitoring")||HttpMethods.IsOptions(http.Request.Method))
        {
            await next(http);
            return;
        }
        var route=(http.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText??"—";
        var method=http.Request.Method switch {"GET" or "POST" or "PUT" or "DELETE" or "PATCH" or "HEAD"=>http.Request.Method,_=>"OTHER"};
        var timer=Stopwatch.StartNew();
        var status=500;
        try
        {
            await next(http);
            status=http.Response.StatusCode;
        }
        finally
        {
            metrics.Record(method,route,http.RequestAborted.IsCancellationRequested?499:status,(int)timer.ElapsedMilliseconds);
        }
    }
}

public sealed class MonitoringWorker(IServiceScopeFactory scopes,TimeProvider clock,ILogger<MonitoringWorker> logger):BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer=new PeriodicTimer(TimeSpan.FromSeconds(30),clock);
        do
        {
            try
            {
                await using var scope=scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<MonitoringHandler>().Scan(ct);
            }
            catch(OperationCanceledException) when(ct.IsCancellationRequested){return;}
            catch(Exception e){logger.LogWarning("Monitoring scan failed ({Type})",e.GetType().Name);}
        }while(await timer.WaitForNextTickAsync(ct));
    }
}
