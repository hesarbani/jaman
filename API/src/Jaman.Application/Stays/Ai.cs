using System.Diagnostics;
using Jaman.Domain;

namespace Jaman.Application.Stays;

public record AiModel(string Id,string Name,long Cost,string Stamp);
public record AiAnswer(string Status,int[] Values);
public record AiInput(string Feature,string Category,int Value,int Min,int Max);
public record AiCommand(string Feature,string Action,int Revision,string? Reason,bool Confirm,
    string? Model=null,bool? Enabled=null,int? DailyLimit=null,long? Budget=null,int? TimeoutMs=null,
    string? Category=null,int Value=0,int Min=0,int Max=0,Guid? Id=null,int? Score=null);
public interface IAiGateway
{
    AiModel[] Models();
    Task<AiAnswer> Evaluate(AiModel model,AiInput input,int timeout);
}
public record AiUsage(string Feature,int Count,long Cost,int Errors,int Waiting,int Reviewed,int Approved,double? Rating,double? Latency);
public interface IAiStore
{
    Task<AiPolicy[]> Policies(CancellationToken ct);
    Task<AiUsage[]> AiTotals(DateTime start,DateTime end,CancellationToken ct);
    Task<object> Runs(string? feature,string filter,int page,DateTime now,CancellationToken ct);
    Task<AiRun?> Run(Guid id,CancellationToken ct);
    Task SaveAi(AiPolicy? policy,AiRun? run,AuditEntry? audit,CancellationToken ct);
}

