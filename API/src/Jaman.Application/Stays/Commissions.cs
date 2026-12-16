using System.Globalization;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public sealed record CommissionPolicy(bool Enabled);
public record CommissionTarget(string Key,string Label,string? HostId,Guid? StayId,int Revision);
public record RateChange(Guid Id,string Action,string Reason,string? Scope=null,int Revision=0,string? Contract=null,
    int? RateBps=null,string? MinIrr=null,string? MaxIrr=null,DateOnly? StartsOn=null,DateOnly? EndsOn=null,bool Inherit=false);
public record CommissionQuery(string? Scope,string? Q,string? Status,int Page,DateOnly? From,DateOnly? To);
public record CommissionExport(CommissionQuery? Filter,string Reason);
public record Allocation(Guid Id,Guid BookingId,DateTime CreatedUtc,int RateBps,string Title,string Status,string? Contract,
    string? ScopeKey,int? Revision,string GrossIrr,string FeeIrr,string NetIrr);
public record AllocationReport(int Total,int Page,int Size,object Groups,Allocation[] Items);
public interface ICommissionStore
{
    Task<CommissionTarget[]> CommissionTargets(CancellationToken ct);
    Task<CommissionRule?> FindCommission(Guid id,CancellationToken ct);
    Task<CommissionRule?> ApplicableRate(string? host,Guid? stay,DateOnly day,DateTime asOf,CancellationToken ct);
    Task<object> Rates(CommissionQuery query,DateOnly today,bool reasons,CancellationToken ct);
    Task<AllocationReport> Allocations(CommissionQuery query,bool export,CancellationToken ct);
    Task LogExport(AuditEntry item,CancellationToken ct);
    Task SaveRule(CommissionRule rule,bool create,AuditEntry log,CancellationToken ct);
}

