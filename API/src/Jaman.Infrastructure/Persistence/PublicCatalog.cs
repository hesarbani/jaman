using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext
{
    public async Task<object> PublicCatalog(DateOnly today, CancellationToken ct)
    {
        var scope = AvailableStays.AsNoTracking();
        var listings = await scope.OrderBy(s => s.Title).ThenBy(s => s.Id).ToArrayAsync(ct);
        await LoadRatings(listings, ct);
        await LoadPlans(scope, listings, new Actor("", "", "guest"), ct);
        var locations = (await Choices(true, ct)).ToDictionary(x => x.Id);
        foreach (var stay in listings)
            if (stay.CityId is Guid id && locations.TryGetValue(id, out var city))
            {
                stay.Province = city.Province;
                stay.District = city.Districts.FirstOrDefault(d => d.Id == stay.DistrictId)?.Name;
            }
        var amenities = await LoadAmenities(scope, listings, ct);
        var dailyRates = await Set<DailyRates>()
            .Where(r => r.Night >= today && scope.Any(s => s.Id == r.StayId))
            .Select(r => new { r.StayId, r.Night, r.RateIrr }).ToArrayAsync(ct);
        var seasonRates = await Set<SeasonRates>()
            .Where(r => r.EndsOn > today && scope.Any(s => s.Id == r.StayId))
            .OrderByDescending(r => r.Priority).ThenBy(r => r.Id)
            .Select(r => new { r.StayId, r.StartsOn, r.EndsOn, r.RateIrr, r.Priority }).ToArrayAsync(ct);
        return new {
            today, amenities, dailyRates, seasonRates,
            stays = listings.Select(s => new {
                s.Id, s.Title, s.City, s.Province, s.District, s.CityId, s.DistrictId, s.Picture,
                s.Description, s.Kind, s.RateIrr, s.Capacity, s.Status, s.Rating, s.ReviewCount,
                s.AmenityIds, s.HouseRules, s.Details, s.Version
            })
        };
    }

    public async Task<DateOnly[]> PublicCalendar(Guid stayId, DateOnly start, int guests, CancellationToken ct)
    {
        if (guests is < 1 or > 100 || start > DateOnly.MaxValue.AddDays(-62))
            throw new RequestError("تعداد مهمان یا تاریخ معتبر نیست");
        var capacity = await AvailableStays.Where(s => s.Id == stayId).Select(s => (int?)s.Capacity).SingleOrDefaultAsync(ct)
            ?? throw new RequestError("اقامتگاه پیدا نشد", 404);
        if (guests > capacity) return Enumerable.Range(0, 62).Select(start.AddDays).ToArray();
        var end = start.AddDays(62);
        var blocked = Set<NightLimit>().Where(n => n.StayId == stayId && n.Night >= start && n.Night < end &&
            (n.BlockReason != null || n.Capacity < guests)).Select(n => n.Night);
        return await Nights.Where(n => n.StayId == stayId && n.Night >= start && n.Night < end)
            .Select(n => n.Night).Union(blocked).OrderBy(n => n).ToArrayAsync(ct);
    }

    public Task<Guid[]> PublicUnavailable(DateOnly arrival, DateOnly departure, int guests, CancellationToken ct)
    {
        if (guests is < 1 or > 100 || departure <= arrival || departure.DayNumber - arrival.DayNumber > 90)
            throw new RequestError("بازه یا تعداد مهمان معتبر نیست");
        return AvailableStays.Where(s => s.Capacity < guests ||
            Nights.Any(n => n.StayId == s.Id && n.Night >= arrival && n.Night < departure) ||
            Set<NightLimit>().Any(n => n.StayId == s.Id && n.Night >= arrival && n.Night < departure &&
                (n.BlockReason != null || n.Capacity < guests))).Select(s => s.Id).ToArrayAsync(ct);
    }
}
