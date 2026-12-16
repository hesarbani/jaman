using Jaman.Application.Stays;
using Jaman.Infrastructure.Persistence;
using Jaman.Domain;
using Microsoft.EntityFrameworkCore;

internal static class MonitoringChecks
{
    sealed class Clock:TimeProvider
    {
        public DateTimeOffset Current=DateTimeOffset.UtcNow;
        public override DateTimeOffset GetUtcNow()=>Current;
    }
    sealed class TestProbe:IIntegrationProbe
    {
        public IntegrationConfig Describe(string service,string mode,string slot)=>new("ready","test",false);
        public Task<ProbeResult> Probe(string service,string mode,string slot,int timeout,string expectedStamp,CancellationToken ct)
            =>throw new Exception("No outbound calls expected");
    }
    internal static async Task Run(JamanDbContext db)
    {
        var clock=new Clock();
        var metrics=new SystemMetrics(clock);
        var app=new MonitoringHandler(db,db,new TestProbe(),metrics,clock,new WorkspaceHandler(db,clock),new(TimeSpan.FromHours(2)));
        var actor=new Actor("manager","Manager","admin"){Permissions=["monitoring.read","monitoring.manage"]};
        for(int i=1;i<=100;i++)metrics.Record("GET","/test",i==100?500:200,i);
        if(metrics.Read(5).P95Ms!=95)throw new Exception("P95");
        await app.Scan(default);
        await app.Scan(default);
        var incident=await db.Set<MonitoringIncident>().SingleAsync(x=>x.Code=="http");
        var ack=new MonitorAck(incident.Id,1,"reviewed",true);
        await app.Acknowledge(actor,ack,default);
        try{await app.Acknowledge(actor,ack,default);throw new Exception("Duplicate ack");}
        catch(RequestError){}
        clock.Current=clock.Current.AddMinutes(6);
        await app.Scan(default);
        if(incident.ResolvedUtc==null||metrics.Read(5).Requests!=0||metrics.Read(15).Requests!=100||
            !await db.Set<AuditEntry>().AnyAsync(x=>x.Action=="monitoring.ack"&&x.ResourceId==incident.Id))throw new Exception("Monitoring lifecycle");
        Console.WriteLine("PASS monitoring lifecycle and audit");
    }
}