public sealed class CommissionHandler(ICommissionStore store,CommissionPolicy policy,TimeProvider clock,IFinanceWorkbook workbook)
{
    static DateOnly Day(DateTime utc)=>DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(utc,TimeZoneInfo.FindSystemTimeZoneById("Asia/Tehran")));
    static void Check(Actor actor,string permission="commissions.read")
    {
        if(!actor.Can("commissions.read") || !actor.Can(permission))throw new RequestError("مجوز مدیریت این بخش را ندارید",403);
    }
    static long Money(string? text)
    {
        if(!long.TryParse(text,NumberStyles.None,CultureInfo.InvariantCulture,out var amount) || amount<0)
            throw new RequestError("مبلغ ریالی معتبر نیست");
        return amount;
    }
    public async Task<Commissions?> Snapshot(Stay stay,Reservation booking,CancellationToken ct)
    {
        if(!policy.Enabled)return null;
        var rate=await store.ApplicableRate(stay.Owner,stay.Id,Day(booking.CreatedUtc),booking.CreatedUtc,ct);
        return rate==null?null:new Commissions{BookingId=booking.Id,RuleId=rate.Id,BaseIrr=booking.TotalIrr,
            RateBps=rate.RateBps!.Value,AmountIrr=rate.Calculate(booking.TotalIrr),CreatedUtc=booking.CreatedUtc};
    }
    public async Task<object> List(Actor actor,CommissionQuery q,bool report,CancellationToken ct)
    {
        Check(actor);
        Validate(q,report);
        var today=Day(clock.GetUtcNow().UtcDateTime);
        object page=report?await store.Allocations(q,false,ct):await store.Rates(q,today,actor.Can("commissions.manage")||actor.Can("commissions.approve"),ct);
        var targets=await store.CommissionTargets(ct);
        var standard=await store.ApplicableRate(null,null,today,clock.GetUtcNow().UtcDateTime,ct);
        return new {policy.Enabled,today,targets,page,Standard=standard==null?null:new {standard.RateBps,standard.Contract,standard.Revision}};
    }
    static void Validate(CommissionQuery q,bool report)
    {
        if(q.Page is <1 or >1000000 || q.Scope?.Length>130 || q.Q?.Length>120 || q.From>q.To ||
           q.From?.Year is <1900 or >9998 || q.To?.Year is <1900 or >9998 ||
           (report?q.Status is not (null or "confirmed" or "requested" or "cancelled"):
            q.Status is not (null or "active" or "scheduled" or "expired" or "superseded" or "pending" or "cancelled" or "rejected")))
            throw new RequestError("فیلتر معتبر نیست");
    }
    public async Task<string> Export(Actor actor,CommissionExport cmd,CancellationToken ct)
    {
        Check(actor,"commissions.export");
        if(cmd.Filter==null || cmd.Reason?.Trim() is not {Length:>=5 and <=500})throw new RequestError("فیلتر یا دلیل نامعتبر است");
        Validate(cmd.Filter,true);
        var report=await store.Allocations(cmd.Filter,true,ct);
        if(report.Total==0)throw new RequestError("ردیفی برای دریافت وجود ندارد");
        var file=workbook.CommissionSheet(report.Items);
        await store.LogExport(new AuditEntry(Guid.NewGuid(),actor.Id,"commission.export",Guid.Empty,clock.GetUtcNow().UtcDateTime,cmd.Reason.Trim())
            {Target=report.Total+" ردیف"},ct);
        return file;
    }
    public async Task<object> Preview(Actor actor,string scope,string amountIrr,DateOnly? day,CancellationToken ct)
    {
        Check(actor);
        var amount=Money(amountIrr);
        var now=clock.GetUtcNow().UtcDateTime;
        var date=day??Day(now);
        if(amount<=0 || date<Day(now) || date.Year>9998)throw new RequestError("تاریخ یا مبلغ معتبر نیست");
        var target=(await store.CommissionTargets(ct)).SingleOrDefault(t=>t.Key==scope)??throw new RequestError("دامنه معتبر نیست");
        var rule=await store.ApplicableRate(target.HostId,target.StayId,date,now,ct);
        var fee=rule?.Calculate(amount);
        return new {Date=date,rule?.Contract,rule?.ScopeKey,rule?.Revision,rule?.RateBps,
            FeeIrr=fee?.ToString(),NetIrr=(amount-fee)?.ToString(),GrossIrr=amount.ToString(),policy.Enabled};
    }
    public async Task Change(Actor actor,RateChange cmd,CancellationToken ct)
    {
        Check(actor);
        var create=cmd.Action=="propose";
        if(cmd.Action is not ("propose" or "cancel" or "approve" or "reject") || cmd.Id==Guid.Empty ||
            cmd.Reason?.Trim() is not {Length:>=5 and <=500})throw new RequestError("عملیات یا دلیل معتبر نیست");
        Check(actor,create || cmd.Action=="cancel"?"commissions.manage":"commissions.approve");
        var now=clock.GetUtcNow().UtcDateTime;
        var today=Day(now);
        var reason=cmd.Reason.Trim();
        var rule=await store.FindCommission(cmd.Id,ct);
        if(create)
        {
            var target=(await store.CommissionTargets(ct)).SingleOrDefault(x=>x.Key==cmd.Scope)??throw new RequestError("مالک یا اقامتگاه معتبر نیست");
            var min=Money(cmd.MinIrr??"0");
            long? max=cmd.MaxIrr==null?null:Money(cmd.MaxIrr);
            var contract=cmd.Contract?.Trim();
            if(contract is not {Length:>=2 and <=120} || cmd.StartsOn==null || cmd.StartsOn.Value.Year>9998 ||
                cmd.EndsOn<cmd.StartsOn || cmd.EndsOn?.Year>9998 || max<min ||
                (cmd.Inherit ? cmd.RateBps!=null || min!=0 || max!=null || cmd.EndsOn!=null :
                    cmd.RateBps is null or <0 or >10000 || (cmd.RateBps==0 && min>0)))
                throw new RequestError("قرارداد، نرخ، سقف یا بازه زمانی معتبر نیست");
            if(rule!=null)
            {
                if(rule.RequestedBy==actor.Id && rule.ScopeKey==target.Key && rule.Revision==cmd.Revision+1 &&
                    rule.Contract==contract && rule.RateBps==cmd.RateBps && rule.MinIrr==min && rule.MaxIrr==max &&
                    rule.StartsOn==cmd.StartsOn && rule.EndsOn==cmd.EndsOn && rule.Reason==reason)return;
                throw new RequestError("شناسه تکراری است",409);
            }
            if(cmd.StartsOn<today)throw new RequestError("تاریخ شروع نمی‌تواند در گذشته باشد");
            if(target.Revision!=cmd.Revision)throw new RequestError("نسخه تغییر کرده است. صفحه را تازه کنید",409);
            rule=new CommissionRule{Id=cmd.Id,ScopeKey=target.Key,HostId=target.HostId,StayId=target.StayId,
                Contract=contract,Revision=cmd.Revision+1,RateBps=cmd.RateBps,MinIrr=min,MaxIrr=max,
                StartsOn=cmd.StartsOn.Value,EndsOn=cmd.EndsOn,RequestedBy=actor.Id,CreatedUtc=now,Reason=reason};
        }
        else
        {
            if(rule==null)throw new RequestError("نسخه پیدا نشد",404);
            if((cmd.Action=="cancel")!=(actor.Id==rule.RequestedBy))throw new RequestError("ثبت‌کننده فقط اجازه لغو پیشنهاد خود را دارد. تأیید و رد با مدیر دیگری است",403);
            var status=cmd.Action switch {"approve"=>"approved","reject"=>"rejected",_=>"cancelled"};
            if(rule.Status!="pending")
            {
                if(rule.Status==status && rule.DecidedBy==actor.Id && rule.DecisionReason==reason)return;
                throw new RequestError("تصمیم قبلاً ثبت شده است",409);
            }
            if(status=="approved")
            {
                if(!policy.Enabled)throw new RequestError("فعال‌سازی کمیسیون در این محیط مجاز نیست",403);
                if(rule.EndsOn<today)throw new RequestError("بازه قرارداد به پایان رسیده است",409);
                if(!(await store.CommissionTargets(ct)).Any(x=>x.Key==rule.ScopeKey && x.HostId==rule.HostId))
                    throw new RequestError("مالک یا اقامتگاه تغییر کرده است",409);
            }
            rule.Status=status;
            rule.DecidedBy=actor.Id;
            rule.DecidedUtc=now;
            rule.DecisionReason=reason;
        }
        await store.SaveRule(rule,create,new AuditEntry(Guid.NewGuid(),actor.Id,"commission."+cmd.Action,rule.Id,now,"")
            {Target=rule.ScopeKey,Revision=rule.Revision},ct);
    }
}
