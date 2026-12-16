namespace Jaman.Application.Stays;

public record MinuteTraffic(DateTime AtUtc,int Requests,int ClientErrors,int ServerErrors);
public record HttpFailure(DateTime AtUtc,string Method,string Route,int Status,int Ms);
public record Traffic(MinuteTraffic[] Points,int Requests,int ClientErrors,int ServerErrors,int? P95Ms,HttpFailure[] Errors);
public record WorkerStatus(string Code,string State,DateTime? LastUtc,int IntervalSeconds);

public sealed class SystemMetrics(TimeProvider time)
{
    sealed class Bucket
    {
        public DateTime At;
        public int Total, Client, Server;
        public readonly int[] Latencies=new int[1024];
    }
    readonly object gate=new();
    readonly Bucket?[] ring=new Bucket[60];
    readonly Queue<HttpFailure> errors=new();
    readonly Dictionary<string,(DateTime At,bool Ok)> beats=new();
    readonly Dictionary<string,int> periods=new(){{"expiration",60},{"fraud",300},{"broadcast",10},{"integration",60}};
    public DateTime Started {get;}=time.GetUtcNow().UtcDateTime;
    public DateTime? LastScan {get {lock(gate)return scan;} set {lock(gate)scan=value;}}
    DateTime? scan;
    static DateTime Minute(DateTime at)=>at.AddTicks(-(at.Ticks%TimeSpan.TicksPerMinute));

    public void Record(string method,string route,int status,int ms)
    {
        var now=time.GetUtcNow().UtcDateTime;
        lock(gate)
        {
            var minute=Minute(now);
            var b=ring[now.Minute];
            if(b?.At!=minute) b=ring[now.Minute]=new Bucket{At=minute};
            b.Latencies[b.Total++%b.Latencies.Length]=ms;
            if(status<400)return;
            if(status>=500)b.Server++;else b.Client++;
            if(errors.Count>=100)errors.Dequeue();
            errors.Enqueue(new(now,method,route,status,ms));
        }
    }

    public Traffic Read(int minutes)
    {
        var start=Minute(time.GetUtcNow().UtcDateTime).AddMinutes(1-minutes);
        var points=new List<MinuteTraffic>();
        var latencies=new List<int>();
        HttpFailure[] recent;
        lock(gate)
        {
            for(int i=0;i<minutes;i++)
            {
                var at=start.AddMinutes(i);
                var b=ring[at.Minute];
                if(b?.At!=at)b=null;
                points.Add(new(at,b?.Total??0,b?.Client??0,b?.Server??0));
                if(b!=null)latencies.AddRange(b.Latencies.Take(Math.Min(b.Total,b.Latencies.Length)));
            }
            recent=errors.Reverse().Where(x=>x.AtUtc>=start).Take(50).ToArray();
        }
        latencies.Sort();
        return new(points.ToArray(),points.Sum(x=>x.Requests),points.Sum(x=>x.ClientErrors),points.Sum(x=>x.ServerErrors),
            latencies.Count==0?null:latencies[(int)Math.Ceiling(latencies.Count*.95)-1],recent);
    }

    public void Beat(string code,bool ok)
    {
        lock(gate)beats[code]=(time.GetUtcNow().UtcDateTime,ok);
    }
    public WorkerStatus[] Workers()
    {
        var now=time.GetUtcNow().UtcDateTime;
        lock(gate)return periods.Select(p=>{
            var seen=beats.TryGetValue(p.Key,out var last);
            var stale=(now-(seen?last.At:Started)).TotalSeconds>p.Value*2+10;
            return new WorkerStatus(p.Key,stale?"late":!seen?"waiting":last.Ok?"ok":"failed",seen?last.At:null,p.Value);
        }).ToArray();
    }
}
