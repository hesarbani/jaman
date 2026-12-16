using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Jaman.Application.Stays;

public sealed class AiGateway(IConfiguration config,IHostEnvironment environment,TimeProvider time):IAiGateway,IDisposable
{
    readonly HttpClient client=new(new SocketsHttpHandler{
        AllowAutoRedirect=false,UseCookies=false,UseProxy=false,Credentials=null,ActivityHeadersPropagator=null,
        PooledConnectionLifetime=TimeSpan.FromMinutes(2),MaxResponseHeadersLength=16
    }){Timeout=Timeout.InfiniteTimeSpan,MaxResponseContentBufferSize=4096};
    readonly Dictionary<string,(int Failures,DateTimeOffset Until)> failures=new();
    sealed record Endpoint(AiModel Model,Uri Url,string Key);
    Endpoint? Load(string id)
    {
        var section=config.GetSection("Ai:Models:"+id);
        var key=section["Key"];
        var name=section["Name"];
        if(!Uri.TryCreate(section["Url"],UriKind.Absolute,out var url)||url.UserInfo.Length!=0||url.Query.Length!=0||
           url.Fragment.Length!=0||!(url.Scheme=="https"||environment.IsDevelopment()&&url.Scheme=="http"&&url.Host=="127.0.0.1")||
           key is not {Length:>=12 and <=4096}||!key.All(c=>c is >= '!' and <= '~')||
           name is not {Length:>=1 and <=64}||!name.All(c=>char.IsAsciiLetterOrDigit(c)||c is '-' or '_' or '.')||
           !long.TryParse(section["CostToman"],out var cost)||cost is <0 or >1000000000)return null;
        var stamp=Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{url.AbsoluteUri}\n{name}\n{cost}\n{key}")));
        return new(new(id,name,cost,stamp),url,key);
    }
    public AiModel[] Models()=>new[]{"fast","quality"}.Select(Load).OfType<Endpoint>().Select(x=>x.Model).ToArray();
    public async Task<AiAnswer> Evaluate(AiModel model,AiInput input,int timeout)
    {
        var endpoint=Load(model.Id);
        if(endpoint?.Model!=model)return new("provider",[]);
        lock(failures)if(failures.GetValueOrDefault(model.Id).Until>time.GetUtcNow())return new("limited",[]);
        var answer=await Send(endpoint,input,timeout);
        lock(failures)
        {
            var n=answer.Status=="ok"?0:failures.GetValueOrDefault(model.Id).Failures+1;
            failures[model.Id]=n>=3?(0,time.GetUtcNow().AddMinutes(1)):(n,default);
        }
        return answer;
    }
    async Task<AiAnswer> Send(Endpoint endpoint,AiInput input,int timeout)
    {
        using var request=new HttpRequestMessage(HttpMethod.Post,endpoint.Url);
        request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",endpoint.Key);
        request.Content=JsonContent.Create(new{model=endpoint.Model.Name,input});
        using var deadline=new CancellationTokenSource(timeout);
        try
        {
            using var response=await client.SendAsync(request,deadline.Token);
            if((int)response.StatusCode==429)return new("limited",[]);
            if(!response.IsSuccessStatusCode)return new("provider",[]);
            if(response.Content.Headers.ContentType?.MediaType!="application/json")return new("invalid",[]);
            using var doc=JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(deadline.Token),new JsonDocumentOptions{MaxDepth=3});
            var root=doc.RootElement;
            if(root.ValueKind!=JsonValueKind.Object||root.EnumerateObject().Count()!=1||
               !root.TryGetProperty("values",out var values)||values.ValueKind!=JsonValueKind.Array||
               values.GetArrayLength() is <1 or >9||values.EnumerateArray().Any(v=>v.ValueKind!=JsonValueKind.Number||!v.TryGetInt32(out _)))
                return new("invalid",[]);
            return new("ok",values.EnumerateArray().Select(v=>v.GetInt32()).ToArray());
        }
        catch(JsonException){return new("invalid",[]);}
        catch(OperationCanceledException){return new("timeout",[]);}
        catch(HttpRequestException){return new("network",[]);}
    }
    public void Dispose()=>client.Dispose();
}
