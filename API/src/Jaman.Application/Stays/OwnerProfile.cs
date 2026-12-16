using System.Globalization;
using System.Net.Mail;
using System.Text.Json.Serialization;

namespace Jaman.Application.Stays;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record OwnerProfileCommand(int? Revision,string? BusinessName,string? Bio,string? Email,Guid? CityId,
    string[]? Languages,int? HostingSince,string? PhotoAction,byte[]? Avatar,bool Confirm);

public interface IOwnerProfileStore
{
    Task<object> ProfileForOwner(string owner,int year,DateTime now,CancellationToken ct);
    Task<int> UpdateOwnerProfile(string owner,OwnerProfileCommand command,DateTime now,CancellationToken ct);
}

public class OwnerProfileHandler(IOwnerProfileStore store,TimeProvider clock)
{
    static readonly string[] Languages=["fa","en","ar","tr","az","ku","fr","de","ru","ur"];
    DateTime Now=>clock.GetUtcNow().UtcDateTime;
    static int Year(DateTime utc)=>new PersianCalendar().GetYear(
        TimeZoneInfo.ConvertTimeFromUtc(utc,TimeZoneInfo.FindSystemTimeZoneById("Asia/Tehran")));
    static void Check(Actor a)
    {
        if(a.Role!="host")throw new RequestError("فقط مالک به پروفایل خود دسترسی دارد",403);
    }
    public Task<object> Read(Actor a,CancellationToken ct)
    {
        Check(a);
        var now=Now;
        return store.ProfileForOwner(a.Id,Year(now),now,ct);
    }
    static string? Clean(string? value,int limit,bool multiline=false)
    {
        var text=value?.Trim().Replace("\r\n","\n");
        if(string.IsNullOrEmpty(text))return null;
        if(text.Length>limit||text.Any(ch=>char.IsControl(ch)&&!(multiline&&ch=='\n')||
            ch is >= '\u202a' and <= '\u202e' or >= '\u2066' and <= '\u2069'))
            throw new RequestError("طول یا نویسه‌های اطلاعات واردشده معتبر نیست");
        return text;
    }
    public async Task<object> Update(Actor a,OwnerProfileCommand c,CancellationToken ct)
    {
        Check(a);
        var now=Now;
        if(!c.Confirm||c.Revision is null or <0)throw new RequestError("تأیید تغییرات و نسخه پروفایل الزامی است");
        var email=Clean(c.Email,254);
        if(email!=null&&(!MailAddress.TryCreate(email,out var parsed)||parsed.Address!=email||!parsed.Host.Contains('.')||
            email.Any(char.IsWhiteSpace)))throw new RequestError("ایمیل تماس معتبر نیست");
        if(c.Languages==null||c.Languages.Length>Languages.Length||c.Languages.Any(x=>!Languages.Contains(x))||
           c.Languages.Distinct().Count()!=c.Languages.Length)throw new RequestError("زبان انتخابی معتبر نیست");
        if(c.HostingSince is int year&&(year<1300||year>Year(now)))throw new RequestError("سال شروع میزبانی معتبر نیست");
        if(c.PhotoAction is not ("keep" or "replace" or "remove")||
            (c.PhotoAction=="replace"?c.Avatar?.Length!=96*96*3:c.Avatar!=null))throw new RequestError("تصویر پروفایل معتبر نیست");
        var command=c with{BusinessName=Clean(c.BusinessName,120),Bio=Clean(c.Bio,1500,true),Email=email,
            Languages=Languages.Where(x=>c.Languages.Contains(x)).ToArray()};
        return new{revision=await store.UpdateOwnerProfile(a.Id,command,now,ct)};
    }
}
