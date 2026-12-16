using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext
{
    public async Task<GuestEnrollmentState> GuestState(string user,CancellationToken ct)
    {
        var state=await (from p in Set<GuestProfiles>().AsNoTracking() join u in Set<Users>() on p.UserId equals u.Id
            where p.UserId==user
            select new {p.ProfileRevision,p.FirstName,p.LastName,p.BirthDate,p.VerifiedUtc,u.PhoneNormalized,
                Sms=Set<Identities>().Any(i=>i.UserId==user && i.Issuer==SmsIssuer && i.VerifiedUtc!=null)})
            .SingleOrDefaultAsync(ct) ?? throw new RequestError("پروفایل مسافر پیدا نشد.",404);
        var history=await (from v in Set<VerificationRequests>()
            join d in Set<IdentityDocuments>() on v.Id equals d.RequestId
            join f in Set<HostEvidence>() on d.Id equals f.DocumentId
            where v.UserId==user && f.TermsVersion=="guest-v1"
            orderby v.SubmittedUtc descending,v.Id
            select new GuestCase(v.Id,d.Kind,v.Status,v.SubmittedUtc,v.ReviewedUtc,v.Status=="rejected"?v.Reason:null))
            .Take(20).ToArrayAsync(ct);
        return new(state.ProfileRevision,state.FirstName,state.LastName,state.BirthDate,state.PhoneNormalized,
            state.Sms,state.VerifiedUtc,history);
    }

    public async Task SubmitGuest(string user,int revision,VerificationRequests request,IdentityDocuments doc,HostEvidence file,CancellationToken ct)
    {
        var p=await Set<GuestProfiles>().SingleAsync(x=>x.UserId==user,ct);
        if(p.ProfileRevision!=revision || p.VerifiedUtc!=null ||
           await Set<VerificationRequests>().AnyAsync(x=>x.UserId==user && (x.Status=="pending" || x.Status=="approved"),ct))
            throw new RequestError("وضعیت پرونده تغییر کرده است. صفحه را تازه کنید.",409);
        p.ProfileRevision++;
        Add(request); Add(doc); Add(file);
        Add(new AuditEntry(Guid.NewGuid(),user,"guest.submit",request.Id,request.SubmittedUtc,"ارسال مدرک مسافر"));
        Add(new Notifications{UserId=user,CreatedUtc=request.SubmittedUtc,Kind="guest.submit",
            Title="دریافت مدرک هویتی",Body="درخواست احراز هویت شما در انتظار بررسی است."});
        await CommitEnrollment(ct);
    }
}
