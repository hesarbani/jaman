using System.Globalization;
using System.Text.RegularExpressions;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public record HostSubmission(int Revision,string? Name,string? NationalId,string? Birth,string? Business,
    string? Kind,byte[]? Pixels,bool Consent);
public record HostProof(string Name,string NationalId,string Birth,string Business,byte[] Pixels);
public record HostReview(Guid Id,string Action,string? Reason,bool Confirm,string? Proof);
public record EnrollmentStatus(int Revision,bool Verified,bool SelfService,string? Phone,string? Business,
    EnrollmentEvent[] History);
public record EnrollmentEvent(Guid Id,string Status,DateTime SubmittedUtc,DateTime? ReviewedUtc,string? Reason);
public interface IHostVault
{
    bool Ready {get;}
    byte[] ProtectPage(OwnershipDocument doc,byte[] pixels);
    byte[] OpenPage(OwnershipDocument doc);
    byte[] Seal(Guid id,HostProof proof);
    HostProof Open(Guid id,byte[] data);
    string NationalKey(string id);
    string Grant(Guid request,Guid session);
    bool Valid(string? proof,Guid request,Guid session);
}
public interface IEnrollmentStore
{
    Task<Actor?> RegisteredHost(string issuer,string subject,CancellationToken ct);
    Task<string> RegisterHost(string issuer,string subject,string? phone,DateTime now,CancellationToken ct);
    Task<EnrollmentStatus> Enrollment(string id,CancellationToken ct);
    Task SubmitHost(string user,string? phone,int revision,VerificationRequests request,IdentityDocuments doc,HostEvidence file,CancellationToken ct);
    Task<object> Applications(string status,int page,string? role,CancellationToken ct,string term);
    Task<GuestEnrollmentState> GuestState(string user, CancellationToken ct);
    Task SubmitGuest(string user,int revision,VerificationRequests request,IdentityDocuments doc,HostEvidence file,CancellationToken ct);
    Task<(VerificationRequests Request,HostEvidence File,string Kind,string? Phone)> Application(Guid id,CancellationToken ct);
    Task RecordHostReview(VerificationRequests request,AuditEntry audit,HostProof? details,string? hash,CancellationToken ct);
}

public partial class EnrollmentHandler(IEnrollmentStore store,IHostVault vault,TimeProvider time)
{
    DateTime Now=>time.GetUtcNow().UtcDateTime;
    public static string? Mobile(string? value)
    {
        if(value==null)return null;
        var s=value.StartsWith("09")?"+98"+value[1..]:value;
        return Regex.IsMatch(s,@"\A\+989[0-9]{9}\z")?s:null;
    }
    static string? Mask(string? phone)=>phone is {Length:>=8}?phone[..4]+"•••••"+phone[^4..]:null;
    static bool National(string id)
    {
        if(!Regex.IsMatch(id,@"\A[0-9]{10}\z")||id.Distinct().Count()<2)return false;
        int sum=0;
        for(int i=0;i<9;i++)sum+=(id[i]-'0')*(10-i);
        var r=sum%11;
        return id[9]-'0'==(r<2?r:11-r);
    }
    bool ValidBirth(string birth)
    {
        if(!Regex.IsMatch(birth,@"\A[0-9]{4}/[0-9]{2}/[0-9]{2}\z"))return false;
        try
        {
            var calendar=new PersianCalendar();
            var parts=birth.Split('/').Select(int.Parse).ToArray();
            var day=calendar.ToDateTime(parts[0],parts[1],parts[2],0,0,0,0);
            var today=TimeZoneInfo.ConvertTimeFromUtc(Now,TimeZoneInfo.FindSystemTimeZoneById("Asia/Tehran")).Date;
            return day<=today&&day>=today.AddYears(-120);
        }
        catch(ArgumentOutOfRangeException){return false;}
    }
    public async Task<object> Read(Actor a,string? phone,bool demo,CancellationToken ct)
    {
        if(a.Role!="host")throw new RequestError("فقط برای مالکان",403);
        var state=await store.Enrollment(a.Id,ct);
        return new{state.Revision,state.Verified,state.SelfService,state.Business,state.History,
            phone=Mask(phone),phoneReady=demo||phone!=null&&(state.Phone==null||state.Phone==phone),demo,vault.Ready};
    }

