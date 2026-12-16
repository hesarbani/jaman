using Jaman.Application.Stays;
using Jaman.Infrastructure.Persistence;

internal static class IntegrationMonitorChecks
{
    sealed class Clock:TimeProvider
    {
        public DateTimeOffset Current=DateTimeOffset.UtcNow;
        public override DateTimeOffset GetUtcNow()=>Current;
    }
    sealed class FakeProbe:IIntegrationProbe
    {
        public int Count;
        public string Stamp="original";
        public IntegrationConfig Describe(string service,string mode,string slot)=>new("ready",Stamp,false);
        public Task<ProbeResult> Probe(string service,string mode,string slot,int timeout,string expectedStamp,CancellationToken ct)
        {
            Count++;
            return Task.FromResult(new ProbeResult("ok",17));
        }
    }
    internal static async Task Run(JamanDbContext db)
    {
        var clock=new Clock();
        var probe=new FakeProbe();
        var app=new IntegrationHandler(db,probe,clock);
        var actor=new Actor("manager","Manager","admin"){Permissions=["integrations.read","integrations.manage"]};
        await app.Change(actor,new("map","sandbox",0,"enable","monitor test",true),default);
        await app.Monitor(default);
        if(probe.Count!=1)throw new Exception("Premature probe");
        clock.Current=clock.Current.AddMinutes(16);
        await app.Monitor(default);
        var page=await app.Read(actor,"sandbox","map",default);
        if(probe.Count!=2||page.History[0].Action!="monitor"||page.Rows[0].LatencyMs!=17)
            throw new Exception("Missing periodic check");
        probe.Stamp="changed";
        clock.Current=clock.Current.AddMinutes(16);
        await app.Monitor(default);
        if(probe.Count!=2||(await app.Read(actor,"sandbox","map",default)).Rows[0].Enabled)
            throw new Exception("Unexpected automatic approval of changed config");
        Console.WriteLine("PASS monitoring intervals, history and changed configuration");
    }
}
