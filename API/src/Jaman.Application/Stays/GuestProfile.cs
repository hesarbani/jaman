using System.Globalization;
using System.Net.Mail;
using System.Text.Json.Serialization;

namespace Jaman.Application.Stays;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record GuestProfileCommand(int? Revision, string? DisplayName, string? FirstName, string? LastName,
    string? Gender, string? Birth, string? Email, Guid? CityId, string? Preferences,
    string? PhotoAction, byte[]? Avatar, bool Confirm);

public interface IGuestProfileStore
{
    Task<object> GuestProfile(string guest, CancellationToken ct);
    Task<int> SaveGuestProfile(string guest, GuestProfileCommand c, DateOnly? birth, DateTime now, CancellationToken ct);
}

public sealed class GuestProfileHandler(IGuestProfileStore store, WorkspaceHandler calendar, TimeProvider time)
{
    static void Check(Actor a)
    {
        if (a.Role != "guest") throw new RequestError("فقط مسافر به پروفایل خود دسترسی دارد.",403);
    }
    public Task<object> Read(Actor a,CancellationToken ct)
    {
        Check(a);
        return store.GuestProfile(a.Id,ct);
    }
    static string? Clean(string? value, int length, bool name=false)
    {
        var text=value?.Trim();
        if (string.IsNullOrEmpty(text)) return null;
        if (text.Length>length || text.Any(c=>char.IsControl(c) ||
            char.GetUnicodeCategory(c)==UnicodeCategory.Format && c!='‌') ||
            name && (!text.Any(char.IsLetter) || text.Any(c=>!char.IsLetter(c) &&
                char.GetUnicodeCategory(c)!=UnicodeCategory.NonSpacingMark && c is not (' ' or '‌' or '-' or '’' or '\'' or '.'))))
            throw new RequestError("طول یا نویسه‌های اطلاعات واردشده معتبر نیست.");
        return text;
    }
    static DateOnly? Birth(string? value, DateOnly today)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var parts=value.Split('/');
        if (parts.Length==3 && parts[0].Length==4 && parts.All(x=>x.Length is >0 and <=4 && x.All(char.IsAsciiDigit)))
        {
            try
            {
                var day=DateOnly.FromDateTime(new PersianCalendar().ToDateTime(int.Parse(parts[0]),int.Parse(parts[1]),int.Parse(parts[2]),0,0,0,0));
                if (day<=today && day>=today.AddYears(-125)) return day;
            }
            catch(ArgumentOutOfRangeException) { }
        }
        throw new RequestError("تاریخ تولد شمسی معتبر نیست.");
    }
    public async Task<object> Update(Actor a, GuestProfileCommand c, CancellationToken ct)
    {
        Check(a);
        if (!c.Confirm || c.Revision is null or <0) throw new RequestError("نسخه و تأیید تغییرات لازم است.");
        if (c.Gender is not (null or "female" or "male" or "other")) throw new RequestError("جنسیت معتبر نیست.");
        var email=Clean(c.Email,254);
        if (email!=null && (!MailAddress.TryCreate(email,out var parsed) || parsed.Address!=email ||
            !parsed.Host.Contains('.') || email.Any(char.IsWhiteSpace))) throw new RequestError("ایمیل معتبر نیست.");
        if (c.PhotoAction is not ("keep" or "remove" or "replace") ||
            (c.PhotoAction=="replace" ? c.Avatar?.Length!=96*96*3 : c.Avatar!=null))
            throw new RequestError("تصویر حساب معتبر نیست.");
        var display=Clean(c.DisplayName,80,true);
        if (display is not {Length:>=2}) throw new RequestError("نام نمایشی را کامل وارد کنید.");
        var clean=c with {DisplayName=display,FirstName=Clean(c.FirstName,60,true),LastName=Clean(c.LastName,80,true),
            Email=email,Preferences=Clean(c.Preferences,500)};
        return new {revision=await store.SaveGuestProfile(a.Id,clean,Birth(c.Birth,calendar.Today),time.GetUtcNow().UtcDateTime,ct)};
    }
}
