using Jaman.Domain;

namespace Jaman.Application.Stays;

public record QueueDepth(int Due,int Future,int Expired,int Tickets,int Overdue);
public record DatabaseHealth(bool Ready,long Ms,QueueDepth Queues);
public record MonitorAck(Guid Id,int Revision,string? Note,bool Confirm);
public record ServiceHealth(string Service,string Mode,string State,int? Ms,DateTime? CheckedUtc);
public interface IMonitoringStore
{
    Task<DatabaseHealth> Inspect(DateTime now,DateTime cutoff,DateOnly today,CancellationToken ct);
    Task<MonitoringIncident[]> Incidents(bool history,CancellationToken ct);
    Task SaveIncidents(IEnumerable<MonitoringIncident> added,AuditEntry? audit,CancellationToken ct);
}

public class MonitoringHandler(IMonitoringStore store,IIntegrationStore connections,IIntegrationProbe probe,
    SystemMetrics metrics,TimeProvider time,WorkspaceHandler workspace,RequestPolicy policy)
{
    DateTime Now=>time.GetUtcNow().UtcDateTime;
    async Task<(DatabaseHealth Db,ServiceHealth[] Services)> Inspect(CancellationToken ct)
    {
        var now=Now;
        var db=await store.Inspect(now,now-policy.Timeout,workspace.Today,ct);
        var services=(await connections.Connections(ct)).Where(x=>x.Enabled).Select(x=>{
            var config=probe.Describe(x.Service,x.Mode,x.Slot);
            bool valid=config.Status=="ready"&&x.ConfigStamp==config.Stamp;
            var due=x.CheckedUtc?.AddMinutes(x.IntervalMinutes);
            if(x.RetryUtc>due)due=x.RetryUtc;
            var state=!valid?"unknown":due==null||due<now.AddMinutes(-2)?"late":x.Result=="ok"?"ok":"failed";
            return new ServiceHealth(x.Service,x.Mode,state,valid?x.LatencyMs:null,valid?x.CheckedUtc:null);
        }).ToArray();
        return (db,services);
    }

    // Alerts always use the same five minute window, independently of dashboard filters.
    public async Task Scan(CancellationToken ct)
    {
        var (db,services)=await Inspect(ct);
        var traffic=metrics.Read(5);
        var codes=metrics.Workers().Where(x=>x.State is "failed" or "late").Select(x=>x.Code).ToHashSet();
        if(traffic.ServerErrors>0)codes.Add("http");
        if(traffic.P95Ms>=1000)codes.Add("latency");
        if(db.Ms>=500||!db.Ready)codes.Add("database");
        if(services.Any(x=>x.State!="ok"))codes.Add("external");
        if(db.Queues.Overdue>0)codes.Add("disputes");
        if(db.Queues.Due>=20||db.Queues.Expired>=100)codes.Add("queue");
        var now=Now;
        var active=await store.Incidents(false,ct);
        foreach(var x in active)
        {
            if(codes.Remove(x.Code))continue;
            x.ResolvedUtc=now;
            x.Revision++;
        }
        await store.SaveIncidents(codes.Select(code=>new MonitoringIncident{OpenedUtc=now,Code=code}),null,ct);
        metrics.LastScan=now;
    }

    public async Task<object> Read(Actor a,int minutes,CancellationToken ct)
    {
        if(!a.Can("monitoring.read"))throw new RequestError("دسترسی ندارید",403);
        if(minutes is not (5 or 15 or 60))throw new RequestError("بازه زمانی معتبر نیست");
        var (db,services)=await Inspect(ct);
        var incidents=await store.Incidents(true,ct);
        return new {now=Now,metrics.Started,metrics.LastScan,memoryMb=Environment.WorkingSet/1048576,
            db,services,workers=metrics.Workers(),minutes,traffic=metrics.Read(minutes),incidents};
    }

    public async Task<object> Acknowledge(Actor a,MonitorAck command,CancellationToken ct)
    {
        if(!a.Can("monitoring.read")||!a.Can("monitoring.manage"))throw new RequestError("دسترسی ندارید",403);
        var note=command.Note?.Trim();
        if(!command.Confirm||note is not {Length:>=5 and <=500})throw new RequestError("تأیید و توضیح ۵ تا ۵۰۰ حرفی لازم است");
        var x=(await store.Incidents(false,ct)).SingleOrDefault(i=>i.Id==command.Id);
        if(x==null||x.Revision!=command.Revision||x.AcknowledgedUtc!=null)throw new RequestError("وضعیت هشدار تغییر کرده است",409);
        var now=Now;
        x.ActorId=a.Id;x.Note=note;x.AcknowledgedUtc=now;x.Revision++;
        await store.SaveIncidents([],new AuditEntry(Guid.NewGuid(),a.Id,"monitoring.ack",x.Id,now,note)
            {Revision=x.Revision,Target=x.Code},ct);
        return new{x.Id,x.Revision};
    }
}
