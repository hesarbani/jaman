using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : ICommissionStore
{
    const int CommissionSize=15;
    IQueryable<CommissionRule> Rules=>Set<CommissionRule>().AsNoTracking();

    public async Task<CommissionTarget[]> CommissionTargets(CancellationToken ct)
    {
        var revisions=await Rules.GroupBy(x=>x.ScopeKey).Select(g=>new{Key=g.Key,Version=g.Max(x=>x.Revision)})
            .ToDictionaryAsync(x=>x.Key,x=>x.Version,ct);
        var hosts=await (from u in Set<Users>() join role in Set<UserRoles>() on u.Id equals role.UserId
            where role.RoleId=="host" orderby u.DisplayName select new{u.Id,u.DisplayName}).ToArrayAsync(ct);
        var stays=await Stays.OrderBy(s=>s.Title).Select(s=>new{s.Id,s.Title,s.Owner}).ToArrayAsync(ct);
        var targets=new List<CommissionTarget>{new("global","نرخ عمومی جامان",null,null,revisions.GetValueOrDefault("global"))};
        foreach(var h in hosts)
        {
            var key="host:"+h.Id;
            targets.Add(new(key,h.DisplayName+" · "+h.Id,h.Id,null,revisions.GetValueOrDefault(key)));
        }
        foreach(var s in stays)
        {
            var key="stay:"+s.Id.ToString("N");
            targets.Add(new(key,s.Title+" · "+s.Owner+" · "+s.Id.ToString("N")[..8],s.Owner,s.Id,revisions.GetValueOrDefault(key)));
        }
        return targets.ToArray();
    }
    public Task<CommissionRule?> FindCommission(Guid id,CancellationToken ct)=>Set<CommissionRule>().SingleOrDefaultAsync(r=>r.Id==id,ct);
    public async Task<CommissionRule?> ApplicableRate(string? host,Guid? stay,DateOnly day,DateTime asOf,CancellationToken ct)
    {
        string[] scopes=["global","host:"+host,"stay:"+stay?.ToString("N")];
        var eligible=Rules.Where(x=>scopes.Contains(x.ScopeKey) && x.Status=="approved" &&
            x.StartsOn<=day && x.DecidedUtc<=asOf && (x.HostId==null || x.HostId==host));
        // Resolve the latest started version first. Expired and inherited scopes fall back one level.
        return await eligible.Where(x=>x.RateBps!=null && (x.EndsOn==null || x.EndsOn>=day) &&
            !eligible.Any(y=>y.ScopeKey==x.ScopeKey && y.Revision>x.Revision))
            .OrderByDescending(x=>x.StayId!=null).ThenByDescending(x=>x.HostId!=null).FirstOrDefaultAsync(ct);
    }
    public async Task<object> Rates(CommissionQuery query,DateOnly today,bool reasons,CancellationToken ct)
    {
        var rows=Rules;
        if(query.Scope!=null)rows=rows.Where(x=>x.ScopeKey==query.Scope);
        if(query.Q is {Length:>0} term)
        {
            Guid.TryParse(term,out var id);
            rows=rows.Where(x=>x.Id==id || x.Contract.Contains(term) || x.ScopeKey.Contains(term) || x.HostId==term);
        }
        if(query.From is {} start)rows=rows.Where(x=>x.StartsOn>=start);
        if(query.To is {} end)rows=rows.Where(x=>x.StartsOn<=end);
        var statuses=rows.Select(x=>new {Rule=x,State=x.Status!="approved"?x.Status:
            Rules.Any(y=>y.Status=="approved" && y.ScopeKey==x.ScopeKey && y.Revision>x.Revision &&
                (y.StartsOn<=today || y.StartsOn<=x.StartsOn))?"superseded":
            x.StartsOn>today?"scheduled":x.EndsOn<today?"expired":"active"});
        var groups=await statuses.GroupBy(x=>x.State).Select(g=>new{State=g.Key,Count=g.Count()}).ToArrayAsync(ct);
        if(query.Status!=null)statuses=statuses.Where(x=>x.State==query.Status);
        var page=await statuses.OrderByDescending(x=>x.Rule.CreatedUtc).ThenByDescending(x=>x.Rule.Id)
            .Skip((query.Page-1)*CommissionSize).Take(CommissionSize).ToArrayAsync(ct);
        return new{Total=groups.Where(g=>query.Status==null || g.State==query.Status).Sum(g=>g.Count),query.Page,
            Size=CommissionSize,Groups=groups,Items=page.Select(x=>new{x.State,x.Rule.Id,x.Rule.ScopeKey,x.Rule.Contract,x.Rule.Revision,
                x.Rule.RateBps,MinIrr=x.Rule.MinIrr.ToString(),MaxIrr=x.Rule.MaxIrr?.ToString(),x.Rule.StartsOn,x.Rule.EndsOn,
                x.Rule.RequestedBy,x.Rule.CreatedUtc,x.Rule.DecidedBy,x.Rule.DecidedUtc,Reason=reasons?x.Rule.Reason:null,
                DecisionReason=reasons?x.Rule.DecisionReason:null})};
    }

    public async Task<AllocationReport> Allocations(CommissionQuery query,bool export,CancellationToken ct)
    {
        var rows=from c in Set<Commissions>().AsNoTracking()
            join b in Bookings on c.BookingId equals b.Id
            join rule in Rules on c.RuleId equals rule.Id into contracts
            from r in contracts.DefaultIfEmpty()
            select new {c.Id,c.BookingId,c.CreatedUtc,c.RateBps,c.AmountIrr,Gross=c.BaseIrr??b.TotalIrr,b.Title,b.Status,
                Contract=r==null?null:r.Contract,ScopeKey=r==null?null:r.ScopeKey,Revision=r==null?(int?)null:r.Revision};
        if(query.Scope!=null)rows=rows.Where(x=>x.ScopeKey==query.Scope);
        if(query.Status!=null)rows=rows.Where(x=>x.Status==query.Status);
        if(query.From is {} from){var start=ActivityHandler.Midnight(from);rows=rows.Where(x=>x.CreatedUtc>=start);}
        if(query.To is {} to){var end=ActivityHandler.Midnight(to.AddDays(1));rows=rows.Where(x=>x.CreatedUtc<end);}
        if(query.Q is {Length:>0} term)
        {
            Guid.TryParse(term,out var id);
            rows=rows.Where(x=>x.Id==id || x.BookingId==id || x.Title.Contains(term) || (x.Contract!=null && x.Contract.Contains(term)));
        }
        var groups=await rows.GroupBy(x=>x.Status).Select(g=>new{State=g.Key,Count=g.Count(),Fee=g.Sum(x=>x.AmountIrr),Gross=g.Sum(x=>x.Gross)}).ToArrayAsync(ct);
        var total=groups.Sum(x=>x.Count);
        if(export && total>5000)throw new RequestError("حداکثر ۵۰۰۰ ردیف انتخاب کنید");
        var items=await rows.OrderByDescending(x=>x.CreatedUtc).ThenByDescending(x=>x.Id).Skip(export?0:(query.Page-1)*CommissionSize).Take(export?5001:CommissionSize).ToArrayAsync(ct);
        if(export && total!=items.Length)throw new RequestError("گزارش تغییر کرد، دوباره تلاش کنید",409);
        return new(total,query.Page,CommissionSize,groups.Select(x=>new{x.State,x.Count,FeeIrr=x.Fee.ToString(),GrossIrr=x.Gross.ToString()}),
            items.Select(x=>new Allocation(x.Id,x.BookingId,x.CreatedUtc,x.RateBps,x.Title,x.Status,x.Contract,x.ScopeKey,x.Revision,
                x.Gross.ToString(),x.AmountIrr.ToString(),(x.Gross-x.AmountIrr).ToString())).ToArray());
    }
    public async Task SaveRule(CommissionRule rule,bool create,AuditEntry log,CancellationToken ct)
    {
        if(create)Add(rule);
        Add(log);
        try {await SaveChangesAsync(ct);}
        catch(DbUpdateConcurrencyException){throw new RequestError("تصمیم دیگری ثبت شده است",409);}
        catch(DbUpdateException e) when(e.GetBaseException() is SqlException {Number:2601 or 2627} ||
            e.GetBaseException().Message.Contains("UNIQUE constraint failed"))
        {throw new RequestError("این دامنه یک پیشنهاد باز دارد یا نسخه تغییر کرده است",409);}
    }
}