    public async Task<object> Submit(Actor a,HostSubmission c,string? phone,bool demo,CancellationToken ct)
    {
        if(a.Role!="host")throw new RequestError("فقط برای مالکان",403);
        if(!vault.Ready)throw new RequestError("حفاظت از مدارک روی سرور تنظیم نشده است",503);
        if(!demo&&phone==null)throw new RequestError("شماره همراه تأییدشده لازم است",403);
        var name=c.Name?.Trim()??"";
        var business=c.Business?.Trim()??"";
        var id=c.NationalId?.Trim()??"";
        var birth=c.Birth?.Trim()??"";
        if(name.Length is <3 or >100||!name.Contains(' ')||!name.All(x=>char.IsLetter(x)||x is ' ' or '‌' or '-')||
           business.Length>120||business.Any(char.IsControl))throw new RequestError("نام و نام خانوادگی و عنوان میزبانی را بررسی کنید");
        if(!National(id))throw new RequestError("کد ملی معتبر نیست");
        if(!ValidBirth(birth))throw new RequestError("تاریخ تولد شمسی معتبر نیست");
        if(!c.Consent||c.Kind is not ("national" or "birth")||c.Pixels is not {Length:1200000} pixels||
            pixels.All(x=>x==pixels[0]))throw new RequestError("تصویر خوانا و پذیرش شرایط لازم است");
        var request=new VerificationRequests{UserId=a.Id,SubmittedUtc=Now,Status="pending"};
        var doc=new IdentityDocuments{RequestId=request.Id,Kind=c.Kind,PrivateObjectKey="protected/"+request.Id.ToString("N"),
            Sha256=Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(pixels))};
        var evidence=new HostEvidence{DocumentId=doc.Id,TermsVersion="host-v1",
            Ciphertext=vault.Seal(request.Id,new(name,id,birth,business,pixels))};
        await store.SubmitHost(a.Id,phone,c.Revision,request,doc,evidence,ct);
        return new{request.Id};
    }

    public Task<object> Queue(Actor a,string status,int page,CancellationToken ct,string? role=null,string? q=null)
    {
        if(!a.Can("verification.read"))throw new RequestError("دسترسی ندارید",403);
        if(status is not ("pending" or "approved" or "rejected")||page is <1 or >100000)throw new RequestError("فیلتر معتبر نیست");
        if(role is not (null or "guest" or "host"))throw new RequestError("نوع حساب معتبر نیست.");
        return store.Applications(status,page,role,ct,ListQuery.Term(q));
    }
    public async Task<object> Review(Actor a,Guid session,HostReview c,CancellationToken ct)
    {
        if(!a.Can("verification.read")||!a.Can("verification.inspect")||c.Action!="view"&&!a.Can("verification.decide"))
            throw new RequestError("دسترسی ندارید",403);
        if(!c.Confirm||c.Action is not ("view" or "approve" or "reject")||c.Reason?.Trim() is not {Length:>=5 and <=500} reason)
            throw new RequestError("تأیید و دلیل ۵ تا ۵۰۰ حرفی لازم است");
        var (request,file,kind,phone)=await store.Application(c.Id,ct);
        if(request.Status!="pending"||request.UserId==a.Id)throw new RequestError("پرونده قابل بررسی نیست",409);
        var audit=new AuditEntry(Guid.NewGuid(),a.Id,"verification."+c.Action,c.Id,Now,reason){Target=request.UserId};
        if(c.Action=="view")
        {
            var details=vault.Open(request.Id,file.Ciphertext);
            await store.RecordHostReview(request,audit,null,null,ct);
            return new{details,kind,phone=Mask(phone),proof=vault.Grant(request.Id,session)};
        }
        if(!vault.Valid(c.Proof,c.Id,session))throw new RequestError("پیش‌نمایش منقضی شده است. مدرک را دوباره بررسی کنید",403);
        bool approved=c.Action=="approve";
        var verified=approved?vault.Open(request.Id,file.Ciphertext):null;
        request.Status=approved?"approved":"rejected";
        request.Reason=reason;request.ReviewerId=a.Id;request.ReviewedUtc=Now;
        await store.RecordHostReview(request,audit,verified,verified==null?null:vault.NationalKey(verified.NationalId),ct);
        return new{request.Status};
    }
}