public class AiHandler(IAiStore store,IAiGateway gateway,TimeProvider time)
{
    static readonly string[] Features=["trip","price","ticket","risk"];
    static readonly AiModel Local=new("local","قواعد محلی",0,"local");
    AiModel[] Models()=>[Local,..gateway.Models()];
    DateTime Now=>time.GetUtcNow().UtcDateTime;
    static (DateTime,DateTime) Day(DateTime now)
    {
        var zone=TimeZoneInfo.FindSystemTimeZoneById("Asia/Tehran");
        var day=TimeZoneInfo.ConvertTimeFromUtc(now,zone).Date;
        return (TimeZoneInfo.ConvertTimeToUtc(day,zone),TimeZoneInfo.ConvertTimeToUtc(day.AddDays(1),zone));
    }
    static void Check(Actor a,string grant)
    {
        if(!a.Can("ai.read")||!a.Can("ai."+grant))throw new RequestError("دسترسی ندارید",403);
    }
    public async Task<object> Read(Actor a,string? feature,string filter,int page,CancellationToken ct)
    {
        Check(a,"read");
        if(feature!=null&&!Features.Contains(feature)||filter is not ("all" or "waiting" or "errors" or "reviewed")||page is <1 or >100000)
            throw new RequestError("فیلتر معتبر نیست");
        var now=Now;
        var (start,end)=Day(now);
        var policies=await store.Policies(ct);
        var models=Models();
        var usage=await store.AiTotals(start,end,ct);
        return new {now,models=models.Select(x=>new{x.Id,x.Name,x.Cost}),rows=Features.Select(feature=>{
            var p=policies.SingleOrDefault(x=>x.Feature==feature)??new AiPolicy{Feature=feature};
            return new {feature,p.Model,p.Enabled,p.DailyLimit,p.Budget,p.TimeoutMs,p.Revision,
                ready=p.Model=="local"||models.Any(m=>m.Id==p.Model&&m.Stamp==p.Stamp),
                usage=usage.SingleOrDefault(x=>x.Feature==feature)??new(feature,0,0,0,0,0,0,null,null)};
        }),history=await store.Runs(feature,filter,page,now,ct)};
    }
    public async Task<object> Change(Actor a,AiCommand c,CancellationToken ct)
    {
        Check(a,c.Action switch{"configure"=>"manage","run"=>"run",_=>"review"});
        if(!Features.Contains(c.Feature)||!c.Confirm||c.Reason?.Trim() is not {Length:>=5 and <=500} reason)
            throw new RequestError("قابلیت، تأیید و دلیل ۵ تا ۵۰۰ حرفی لازم است");
        var now=Now;
        AuditEntry Audit(Guid id,string target)=>new(Guid.NewGuid(),a.Id,"ai."+c.Action,id,now,reason)
            {Target=target,Revision=c.Revision};
        if(c.Action is "approve" or "reject")
        {
            if(c.Id==null||c.Score is not (>=1 and <=5))throw new RequestError("امتیاز ۱ تا ۵ الزامی است");
            var r=await store.Run(c.Id.Value,ct);
            if(r==null||r.Feature!=c.Feature)throw new RequestError("نتیجه پیدا نشد",404);
            if(r.Decision!=null||r.Status is not ("ok" or "local")||r.Revision!=c.Revision)
                throw new RequestError("این نتیجه قابل ارزیابی نیست",409);
            r.Score=c.Score;r.Decision=c.Action;r.Note=reason;r.ReviewerId=a.Id;r.ReviewedUtc=now;
            await store.SaveAi(null,r,Audit(r.Id,c.Feature),ct);
            return new {r.Id,r.Decision};
        }
        var p=(await store.Policies(ct)).SingleOrDefault(x=>x.Feature==c.Feature)??new AiPolicy{Feature=c.Feature};
        if(c.Revision!=p.Revision)throw new RequestError("تنظیمات تغییر کرده است. صفحه را تازه کنید",409);
        var models=Models();
        if(c.Action=="configure")
        {
            var selected=models.SingleOrDefault(x=>x.Id==c.Model);
            if(selected==null||c.Enabled==null||c.DailyLimit is not (>=1 and <=10000)||c.TimeoutMs is not (>=500 and <=10000)
                ||c.Budget is not (>=0 and <=1000000000)||c.Enabled==true&&c.Budget<selected.Cost)
                throw new RequestError("مدل، بودجه، سقف مصرف یا مهلت پاسخ معتبر نیست");
            p.Model=selected.Id;p.Stamp=selected.Stamp;p.Enabled=c.Enabled.Value;p.DailyLimit=c.DailyLimit.Value;
            p.Budget=c.Budget.Value;p.TimeoutMs=c.TimeoutMs.Value;p.Revision++;p.Version=Guid.NewGuid();
            var audit=Audit(p.Version,$"{p.Feature}/{p.Model}/{(p.Enabled?"on":"off")}/{p.DailyLimit}/{p.Budget}/{p.TimeoutMs}");
            audit.Revision=p.Revision;
            await store.SaveAi(p,null,audit,ct);
            return new {p.Revision};
        }
        if(c.Action!="run")throw new RequestError("عملیات نامعتبر است");
        if(!p.Enabled)throw new RequestError("قابلیت غیرفعال است",409);
        var model=models.SingleOrDefault(x=>x.Id==p.Model&&x.Stamp==p.Stamp)
            ??throw new RequestError("تنظیمات مدل روی سرور تغییر کرده است",409);
        var example=AiExamples.Build(c);
        var (start,end)=Day(now);
        var used=(await store.AiTotals(start,end,ct)).SingleOrDefault(x=>x.Feature==p.Feature);
        if((used?.Count??0)>=p.DailyLimit||(used?.Cost??0)+model.Cost>p.Budget)
            throw new RequestError("سقف مصرف یا بودجه امروز تکمیل است",409);
        // Reserve before calling the provider. Version is a DB concurrency token shared by all API instances.
        p.Version=Guid.NewGuid();
        var run=new AiRun{Feature=p.Feature,Model=model.Name,ActorId=a.Id,AtUtc=now,Revision=p.Revision,
            Cost=model.Cost,Scenario=example.Description};
        await store.SaveAi(p,run,Audit(run.Id,p.Feature),ct);
        var timer=Stopwatch.StartNew();
        var answer=model.Id=="local"?new AiAnswer("local",example.Defaults):await gateway.Evaluate(model,example.Input,p.TimeoutMs);
        run.LatencyMs=(int)timer.ElapsedMilliseconds;
        run.Status=answer.Status;
        if(answer.Status=="ok"&&!example.Valid(answer.Values))run.Status="invalid";
        run.Result=example.Format(run.Status=="ok"?answer.Values:example.Defaults);
        await store.SaveAi(null,run,null,CancellationToken.None);
        return run;
    }
}
