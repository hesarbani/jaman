using System.Globalization;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IGuestProfileStore
{
    public async Task<object> GuestProfile(string guest, CancellationToken ct)
    {
        var user=await Set<Users>().AsNoTracking().SingleAsync(u=>u.Id==guest,ct);
        var p=await Set<GuestProfiles>().AsNoTracking().SingleOrDefaultAsync(x=>x.UserId==guest,ct)
            ?? throw new RequestError("پروفایل مسافر پیدا نشد.",404);
        var cities=await (from c in Set<Cities>() join province in Set<Provinces>() on c.ProvinceId equals province.Id
            where c.Id==p.HomeCityId || c.Published && province.Published
            orderby province.Name,c.Name
            select new {c.Id,c.Name,c.ProvinceId,province=province.Name,active=c.Published && province.Published}).ToArrayAsync(ct);
        var changes=await Set<AuditEntry>().AsNoTracking().Where(x=>x.ActorId==guest && x.Action=="guest.profile")
            .OrderByDescending(x=>x.Revision).Take(10).Select(x=>new{x.AtUtc,x.Revision,fields=x.Reason}).ToArrayAsync(ct);
        var phoneVerified=user.PhoneNormalized!=null && await Set<Identities>()
            .AnyAsync(x=>x.UserId==guest && x.Issuer==SmsIssuer && x.VerifiedUtc!=null,ct);
        var verification=await Set<VerificationRequests>().Where(r=>r.UserId==guest)
            .OrderByDescending(r=>r.SubmittedUtc).Select(r=>r.Status).FirstOrDefaultAsync(ct);
        var cal=new PersianCalendar();
        string? birth=null;
        if(p.BirthDate is DateOnly d)
        {
            var day=d.ToDateTime(TimeOnly.MinValue);
            birth=FormattableString.Invariant($"{cal.GetYear(day):0000}/{cal.GetMonth(day):00}/{cal.GetDayOfMonth(day):00}");
        }
        return new {user.DisplayName,user.Email,user.CreatedUtc,phone=MaskPhone(user.PhoneNormalized),phoneVerified,
            p.FirstName,p.LastName,p.Gender,birth,p.Preferences,p.Avatar,cityId=p.HomeCityId,cities,
            revision=p.ProfileRevision,updatedUtc=p.ProfileUpdatedUtc,changes,verification};
    }
    public async Task<int> SaveGuestProfile(string guest, GuestProfileCommand c, DateOnly? birth, DateTime now, CancellationToken ct)
    {
        var p=await Set<GuestProfiles>().SingleOrDefaultAsync(x=>x.UserId==guest,ct)
            ?? throw new RequestError("پروفایل مسافر پیدا نشد.",404);
        if (p.ProfileRevision!=c.Revision) throw new RequestError("پروفایل تغییر کرده است. آخرین نسخه را دریافت کنید.",409);
        var u=await Set<Users>().SingleAsync(x=>x.Id==guest,ct);
        if((p.FirstName!=c.FirstName || p.LastName!=c.LastName || p.BirthDate!=birth) &&
            (p.VerifiedUtc!=null || await Set<VerificationRequests>().AnyAsync(r=>r.UserId==guest &&
                (r.Status=="pending" || r.Status=="approved"),ct)))
            throw new RequestError("تغییر مشخصات هویتی در زمان بررسی یا پس از تأیید ممکن نیست. با پشتیبانی تماس بگیرید.",409);
        var fields=new List<string>();
        if (p.HomeCityId!=c.CityId)
        {
            if(c.CityId!=null && !await ProfileCities.AnyAsync(x=>x.Id==c.CityId,ct))
                throw new RequestError("شهر انتخابی در دسترس نیست.");
            p.HomeCityId=c.CityId; fields.Add("شهر محل سکونت");
        }
        if (u.DisplayName!=c.DisplayName) {u.DisplayName=c.DisplayName!;fields.Add("نام نمایشی");}
        if (p.FirstName!=c.FirstName) {p.FirstName=c.FirstName;fields.Add("نام");}
        if (p.LastName!=c.LastName) {p.LastName=c.LastName;fields.Add("نام خانوادگی");}
        if (p.BirthDate!=birth) {p.BirthDate=birth;fields.Add("تاریخ تولد");}
        if (p.Gender!=c.Gender) {p.Gender=c.Gender;fields.Add("جنسیت");}
        if (u.Email!=c.Email) {u.Email=c.Email;fields.Add("ایمیل");}
        if (p.Preferences!=c.Preferences) {p.Preferences=c.Preferences;fields.Add("ترجیحات سفر");}
        if (c.PhotoAction=="replace" && (p.Avatar==null || !p.Avatar.SequenceEqual(c.Avatar!)))
        {p.Avatar=c.Avatar;fields.Add("تصویر");}
        if (c.PhotoAction=="remove" && p.Avatar!=null) {p.Avatar=null;fields.Add("حذف تصویر");}
        if (fields.Count==0) return p.ProfileRevision;
        p.ProfileRevision++;
        p.ProfileUpdatedUtc=now;
        Add(new AuditEntry(Guid.NewGuid(),guest,"guest.profile",Guid.NewGuid(),now,string.Join("، ",fields))
            {Revision=p.ProfileRevision,Target=guest});
        try {await SaveChangesAsync(ct);}
        catch(DbUpdateConcurrencyException) {throw new RequestError("پروفایل هم‌زمان تغییر کرد. صفحه را تازه کنید.",409);}
        return p.ProfileRevision;
    }
}
