using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext:IOwnerProfileStore
{
    private IQueryable<Cities> ProfileCities=>Set<Cities>().Where(c=>c.Published&&
        Set<Provinces>().Any(p=>p.Id==c.ProvinceId&&p.Published));
    public async Task<object> ProfileForOwner(string owner,int year,DateTime now,CancellationToken ct)
    {
        var card=await Host(owner,ct)??throw new RequestError("پروفایل مالک پیدا نشد",404);
        var user=await Set<Users>().AsNoTracking().SingleAsync(x=>x.Id==owner,ct);
        var p=await Set<HostProfiles>().AsNoTracking().SingleAsync(x=>x.UserId==owner,ct);
        var city=await (from c in Set<Cities>() join province in Set<Provinces>() on c.ProvinceId equals province.Id
            where c.Id==p.HomeCityId select new{c.Id,c.Name,province=province.Name,active=c.Published&&province.Published})
            .SingleOrDefaultAsync(ct);
        var banks=await Set<BankAccounts>().Where(x=>x.UserId==owner&&x.ArchivedUtc==null)
            .OrderByDescending(x=>x.VerifiedUtc).Select(x=>new{x.LastFour,x.VerifiedUtc}).ToArrayAsync(ct);
        var changes=await Set<AuditEntry>().AsNoTracking().Where(x=>x.ActorId==owner&&x.Action=="host.profile")
            .OrderByDescending(x=>x.Revision).Take(10).Select(x=>new{x.AtUtc,x.Revision,fields=x.Reason}).ToArrayAsync(ct);
        var sessions=await Set<Sessions>().CountAsync(x=>x.UserId==owner&&x.RevokedUtc==null&&x.ExpiresUtc>now,ct);
        return new{year,card.Name,card.JoinedUtc,card.Verification,card.Suspended,card.Rating,card.ReviewCount,
            p.BusinessName,p.Bio,p.Avatar,p.VerifiedUtc,p.HostingSince,city,revision=p.ProfileRevision,updatedUtc=p.ProfileUpdatedUtc,
            languages=p.Languages?.Split(',',StringSplitOptions.RemoveEmptyEntries)??[],
            user.Email,phone=MaskPhone(user.PhoneNormalized),sessions,changes,
            banks=banks.Select(b=>new{suffix=b.LastFour.Length==4&&b.LastFour.All(char.IsAsciiDigit)?b.LastFour:null,
                verified=b.VerifiedUtc<=now})};
    }

    public async Task<int> UpdateOwnerProfile(string owner,OwnerProfileCommand c,DateTime now,CancellationToken ct)
    {
        var p=await Set<HostProfiles>().SingleOrDefaultAsync(x=>x.UserId==owner,ct)??throw new RequestError("مالک پیدا نشد",404);
        if(p.ProfileRevision!=c.Revision)throw new RequestError("پروفایل تغییر کرده است. آخرین نسخه را دریافت کنید",409);
        var u=await Set<Users>().SingleAsync(x=>x.Id==owner,ct);
        var changed=new List<string>();
        if(p.BusinessName!=c.BusinessName)
        {
            if(await Set<VerificationRequests>().AnyAsync(x=>x.UserId==owner&&x.Status=="pending",ct))
                throw new RequestError("تا پایان بررسی هویت، تغییر نام مجموعه ممکن نیست",409);
            p.BusinessName=c.BusinessName;changed.Add("نام مجموعه");
        }
        if(p.HomeCityId!=c.CityId)
        {
            if(c.CityId!=null&&!await ProfileCities.AnyAsync(x=>x.Id==c.CityId,ct))
                throw new RequestError("شهر انتخاب‌شده در دسترس نیست");
            p.HomeCityId=c.CityId;changed.Add("محل سکونت");
        }
        string? langs=c.Languages!.Length==0?null:string.Join(',',c.Languages);
        if(p.Languages!=langs){p.Languages=langs;changed.Add("زبان‌ها");}
        if(p.HostingSince!=c.HostingSince){p.HostingSince=c.HostingSince;changed.Add("سابقه میزبانی");}
        if(p.Bio!=c.Bio){p.Bio=c.Bio;changed.Add("معرفی");}
        if(u.Email!=c.Email){u.Email=c.Email;changed.Add("ایمیل تماس");}
        if(c.PhotoAction=="replace"&&(p.Avatar==null||!p.Avatar.SequenceEqual(c.Avatar!)))
        {p.Avatar=c.Avatar;changed.Add("تصویر پروفایل");}
        if(c.PhotoAction=="remove"&&p.Avatar!=null){p.Avatar=null;changed.Add("حذف تصویر");}
        if(changed.Count==0)return p.ProfileRevision;
        p.ProfileRevision++;
        p.ProfileUpdatedUtc=now;
        Add(new AuditEntry(Guid.NewGuid(),owner,"host.profile",Guid.NewGuid(),now,string.Join("، ",changed))
            {Revision=p.ProfileRevision,Target=owner});
        try{await SaveChangesAsync(ct);}
        catch(DbUpdateConcurrencyException){throw new RequestError("اطلاعات حساب هم‌زمان تغییر کرد. صفحه را تازه کنید",409);}
        return p.ProfileRevision;
    }
}
