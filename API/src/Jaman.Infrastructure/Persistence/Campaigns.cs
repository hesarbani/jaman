using System.Data;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : ICampaignStore
{
    IQueryable<Campaigns> ScopedCampaigns(Actor a)=>Set<Campaigns>().Where(x=>(a.Role=="admin"||x.OwnerId==a.Id)&&!Set<LoyaltyVoucher>().Any(v=>v.Id==x.Id));
    IQueryable<Stay> CampaignListings(Actor a)=>Stays.Where(s=>a.Role=="admin"||s.Owner==a.Id);
    record Usage(Guid DiscountId,int Uses,long Amount);
    IQueryable<Usage> UsageTotals(IQueryable<Campaigns> campaigns)=>
        from r in Set<Redemptions>() join b in Bookings on r.BookingId equals b.Id
        join d in Set<Discounts>() on r.DiscountId equals d.Id
        where b.Status!="cancelled"&&campaigns.Any(x=>x.Id==d.CampaignId)
        group r by r.DiscountId into g select new Usage(g.Key,g.Count(),g.Sum(x=>x.AmountIrr));

    public async Task<BookingQuote?> RecordedCosts(Guid id,string guest,CancellationToken ct)
    {
        var b=await Bookings.AsNoTracking().SingleOrDefaultAsync(x=>x.Id==id&&x.Guest==guest,ct);
        if(b==null)return null;
        var use=await (from r in Set<Redemptions>() join d in Set<Discounts>() on r.DiscountId equals d.Id
            where r.BookingId==id select new {d.Code,r.AmountIrr}).SingleOrDefaultAsync(ct);
        var discount=use?.AmountIrr??0;
        var gross=checked(b.TotalIrr+discount);
        var rows=await Set<BookingCharges>().AsNoTracking().Where(x=>x.BookingId==id).OrderBy(x=>x.Night).ToArrayAsync(ct);
        // Older reservations may have no complete breakdown. Never reconstruct it from today's rates.
        if(rows.Length!=b.Departure.DayNumber-b.Arrival.DayNumber||rows.Sum(x=>x.RateIrr)!=gross||
            rows.Where((row,i)=>row.Night!=b.Arrival.AddDays(i)).Any())rows=[];
        return new(gross,discount,b.TotalIrr,b.PolicyId,rows,use?.Code);
    }

    public Task<string?> PreviousCoupon(Guid bookingId,CancellationToken ct)=>
        (from r in Set<Redemptions>() join d in Set<Discounts>() on r.DiscountId equals d.Id
         where r.BookingId==bookingId select d.Code).SingleOrDefaultAsync(ct);

    public async Task<CouponMatch> MatchCoupon(string code,string guest,Guid stayId,int nights,long gross,DateTime now,CancellationToken ct)
    {
        if(code.StartsWith("JC.",StringComparison.Ordinal))return await ClubCoupon(code,guest,nights,gross,now,ct);
        var match=await (from d in Set<Discounts>() join c in Set<Campaigns>() on d.CampaignId equals c.Id
            where d.Code==code&&d.Enabled&&c.Enabled&&!c.Suspended&&c.BudgetIrr!=null&&c.StartsUtc<=now&&now<c.EndsUtc&&
                Set<CampaignStays>().Any(x=>x.CampaignId==c.Id&&x.StayId==stayId)&&
                (c.OwnerId==null||Stays.Any(s=>s.Id==stayId&&s.Owner==c.OwnerId))
            select new {d,c}).AsNoTracking().SingleOrDefaultAsync(ct)
            ??throw new RequestError("کد برای این اقامتگاه یا زمان معتبر نیست",409);
        var coupon=match.d;
        var amount=CampaignHandler.Calculate(coupon,gross,nights);
        var totals=await UsageTotals(Set<Campaigns>().Where(x=>x.Id==coupon.CampaignId)).ToArrayAsync(ct);
        if(totals.Sum(x=>x.Amount)>match.c.BudgetIrr!.Value-amount||
           totals.Any(x=>x.DiscountId==coupon.Id&&x.Uses>=coupon.MaxUses))
            throw new RequestError("بودجه یا ظرفیت کد تمام شده است",409);
        if(coupon.PerGuest is int limit&&await Set<Redemptions>().CountAsync(r=>r.DiscountId==coupon.Id&&
            Bookings.Any(b=>b.Id==r.BookingId&&b.Guest==guest&&b.Status!="cancelled"),ct)>=limit)
            throw new RequestError("سقف استفاده شما از این کد تکمیل شده است",409);
        return new(coupon.Id,amount,new(coupon.Code,coupon.PercentBps,coupon.FixedIrr,coupon.CapIrr,coupon.MinNights,coupon.MinIrr));
    }

    public async Task<CampaignPage> CampaignList(Actor a,Guid? id,bool enabled,DateTime now,CancellationToken ct)
    {
        var scope=ScopedCampaigns(a);
        if(id!=null)scope=scope.Where(c=>c.Id==id);
        var campaigns=await scope.AsNoTracking().OrderByDescending(x=>x.StartsUtc).ToArrayAsync(ct);
        if(id!=null&&campaigns.Length==0)throw new RequestError("کمپین یافت نشد",404);
        var links=(await Set<CampaignStays>().AsNoTracking().Where(x=>scope.Any(c=>c.Id==x.CampaignId)).ToArrayAsync(ct))
            .ToLookup(x=>x.CampaignId,x=>x.StayId);
        var totals=await UsageTotals(scope).ToDictionaryAsync(x=>x.DiscountId,ct);
        var discounts=(await Set<Discounts>().AsNoTracking().Where(d=>scope.Any(c=>c.Id==d.CampaignId))
            .OrderBy(x=>x.Code).ToArrayAsync(ct)).ToLookup(d=>d.CampaignId);
        var rows=campaigns.Select(c=>{
            var codes=discounts[c.Id].Select(d=>{
                var usage=totals.GetValueOrDefault(d.Id);
                return new CampaignCode(new(d.Code,d.PercentBps,d.FixedIrr,d.CapIrr,d.MinIrr,d.MinNights,d.MaxUses,d.PerGuest,d.Enabled),
                    usage?.Uses??0,usage?.Amount??0);
            }).ToArray();
            var spent=codes.Sum(x=>x.SpentIrr);
            var state=c.Suspended?"suspended":!c.Enabled||c.BudgetIrr==null?"paused":now>=c.EndsUtc?"expired":
                now<c.StartsUtc?"scheduled":spent>=c.BudgetIrr||!codes.Any(x=>x.Terms.Enabled&&x.Uses<x.Terms.MaxUses)?"exhausted":"active";
            return new CampaignRow(c.Id,c.Name,c.OwnerId,c.StartsUtc,c.EndsUtc,c.BudgetIrr,c.Enabled,c.Suspended,c.Revision,
                links[c.Id].ToArray(),codes,spent,state);
        }).ToArray();
        var listings=await CampaignListings(a).OrderBy(s=>s.Title).Select(s=>new CampaignListing(s.Id,s.Title,s.Owner,s.City)).ToArrayAsync(ct);
        CampaignLog[] history=[];
        CampaignUse[] uses=[];
        if(id is Guid key)
        {
            var manage=a.Can("campaigns.manage");
            history=await Set<AuditEntry>().Where(x=>x.ResourceId==key&&x.Action.StartsWith("campaign.")&&x.Revision!=null)
                .OrderByDescending(x=>x.Revision).Take(50)
                .Select(x=>new CampaignLog(x.ActorId==a.Id||manage?x.ActorName??x.ActorId:"مدیریت",x.Action,x.AtUtc,
                    manage||x.ActorId==a.Id?x.Reason:null,x.Revision)).ToArrayAsync(ct);
            uses=await (from r in Set<Redemptions>() join b in Bookings on r.BookingId equals b.Id
                join d in Set<Discounts>() on r.DiscountId equals d.Id where d.CampaignId==key
                orderby r.CreatedUtc descending select new CampaignUse(d.Code,b.Title,r.AmountIrr,b.Status,r.CreatedUtc)).Take(50).ToArrayAsync(ct);
        }
        return new(rows,listings,history,uses,enabled);
    }

    public async Task SaveCampaign(Actor a,CampaignInput input,DateTime now,CancellationToken ct)
    {
        try
        {
            await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            var create=input.Action=="create";
            var c=await ScopedCampaigns(a).SingleOrDefaultAsync(x=>x.Id==input.Id,ct);
            if(create&&c!=null||!create&&c?.Revision!=input.Revision)
                throw new RequestError("کمپین در دسترس نیست یا تغییر کرده است",409);
            if(a.Role=="host"&&(input.Suspended||c?.Suspended==true||!await AcceptingBookings(a.Id,ct)))
                throw new RequestError("ویرایش این کمپین مجاز نیست",403);
            if(c==null)
            {
                c=new Campaigns{Id=input.Id,Name=input.Name,OwnerId=a.Role=="host"?a.Id:null};
                Add(c);
            }
            if(await CampaignListings(a).CountAsync(s=>input.StayIds.Contains(s.Id)&&(c.OwnerId==null||s.Owner==c.OwnerId),ct)!=input.StayIds.Length)
                throw new RequestError("اقامتگاه خارج از محدوده دسترسی است",403);
            var links=await Set<CampaignStays>().Where(x=>x.CampaignId==input.Id).ToArrayAsync(ct);
            var ids=input.StayIds.ToHashSet();
            foreach(var x in links)if(!ids.Remove(x.StayId))Remove(x);
            foreach(var id in ids)Add(new CampaignStays{CampaignId=c.Id,StayId=id});
            var existing=await Set<Discounts>().Where(x=>x.CampaignId==input.Id).ToArrayAsync(ct);
            if(existing.Any(x=>!input.Codes.Any(t=>t.Code==x.Code)))
                throw new RequestError("کد قبلی را غیرفعال کنید. حذف یا تغییر نام ممکن نیست",409);
            var totals=await UsageTotals(Set<Campaigns>().Where(x=>x.Id==input.Id)).ToDictionaryAsync(x=>x.DiscountId,ct);
            if(totals.Values.Sum(x=>x.Amount)>input.BudgetIrr)throw new RequestError("بودجه از مصرف فعلی کمتر است",409);
            foreach(var t in input.Codes)
            {
                var d=existing.FirstOrDefault(x=>x.Code==t.Code);
                if(d==null)
                {
                    d=new Discounts{CampaignId=c.Id,Code=t.Code};
                    Add(d);
                }
                if(totals.GetValueOrDefault(d.Id)?.Uses>t.MaxUses)throw new RequestError("سقف کد از مصرف فعلی کمتر است",409);
                d.PercentBps=t.PercentBps;d.FixedIrr=t.FixedIrr;d.CapIrr=t.CapIrr;d.MinIrr=t.MinIrr;
                d.MinNights=t.MinNights;d.MaxUses=t.MaxUses;d.PerGuest=t.PerGuest;d.Enabled=t.Enabled;
            }
            var action=create?"created":c.Suspended!=input.Suspended?(input.Suspended?"suspended":"released"):
                c.Enabled!=input.Enabled?(input.Enabled?"enabled":"paused"):"edited";
            c.Name=input.Name;c.BudgetIrr=input.BudgetIrr;c.Enabled=input.Enabled;c.Suspended=input.Suspended;
            c.StartsUtc=input.StartsUtc.UtcDateTime;c.EndsUtc=input.EndsUtc.UtcDateTime;c.Revision++;
            Add(new AuditEntry(Guid.NewGuid(),a.Id,"campaign."+action,c.Id,now,input.Reason){Revision=c.Revision,Target=c.Name});
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch(Exception e) when(e is DbUpdateConcurrencyException ||
            e.GetBaseException() is SqlException{Number:2601 or 2627 or 1205}||
            Database.ProviderName=="Microsoft.EntityFrameworkCore.Sqlite"&&
            (e.GetBaseException().Message.Contains("UNIQUE constraint")||e.GetBaseException().Message.Contains("database is locked")))
        {throw new RequestError("کد تکراری است یا کمپین هم‌زمان تغییر کرده است",409);}
    }
}
