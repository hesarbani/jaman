using Jaman.Domain;

namespace Jaman.Application.Stays;

public record IntegrationCommand(string Service,string Mode,int Revision,string Action,string Reason,bool Confirm,
    int? TimeoutSeconds=null,int? IntervalMinutes=null);
public record IntegrationConfig(string Status,string Stamp,bool AlternateReady);
public record ProbeResult(string Result,int? LatencyMs);
public record IntegrationView(string Service,string Mode,int Revision,bool Enabled,string Slot,bool AlternateReady,
    int TimeoutSeconds,int IntervalMinutes,string Configuration,string Result,int Failures,int? LatencyMs,
    DateTime? CheckedUtc,DateTime? RetryUtc,DateTime? RotatedUtc);
public record IntegrationPage(IntegrationView[] Rows,IntegrationEvent[] History,DateTime Now);
public interface IIntegrationProbe
{
    IntegrationConfig Describe(string service,string mode,string slot);
    Task<ProbeResult> Probe(string service,string mode,string slot,int timeout,string expectedStamp,CancellationToken ct);
}
public interface IIntegrationStore
{
    Task<Integration[]> Connections(CancellationToken ct);
    Task<IntegrationEvent[]> IntegrationHistory(string service,string mode,CancellationToken ct);
    Task RecordIntegration(Integration state,IntegrationEvent entry,CancellationToken ct);
}

public class IntegrationHandler(IIntegrationStore store,IIntegrationProbe connector,TimeProvider clock)
{
    static readonly string[] Services=["sms","payment","map","storage","push","email"];
    static void Check(Actor a,string permission)
    {
        if(!a.Can("integrations.read")||!a.Can(permission))throw new RequestError("دسترسی ندارید",403);
    }
    static void Validate(string? service,string? mode)
    {
        if(!Services.Contains(service)||mode is not ("sandbox" or "production"))throw new RequestError("سرویس یا محیط معتبر نیست");
    }
    IntegrationView View(Integration x)
    {
        var config=connector.Describe(x.Service,x.Mode,x.Slot);
        var current=config.Status=="ready"&&x.ConfigStamp==config.Stamp;
        return new(x.Service,x.Mode,x.Revision,x.Enabled&&current,x.Slot,config.AlternateReady,
            x.TimeoutSeconds,x.IntervalMinutes,config.Status,current?x.Result:"unknown",current?x.Failures:0,
            current?x.LatencyMs:null,current?x.CheckedUtc:null,current?x.RetryUtc:null,x.RotatedUtc);
    }
    public async Task<IntegrationPage> Read(Actor a,string mode,string? service,CancellationToken ct)
    {
        Check(a,"integrations.read");
        Validate(service??"sms",mode);
        var all=await store.Connections(ct);
        var rows=Services.Where(k=>service==null||k==service).Select(k=>View(
            all.SingleOrDefault(x=>x.Service==k&&x.Mode==mode)??new Integration{Service=k,Mode=mode})).ToArray();
        return new(rows,service==null?[]:await store.IntegrationHistory(service,mode,ct),clock.GetUtcNow().UtcDateTime);
    }
    public async Task<Guid> Change(Actor a,IntegrationCommand c,CancellationToken ct)
    {
        Check(a,c.Action switch{"test"=>"integrations.test","rotate"=>"integrations.rotate",_=>"integrations.manage"});
        Validate(c.Service,c.Mode);
        var reason=c.Reason?.Trim();
        if(reason==null||reason.Length is <3 or >500||!c.Confirm||
            c.Action is not ("test" or "enable" or "disable" or "configure" or "rotate"))
            throw new RequestError("اقدام، دلیل و تأیید را بررسی کنید");
        var x=(await store.Connections(ct)).SingleOrDefault(v=>v.Service==c.Service&&v.Mode==c.Mode)??
            new Integration{Service=c.Service,Mode=c.Mode};
        if(x.Revision!=c.Revision)throw new RequestError("وضعیت تغییر کرده است. صفحه را تازه کنید",409);
        if(c.Action=="configure")
        {
            if(c.TimeoutSeconds is not (>=1 and <=15)||c.IntervalMinutes is not (>=5 and <=1440))
                throw new RequestError("مهلت ۱ تا ۱۵ ثانیه و فاصله پایش ۵ تا ۱۴۴۰ دقیقه است");
            x.TimeoutSeconds=c.TimeoutSeconds.Value;
            x.IntervalMinutes=c.IntervalMinutes.Value;
        }
        if(c.Action=="disable")x.Enabled=false;
        return await Apply(x,c.Action,a.Id,reason,ct);
    }
    async Task<Guid> Apply(Integration x,string action,string? actor,string reason,CancellationToken ct)
    {
        var now=clock.GetUtcNow().UtcDateTime;
        var slot=x.Slot;
        var result=new ProbeResult("saved",null);
        if(action is "test" or "enable" or "rotate" or "monitor")
        {
            var current=connector.Describe(x.Service,x.Mode,x.Slot);
            if(current.Stamp!=x.ConfigStamp)
            {
                x.Enabled=false;x.Failures=0;x.RetryUtc=null;
            }
            if(action=="rotate")
            {
                if(!current.AlternateReady)throw new RequestError("کلید جایگزین متفاوت روی سرور آماده نیست");
                slot=slot=="A"?"B":"A";
            }
            else if(x.RetryUtc>now)throw new RequestError("پس از پایان وقفه دوباره تلاش کنید",409);
            var config=connector.Describe(x.Service,x.Mode,slot);
            if(config.Status!="ready")throw new RequestError("پیکربندی سرویس روی سرور کامل نیست",409);
            result=await connector.Probe(x.Service,x.Mode,slot,x.TimeoutSeconds,config.Stamp,ct);
            now=clock.GetUtcNow().UtcDateTime;
            if(action!="rotate"||result.Result=="ok")
            {
                x.ConfigStamp=config.Stamp;x.CheckedUtc=now;x.Result=result.Result;x.LatencyMs=result.LatencyMs;
                x.Failures=x.Result=="ok"?0:x.Failures+1;
                x.RetryUtc=x.Failures>=3?now.AddMinutes(5):null;
                if(action=="enable")x.Enabled=x.Result=="ok";
                if(action=="rotate"){x.Slot=slot;x.RotatedUtc=now;}
            }
        }
        var entry=new IntegrationEvent{Service=x.Service,Mode=x.Mode,ActorId=actor,Reason=reason,Action=action,
            Revision=++x.Revision,Result=result.Result,LatencyMs=result.LatencyMs,Slot=slot,AtUtc=now};
        await store.RecordIntegration(x,entry,ct);
        return entry.Id;
    }
    public async Task Monitor(CancellationToken ct)
    {
        var now=clock.GetUtcNow().UtcDateTime;
        foreach(var x in await store.Connections(ct))
        {
            if(!x.Enabled||x.RetryUtc>now||x.CheckedUtc?.AddMinutes(x.IntervalMinutes)>now)continue;
            Validate(x.Service,x.Mode);
            if(!View(x).Enabled)continue;
            await Apply(x,"monitor",null,"پایش دوره‌ای",ct);
        }
    }
}
