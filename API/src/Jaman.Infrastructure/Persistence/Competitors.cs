using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IMarketStore
{
    sealed record MarketRow(Guid Id,string Title,string City,string Kind,int Capacity,long AverageIrr,long TotalIrr,
        double? Rating,int Reviews,string[] Amenities);

    public async Task<object> Compare(string owner,MarketQuery q,DateOnly today,DateTime now,string? save,CancellationToken ct)
    {
        var mine=await Stays.AsNoTracking().SingleOrDefaultAsync(s=>s.Id==q.StayId && s.Owner==owner,ct)
            ?? throw new RequestError("اقامتگاه یافت نشد.",404);
        if(q.Guests>mine.Capacity || q.Area=="district" && !mine.DistrictId.HasValue)
            throw new RequestError("ظرفیت یا منطقه انتخابی با اقامتگاه شما سازگار نیست.");
        var end=q.Start.AddDays(q.Nights);
        var candidates=AvailableStays.AsNoTracking().Where(s=>s.Owner!=owner && s.Capacity>=q.Guests);
        if(q.Area!="country")
            candidates=mine.CityId.HasValue?candidates.Where(s=>s.CityId==mine.CityId):
                candidates.Where(s=>s.City==mine.City);
        if(q.Area=="district")candidates=candidates.Where(s=>s.DistrictId==mine.DistrictId);
        if(q.SameKind)candidates=candidates.Where(s=>s.Kind==mine.Kind);
        if(q.SimilarCapacity)candidates=candidates.Where(s=>Math.Abs(s.Capacity-mine.Capacity)<=2);
        var occupied=Nights.Where(n=>n.Night>=q.Start && n.Night<end);
        var limited=Set<NightLimit>().Where(l=>l.Night>=q.Start && l.Night<end &&
            (l.BlockReason!=null || l.Capacity<q.Guests));
        var offers=await candidates.Where(s=>!occupied.Any(n=>n.StayId==s.Id) && !limited.Any(l=>l.StayId==s.Id))
            .OrderByDescending(s=>s.City==mine.City).ThenByDescending(s=>s.Kind==mine.Kind)
            .ThenBy(s=>Math.Abs(s.Capacity-mine.Capacity)).ThenBy(s=>s.Id)
            .Take(101).ToArrayAsync(ct);
        var ownOpen=await AvailableStays.AnyAsync(s=>s.Id==mine.Id,ct) &&
            !await occupied.AnyAsync(n=>n.StayId==mine.Id,ct) && !await limited.AnyAsync(l=>l.StayId==mine.Id,ct);
        var listings=offers.Take(100).Prepend(mine).ToArray();
        var ids=listings.Select(s=>s.Id).ToArray();
        await LoadRatings(listings,ct);
        var amenities=await (from link in Set<StayAmenities>() join item in Set<Amenities>() on link.AmenityId equals item.Id
            where item.Published && ids.Contains(link.StayId) orderby item.Name
            select new {link.StayId,item.Name}).ToArrayAsync(ct);
        var names=amenities.ToLookup(x=>x.StayId,x=>x.Name);
        var days=Enumerable.Range(0,q.Nights).Select(i=>q.Start.AddDays(i)).ToArray();
        var rates=await OfferRates(listings,q.Start,end,ct);
        MarketRow Row(Stay s)
        {
            var total=rates[s.Id].Sum();
            return new(s.Id,s.Title,s.City,s.Kind,s.Capacity,(long)Math.Round((decimal)total/q.Nights,MidpointRounding.AwayFromZero),
                total,s.Rating,s.ReviewCount,names[s.Id].ToArray());
        }
        var own=Row(mine);
        var peers=listings.Skip(1).Select(Row).OrderBy(r=>r.TotalIrr).ThenBy(r=>r.Id).ToArray();
        long? median=peers.Length==0?null:MarketHandler.Median(peers.Select(x=>x.AverageIrr));
        var series=days.Select((night,i)=>new {night,ownIrr=rates[mine.Id][i],medianIrr=peers.Length==0?(long?)null:
            MarketHandler.Median(peers.Select(x=>rates[x.Id][i]))}).ToArray();
        var fingerprint=Digest(new{today,q,own,peers,series,ownOpen});
        var reports=Set<MarketReport>().Where(r=>r.OwnerId==owner && r.StayId==q.StayId);
        var saved=await reports.AnyAsync(r=>r.Fingerprint==fingerprint,ct);
        if(save!=null)
        {
            if(save!=fingerprint || !median.HasValue)throw new RequestError("داده‌های مقایسه تغییر کرده است. گزارش را تازه کنید.",409);
            if(!saved)
            {
                Add(new MarketReport{OwnerId=owner,StayId=q.StayId,CreatedUtc=now,Start=q.Start,Nights=q.Nights,Guests=q.Guests,
                    Area=q.Area,SameKind=q.SameKind,SimilarCapacity=q.SimilarCapacity,SampleSize=peers.Length,
                    OwnIrr=own.AverageIrr,MedianIrr=median.Value,Fingerprint=fingerprint});
                await SaveChangesAsync(ct);
                saved=true;
            }
        }
        var history=await reports.OrderByDescending(r=>r.CreatedUtc).ThenBy(r=>r.Id).Take(20)
            .Select(r=>new{r.CreatedUtc,r.Start,r.Nights,r.Guests,r.Area,r.SameKind,r.SimilarCapacity,r.SampleSize,r.OwnIrr,r.MedianIrr})
            .ToArrayAsync(ct);
        return new{query=q,own,peers,ownOpen,limited=offers.Length>100,medianIrr=median,series,history,fingerprint,saved,asOfUtc=now};
    }
    public async Task<Dictionary<DateOnly, NightMarket>> NightMarkets(Stay mine, DateOnly start, DateOnly end, CancellationToken ct)
    {
        var pool = AvailableStays.AsNoTracking().Where(s => s.Owner != mine.Owner && s.Kind == mine.Kind
            && Math.Abs(s.Capacity - mine.Capacity) <= 2);
        pool = mine.CityId.HasValue ? pool.Where(s => s.CityId == mine.CityId) : pool.Where(s => s.City == mine.City);
        var listings = await pool.OrderBy(s => Math.Abs(s.Capacity - mine.Capacity)).ThenBy(s => s.Id)
            .Take(100).ToArrayAsync(ct);
        var ids = listings.Select(x => x.Id).ToArray();
        var busy = Nights.Where(n => ids.Contains(n.StayId) && n.Night >= start && n.Night < end)
            .Select(n => new { n.StayId, n.Night });
        var closed = Set<NightLimit>().Where(n => ids.Contains(n.StayId) && n.Night >= start && n.Night < end
            && (n.BlockReason != null || n.Capacity < 1)).Select(n => new { n.StayId, n.Night });
        var unavailable = (await busy.Concat(closed).ToArrayAsync(ct)).Select(n => (n.StayId, n.Night)).ToHashSet();
        var rates = await OfferRates(listings, start, end, ct);
        var result = new Dictionary<DateOnly, NightMarket>();
        for (var night = start; night < end; night = night.AddDays(1))
        {
            var samples = listings.Where(s => !unavailable.Contains((s.Id, night)))
                .Select(s => rates[s.Id][night.DayNumber - start.DayNumber]).ToArray();
            result[night] = new(samples.Length, samples.Length >= 3 ? MarketHandler.Median(samples) : null);
        }
        return result;
    }

    async Task<Dictionary<Guid, long[]>> OfferRates(Stay[] listings, DateOnly start, DateOnly end, CancellationToken ct)
    {
        var ids = listings.Select(x => x.Id).ToArray();
        var daily=await Set<DailyRates>().AsNoTracking().Where(r=>ids.Contains(r.StayId)&&r.Night>=start&&r.Night<end)
            .ToDictionaryAsync(r=>(r.StayId,r.Night),r=>r.RateIrr,ct);
        var seasons=(await Set<SeasonRates>().AsNoTracking().Where(r=>ids.Contains(r.StayId)&&r.StartsOn<end&&r.EndsOn>start)
            .OrderByDescending(r=>r.Priority).ThenBy(r=>r.Id).ToArrayAsync(ct)).ToLookup(r=>r.StayId);
        long Price(Stay s,DateOnly night) => daily.TryGetValue((s.Id,night),out var rate)?rate:
            seasons[s.Id].FirstOrDefault(r=>r.StartsOn<=night && night<r.EndsOn)?.RateIrr??s.RateIrr;
        var days=Enumerable.Range(0,end.DayNumber - start.DayNumber).Select(i=>start.AddDays(i)).ToArray();
        return listings.ToDictionary(s=>s.Id,s=>days.Select(day=>Price(s,day)).ToArray());
    }
}
