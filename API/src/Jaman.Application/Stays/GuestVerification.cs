using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json.Serialization;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record GuestSubmission(int? Revision, string? NationalId, string? Kind, byte[]? Pixels, bool Consent);
public record GuestCase(Guid Id, string Kind, string Status, DateTime SubmittedUtc, DateTime? ReviewedUtc, string? Reason);
public record GuestEnrollmentState(int Revision, string? FirstName, string? LastName, DateOnly? Birth,
    string? Phone, bool Sms, DateTime? VerifiedUtc, GuestCase[] History);

public partial class EnrollmentHandler
{
    static bool PhoneReady(GuestEnrollmentState s, string? phone, bool demo) =>
        demo || s.Phone!=null && (s.Sms || s.Phone==phone);
    static string? Solar(DateOnly? birth)
    {
        if(birth is not DateOnly day)return null;
        var date=day.ToDateTime(TimeOnly.MinValue);
        var cal=new PersianCalendar();
        return FormattableString.Invariant($"{cal.GetYear(date):0000}/{cal.GetMonth(date):00}/{cal.GetDayOfMonth(date):00}");
    }
    public async Task<object> GuestRead(Actor actor,string? phone,bool demo,CancellationToken ct)
    {
        if(actor.Role!="guest")throw new RequestError("فقط برای مسافران",403);
        var s=await store.GuestState(actor.Id,ct);
        return new {s.Revision,s.History,s.VerifiedUtc,s.FirstName,s.LastName,birth=Solar(s.Birth),
            phone=Mask(s.Phone),phoneReady=PhoneReady(s,phone,demo),demo,vault.Ready};
    }

    public async Task<object> GuestSubmit(Actor actor,GuestSubmission c,string? phone,bool demo,CancellationToken ct)
    {
        if(actor.Role!="guest")throw new RequestError("فقط برای مسافران",403);
        if(!vault.Ready)throw new RequestError("حفاظت از مدارک روی سرور تنظیم نشده است.",503);
        var s=await store.GuestState(actor.Id,ct);
        if(!PhoneReady(s,phone,demo))throw new RequestError("تأیید شماره همراه لازم است.",403);
        if(s.Revision!=c.Revision || s.VerifiedUtc!=null || s.History.FirstOrDefault()?.Status=="pending")
            throw new RequestError("پرونده تغییر کرده یا قبلاً ارسال شده است. وضعیت را به‌روز کنید.",409);
        var birth=Solar(s.Birth);
        if(string.IsNullOrWhiteSpace(s.FirstName)||string.IsNullOrWhiteSpace(s.LastName)||birth==null||!ValidBirth(birth))
            throw new RequestError("ابتدا نام، نام خانوادگی و تاریخ تولد را در پروفایل تکمیل کنید.");
        if(!National(c.NationalId??""))throw new RequestError("کد ملی معتبر نیست.");
        if(!c.Consent || c.Kind is not ("national" or "birth") || c.Pixels is not {Length:1200000} pixels ||
            pixels.All(x=>x==pixels[0]))throw new RequestError("مدرک خوانا و رضایت به بررسی لازم است.");
        var request=new VerificationRequests{UserId=actor.Id,SubmittedUtc=Now,Status="pending"};
        var doc=new IdentityDocuments{RequestId=request.Id,Kind=c.Kind,PrivateObjectKey="protected/"+request.Id.ToString("N"),
            Sha256=Convert.ToHexString(SHA256.HashData(pixels))};
        var file=new HostEvidence{DocumentId=doc.Id,TermsVersion="guest-v1",
            Ciphertext=vault.Seal(request.Id,new(s.FirstName+" "+s.LastName,c.NationalId!,birth,"",pixels))};
        await store.SubmitGuest(actor.Id,s.Revision,request,doc,file,ct);
        return new {request.Id};
    }
}
