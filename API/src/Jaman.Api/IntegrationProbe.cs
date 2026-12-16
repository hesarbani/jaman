using System.Diagnostics;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using Jaman.Application.Stays;

// An operator provisions the read-only health endpoint and keys on the API server.
// Neither addresses nor credential values are accepted from the administration UI.
public sealed class IntegrationProbe(IConfiguration settings,IHostEnvironment environment):IIntegrationProbe,IDisposable
{
    readonly HttpClient client=new(new SocketsHttpHandler{
        AllowAutoRedirect=false,UseCookies=false,UseProxy=false,Credentials=null,
        PooledConnectionLifetime=TimeSpan.FromMinutes(2),MaxResponseHeadersLength=16,
        ActivityHeadersPropagator=null
    }){Timeout=Timeout.InfiniteTimeSpan};

    static bool ValidKey(string? key)=>key is { Length: >= 12 and <= 4096 }&&key.All(c=>c is >= '!' and <= '~');
    (IntegrationConfig config,Uri? url,string? key) Load(string service,string mode,string slot)
    {
        var section=settings.GetSection($"Integrations:{service}:{mode}");
        var raw=section["HealthUrl"];
        var key=section["Key"+slot];
        var other=section[slot=="A"?"KeyB":"KeyA"];
        var local=environment.IsDevelopment();
        if(mode=="production"&&!environment.IsProduction())return (new("locked","",false),null,null);
        if(string.IsNullOrWhiteSpace(raw))return (new("missing","",false),null,null);
        if(!Uri.TryCreate(raw,UriKind.Absolute,out var url)||url.UserInfo.Length!=0||url.Query.Length!=0||url.Fragment.Length!=0||
           !(url.Scheme=="https"||local&&mode=="sandbox"&&url.Scheme=="http"&&url.Host=="127.0.0.1"))
            return (new("invalid","",false),null,null);
        var alternate=ValidKey(other)&&key!=other;
        if(!ValidKey(key))return (new("keyMissing","",alternate),null,null);
        var stamp=Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(url.AbsoluteUri+"\n"+slot+"\n"+key)));
        return (new("ready",stamp,alternate),url,key);
    }
    public IntegrationConfig Describe(string service,string mode,string slot)=>Load(service,mode,slot).config;
    public async Task<ProbeResult> Probe(string service,string mode,string slot,int timeout,string expectedStamp,CancellationToken ct)
    {
        var (config,url,key)=Load(service,mode,slot);
        if(config.Status!="ready"||config.Stamp!=expectedStamp)throw new RequestError("تنظیمات سرور تغییر کرده است",409);
        using var request=new HttpRequestMessage(HttpMethod.Get,url);
        request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",key);
        request.Headers.CacheControl=new CacheControlHeaderValue{NoCache=true,NoStore=true};
        using var deadline=CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(TimeSpan.FromSeconds(timeout));
        var timer=Stopwatch.StartNew();
        string status;
        try
        {
            using var response=await client.SendAsync(request,HttpCompletionOption.ResponseHeadersRead,deadline.Token);
            status=(int)response.StatusCode switch{
                200 or 204=>"ok",401 or 403=>"denied",429=>"limited",>=300 and <400=>"redirect",
                >=500=>"unavailable",_=>"unexpected"
            };
        }
        catch(OperationCanceledException) when(!ct.IsCancellationRequested){status="timeout";}
        catch(HttpRequestException){status="network";}
        return new(status,(int)timer.ElapsedMilliseconds);
    }
    public void Dispose()=>client.Dispose();
}

public sealed class IntegrationMonitor(SystemMetrics metrics,IServiceScopeFactory scopes,TimeProvider clock,ILogger<IntegrationMonitor> logger):BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer=new PeriodicTimer(TimeSpan.FromMinutes(1),clock);
        while(await timer.WaitForNextTickAsync(ct))
        {
            try
            {
                await using var scope=scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<IntegrationHandler>().Monitor(ct);
                metrics.Beat("integration",true);
            }
            catch(OperationCanceledException) when(ct.IsCancellationRequested){return;}
            catch(Exception e){metrics.Beat("integration",false);logger.LogWarning("Integration monitor deferred ({Type})",e.GetType().Name);}
        }
    }
}
