using System.Data;
using System.Text.Json;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : ITripStore
{
    public async Task<TripCandidate[]> Candidates(string user,TripPreferences p,Guid? stayId,CancellationToken ct){
        var query=AvailableStays.AsNoTracking().Where(s=>s.Capacity>=p.Guests&&s.Owner!=user&&
            !Nights.Any(n=>n.StayId==s.Id&&n.Night>=p.Arrival&&n.Night<p.Departure)&&
            !Set<NightLimit>().Any(l=>l.StayId==s.Id&&l.Night>=p.Arrival&&l.Night<p.Departure&&
                (l.BlockReason!=null||l.Capacity<p.Guests)));
        if(stayId!=null)query=query.Where(s=>s.Id==stayId);
        if(!string.IsNullOrEmpty(p.City))query=query.Where(s=>s.City==p.City);
        if(!string.IsNullOrEmpty(p.Kind))query=query.Where(s=>s.Kind==p.Kind);
        if(p.Amenities.Length>0)query=query.Where(s=>Set<StayAmenities>().Count(x=>x.StayId==s.Id&&p.Amenities.Contains(x.AmenityId)&&
            Set<Amenities>().Any(a=>a.Id==x.AmenityId&&a.Published))==p.Amenities.Length);
        var stays=await query.ToArrayAsync(ct);
        if(stays.Length==0)return [];
        var ids=stays.Select(s=>s.Id).ToArray();
        await LoadRatings(stays,ct);
        await LoadPlans(query,stays,new Actor(user,"","guest"),ct);
        var favorites=await Set<GuestProfiles>().AnyAsync(g=>g.UserId==user&&g.IgnoreFavorites,ct)
            ? new HashSet<Guid>() : (await Set<Favorites>().Where(f=>f.UserId==user).Select(f=>f.StayId).ToArrayAsync(ct)).ToHashSet();
        var days=(await Set<DailyRates>().AsNoTracking().Where(r=>ids.Contains(r.StayId)&&r.Night>=p.Arrival&&r.Night<p.Departure)
            .ToArrayAsync(ct)).ToLookup(x=>x.StayId);
        var seasons=(await Set<SeasonRates>().AsNoTracking().Where(r=>ids.Contains(r.StayId)&&r.StartsOn<p.Departure&&r.EndsOn>p.Arrival)
            .OrderByDescending(r=>r.Priority).ThenBy(r=>r.Id).ToArrayAsync(ct)).ToLookup(x=>x.StayId);
        return stays.Select(s=>{
            long sum=0;
            for(var day=p.Arrival;day<p.Departure;day=day.AddDays(1))
                sum+=StayCommands.Nightly(s,day,days[s.Id],seasons[s.Id]).Price;
            return new TripCandidate(s,sum,favorites.Contains(s.Id));
        }).ToArray();
    }
    public async Task<object> SavedTrips(string guest,CancellationToken ct){
        var rows=await Set<TripItinerary>().AsNoTracking().Where(t=>t.GuestId==guest)
            .OrderByDescending(t=>t.CreatedUtc).ThenBy(t=>t.Id).ToArrayAsync(ct);
        return rows.Select(t=>new{t.Id,t.CreatedUtc,Plan=JsonSerializer.Deserialize<TripSnapshot>(t.Snapshot)}).ToArray();
    }
    public async Task StoreTrip(TripItinerary trip,CancellationToken ct){
        try{
            await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            var own=Set<TripItinerary>().Where(t=>t.GuestId==trip.GuestId);
            var existing=await own.SingleOrDefaultAsync(t=>t.Id==trip.Id,ct);
            if(existing!=null){
                if(existing.Snapshot!=trip.Snapshot)throw new RequestError("شناسه برنامه تکراری است.",409);
                return;
            }
            if(await own.CountAsync(ct)>=30)throw new RequestError("ظرفیت ۳۰ برنامه تکمیل است. ابتدا یک برنامه را حذف کنید.",409);
            Add(trip);
            Add(new AuditEntry(Guid.NewGuid(),trip.GuestId,"trip.save",trip.Id,trip.CreatedUtc,""){ActorRole="guest"});
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }catch(Exception e)when(WalletRace(e)){throw new RequestError("وضعیت برنامه تغییر کرد. فهرست را تازه کنید.",409);}
    }
    public async Task DeleteTrip(string guest,Guid id,CancellationToken ct){
        var trip=await Set<TripItinerary>().SingleOrDefaultAsync(t=>t.GuestId==guest&&t.Id==id,ct)
            ??throw new RequestError("برنامه سفر پیدا نشد",404);
        Remove(trip);
        Add(new AuditEntry(Guid.NewGuid(),guest,"trip.delete",id,DateTime.UtcNow,""){ActorRole="guest"});
        try{await SaveChangesAsync(ct);}
        catch(DbUpdateConcurrencyException){throw new RequestError("این برنامه قبلاً حذف شده است.",409);}
    }
}
