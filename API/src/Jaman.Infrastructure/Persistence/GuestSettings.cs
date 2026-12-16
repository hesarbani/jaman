using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IGuestSettingsStore
{
    Task<TravelDefaults?> TravelFor(string guest,CancellationToken ct) =>
        Set<GuestProfiles>().Where(p=>p.UserId==guest)
        .Select(p=>new TravelDefaults(p.DefaultGuests??2,p.TripStyle??"nature",p.TripPace??"full",!p.IgnoreFavorites,p.SettingsRevision))
        .SingleOrDefaultAsync(ct);

    public async Task<object> Settings(string guest,Guid current,DateTime now,CancellationToken ct)
    {
        var travel=await TravelFor(guest,ct)??throw new RequestError("پروفایل مسافر یافت نشد.",404);
        var sessions=await Set<Sessions>().Where(s=>s.UserId==guest&&s.RevokedUtc==null&&s.ExpiresUtc>now)
            .OrderByDescending(s=>s.Id==current).ThenByDescending(s=>s.LastSeenUtc)
            .Select(s=>new {s.Id,current=s.Id==current,s.Platform,s.ClientName,s.LastSeenUtc,s.ExpiresUtc})
            .ToArrayAsync(ct);
        var offers=await Set<NotificationPreference>().AnyAsync(x=>x.UserId==guest&&x.Offers,ct);
        return new {travel,sessions,offers};
    }

    public async Task SaveDefaults(string guest,TravelDefaults travel,DateTime now,CancellationToken ct)
    {
        var p=await Set<GuestProfiles>().SingleOrDefaultAsync(x=>x.UserId==guest,ct)
            ??throw new RequestError("پروفایل مسافر یافت نشد.",404);
        const string conflict="تنظیمات در نشست دیگری تغییر کرده است. آخرین نسخه را دریافت کنید.";
        if(p.SettingsRevision!=travel.Revision)throw new RequestError(conflict,409);
        p.SettingsRevision++;
        p.DefaultGuests=travel.Guests;
        p.TripStyle=travel.Style;
        p.TripPace=travel.Pace;
        p.IgnoreFavorites=!travel.Personalize;
        Add(new AuditEntry(Guid.NewGuid(),guest,"guest.settings",Guid.NewGuid(),now,"ویرایش ترجیحات سفر"));
        try {await SaveChangesAsync(ct);}
        catch(DbUpdateConcurrencyException){throw new RequestError(conflict,409);}
    }
}
