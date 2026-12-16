using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Jaman.Application.Stays;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext:IEnrollmentStore
{
    public async Task<Actor?> RegisteredHost(string issuer,string subject,CancellationToken ct)
    {
        var row=await (from i in Set<Identities>()
            join u in Set<Users>() on i.UserId equals u.Id
            join h in Set<HostEnrollment>() on u.Id equals h.UserId
            where h.SelfService&&i.Issuer==issuer&&i.Subject==subject&&i.VerifiedUtc!=null
            select new{i.Issuer,i.Subject,u.Id,u.DisplayName}).SingleOrDefaultAsync(ct);
        return row!=null&&row.Issuer==issuer&&row.Subject==subject?new(row.Id,row.DisplayName,"host"):null;
    }
    public async Task<string> RegisterHost(string issuer,string subject,string? phone,DateTime now,CancellationToken ct)
    {
        var existing=await RegisteredHost(issuer,subject,ct);
        if(existing!=null)return existing.Id;
        var id="owner_"+Guid.NewGuid().ToString("N");
        Add(new Users{Id=id,DisplayName="میزبان جدید",PhoneNormalized=phone,Enabled=true,CreatedUtc=now});
        Add(new UserRoles{UserId=id,RoleId="host"});
        Add(new Identities{UserId=id,Issuer=issuer,Subject=subject,VerifiedUtc=now});
        Add(new HostProfiles{UserId=id});
        Add(new HostEnrollment{UserId=id,SelfService=true,CreatedUtc=now});
        Add(new AuditEntry(Guid.NewGuid(),id,"host.register",Guid.NewGuid(),now,"ثبت‌نام مالک"));
        await CommitEnrollment(ct);
        return id;
    }
    public async Task<EnrollmentStatus> Enrollment(string id,CancellationToken ct)
    {
        var profile=await Set<HostProfiles>().SingleAsync(x=>x.UserId==id,ct);
        var user=await Set<Users>().SingleAsync(x=>x.Id==id,ct);
        var enrollment=await Set<HostEnrollment>().SingleOrDefaultAsync(x=>x.UserId==id,ct);
        var history=await Set<VerificationRequests>().Where(x=>x.UserId==id).OrderByDescending(x=>x.SubmittedUtc)
            .Take(20).Select(x=>new EnrollmentEvent(x.Id,x.Status,x.SubmittedUtc,x.ReviewedUtc,x.Status=="rejected"?x.Reason:null)).ToArrayAsync(ct);
        return new(enrollment?.Revision??0,profile.VerifiedUtc!=null||history.FirstOrDefault()?.Status=="approved",
            enrollment?.SelfService==true,user.PhoneNormalized,profile.BusinessName,history);
    }
    public async Task SubmitHost(string user,string? phone,int revision,VerificationRequests request,IdentityDocuments doc,HostEvidence file,CancellationToken ct)
    {
        var state=await Enrollment(user,ct);
        if(state.Verified||revision!=state.Revision||state.History.Any(x=>x.Status=="pending"))
            throw new RequestError("وضعیت درخواست تغییر کرده است. صفحه را تازه کنید",409);
        if(state.Phone!=null&&phone!=null&&phone!=state.Phone)throw new RequestError("شماره همراه حساب مطابقت ندارد",403);
        if(state.Phone==null&&phone!=null)(await Set<Users>().SingleAsync(x=>x.Id==user,ct)).PhoneNormalized=phone;
        var row=await Set<HostEnrollment>().SingleOrDefaultAsync(x=>x.UserId==user,ct);
        if(row==null){row=new(){UserId=user,CreatedUtc=request.SubmittedUtc};Add(row);}
        row.Revision++;
        (await Set<HostProfiles>().SingleAsync(x=>x.UserId==user,ct)).ProfileRevision++;
        Add(request);Add(doc);Add(file);
        Add(new AuditEntry(Guid.NewGuid(),user,"host.submit",request.Id,request.SubmittedUtc,"ارسال مدرک هویتی"));
        Add(new Notifications{UserId=user,CreatedUtc=request.SubmittedUtc,Kind="host.submit",
            Title="دریافت مدارک",Body="درخواست احراز هویت برای بررسی ارسال شد."});
        await CommitEnrollment(ct);
    }
    public async Task<object> Applications(string status,int page,string? role,CancellationToken ct,string term)
    {
        var q=from v in Set<VerificationRequests>()
              join u in Set<Users>() on v.UserId equals u.Id
              join d in Set<IdentityDocuments>() on v.Id equals d.RequestId
              join f in Set<HostEvidence>() on d.Id equals f.DocumentId
              where v.Status==status && (term==""||u.DisplayName.Replace("ي","ی").Replace("ك","ک").Contains(term)||v.UserId.Contains(term)||v.Id.ToString().Contains(term)) && (role==null || (role=="guest" ? f.TermsVersion=="guest-v1" : f.TermsVersion!="guest-v1"))
              select new{v.Id,v.UserId,role=f.TermsVersion=="guest-v1"?"guest":"host",u.DisplayName,v.Status,v.SubmittedUtc,v.ReviewedUtc,v.ReviewerId,d.Kind};
        return new{total=await q.CountAsync(ct),items=await q.OrderByDescending(x=>x.SubmittedUtc).ThenBy(x=>x.Id)
            .Skip((page-1)*15).Take(15).ToArrayAsync(ct)};
    }
    public async Task<(VerificationRequests Request,HostEvidence File,string Kind,string? Phone)> Application(Guid id,CancellationToken ct)
    {
        var row=await (from v in Set<VerificationRequests>()
              join u in Set<Users>() on v.UserId equals u.Id
              join d in Set<IdentityDocuments>() on v.Id equals d.RequestId
              join f in Set<HostEvidence>() on d.Id equals f.DocumentId
              where v.Id==id select new{v,f,d.Kind,u.PhoneNormalized}).SingleOrDefaultAsync(ct);
        if(row==null)throw new RequestError("درخواست پیدا نشد",404);
        return(row.v,row.f,row.Kind,row.PhoneNormalized);
    }
    public async Task RecordHostReview(VerificationRequests request,AuditEntry audit,HostProof? details,string? hash,CancellationToken ct)
    {
        Add(audit);
        if(request.Status!="pending")
        {
            var id=request.UserId;
            var guest=await (from d in Set<IdentityDocuments>() join f in Set<HostEvidence>() on d.Id equals f.DocumentId
                where d.RequestId==request.Id && f.TermsVersion=="guest-v1" select d.Id).AnyAsync(ct);
            if(guest)
            {
                var traveler=await Set<GuestProfiles>().SingleAsync(x=>x.UserId==id,ct);
                traveler.ProfileRevision++;
                if(details!=null)
                {
                    traveler.VerifiedNationalHash=hash;
                    traveler.VerifiedUtc=audit.AtUtc;
                }
            }
            else
            {
                var row=await Set<HostEnrollment>().SingleAsync(x=>x.UserId==id,ct);
                row.Revision++;
                if(details!=null)
                {
                    var profile=await Set<HostProfiles>().SingleAsync(x=>x.UserId==id,ct);
                    profile.ProfileRevision++;
                    profile.VerifiedUtc=audit.AtUtc;
                    profile.BusinessName=details.Business.Length==0?null:details.Business;
                    row.VerifiedNationalHash=hash;
                    (await Set<Users>().SingleAsync(x=>x.Id==id,ct)).DisplayName=details.Name;
                }
            }
            Add(new Notifications{UserId=id,CreatedUtc=audit.AtUtc,Kind=(guest?"guest.":"host.")+request.Status,Title="نتیجه احراز هویت",
                Body=details!=null?"احراز هویت شما تأیید شد.":"مدارک نیاز به اصلاح دارد. دلیل را در صفحه احراز هویت ببینید."});
        }
        await CommitEnrollment(ct);
    }
    async Task CommitEnrollment(CancellationToken ct)
    {
        try{await SaveChangesAsync(ct);}
        catch(Exception e) when(e is DbUpdateConcurrencyException||e.GetBaseException() is SqlException{Number:2601 or 2627 or 1205}||
            Database.ProviderName=="Microsoft.EntityFrameworkCore.Sqlite"&&e.GetBaseException().Message.Contains("UNIQUE constraint"))
        {throw new RequestError("اطلاعات تکراری است یا وضعیت پرونده تغییر کرده است",409);}
    }
}
