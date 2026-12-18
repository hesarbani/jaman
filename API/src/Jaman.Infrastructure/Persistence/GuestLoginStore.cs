using System.Data;
using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IGuestLoginStore
{
    const string SmsIssuer = "urn:jaman:guest:sms";
    public async Task Reserve(GuestOtp otp, CancellationToken ct)
    {
        var now = otp.SentUtc;
        await Set<GuestOtp>().Where(x => x.SentUtc < now.AddDays(-1)).ExecuteDeleteAsync(ct);
        await using var tx = await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
        var row = await Set<GuestOtp>().SingleOrDefaultAsync(x=>x.PhoneKey==otp.PhoneKey,ct);
        if (row == null) { row=otp; Add(row); }
        else
        {
            var next = row.SentUtc.AddSeconds(60);
            if (row.Sends >= 5 && row.WindowUtc.AddHours(1) > next)
                next = row.WindowUtc.AddHours(1);
            if (next > now)
                throw new RequestError("مهلت درخواست کد جدید هنوز نرسیده است.", 429)
                {
                    RetryAfterSeconds = (int)Math.Ceiling((next - now).TotalSeconds)
                };
        }
        if (row.WindowUtc <= now.AddHours(-1)) { row.WindowUtc=now; row.Sends=0; }
        row.Sends++;
        row.SentUtc=now;
        row.Challenge=otp.Challenge;
        row.Proof=otp.Proof;
        row.Failures=0;
        row.Consumed=false;
        await SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }
    public async Task CancelCode(string key, Guid challenge, CancellationToken ct) =>
        await Set<GuestOtp>().Where(x=>x.PhoneKey==key && x.Challenge==challenge)
            .ExecuteUpdateAsync(s=>s.SetProperty(x=>x.Consumed,true).SetProperty(x=>x.Proof,""),ct);

    public async Task<bool> Redeem(string phone,string key,Guid challenge,string proof,string tokenHash,DateTime now,CancellationToken ct,PanelProof? panel = null)
    {
        await using var tx = await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
        var row=await Set<GuestOtp>().SingleOrDefaultAsync(x=>x.PhoneKey==key,ct);
        if (row==null || row.Consumed || row.Challenge!=challenge || row.Failures>=5 ||
            row.SentUtc<=now.AddMinutes(-2) || row.SentUtc>now) return false;
        var match=CryptographicOperations.FixedTimeEquals(Convert.FromHexString(proof),Convert.FromHexString(row.Proof));
        if (match && panel != null) match = panel.VerifyPassword();
        if (!match) row.Failures++;
        if (match || row.Failures>=5) { row.Consumed=true; row.Proof=""; }
        var allowed=false;
        if (match)
        {
            var user = panel == null
                ? await Set<Users>().SingleOrDefaultAsync(x=>x.PhoneNormalized==phone,ct)
                : await Set<Users>().SingleOrDefaultAsync(x=>x.Id==panel.Id,ct);
            if (panel is { Role: "host", NewHostHash: { } passwordHash })
            {
                if (user == null && !await Set<Users>().AnyAsync(x=>x.PhoneNormalized==phone,ct))
                {
                    var id=panel.Id;
                    user=new Users{Id=id,DisplayName="میزبان جدید",PhoneNormalized=phone,Enabled=true,CreatedUtc=now};
                    Add(user);
                    Add(new UserRoles{UserId=id,RoleId="host"});
                    Add(new Identities{UserId=id,Issuer=PanelProof.Issuer,Subject=panel.Subject,VerifiedUtc=now});
                    Add(new HostProfiles{UserId=id});
                    Add(new HostEnrollment{UserId=id,SelfService=true,CreatedUtc=now,PanelPasswordHash=passwordHash});
                    Add(new AuditEntry(Guid.NewGuid(),id,"host.register",Guid.NewGuid(),now,"ثبت‌نام پیامکی مالک"));
                    allowed=true;
                }
            }
            else if (panel != null)
            {
                if (user != null && user.StatusAt(now)=="active" &&
                    await Set<UserRoles>().AnyAsync(r=>r.UserId==user.Id && r.RoleId==panel.Role,ct))
                {
                    var identity = await Set<Identities>().SingleOrDefaultAsync(i=>i.UserId==user.Id &&
                        i.Issuer==PanelProof.Issuer && i.Subject==panel.Subject,ct);
                    if (identity != null) { identity.VerifiedUtc=now; allowed=true; }
                }
            }
            else if (user==null)
            {
                var id="guest_"+Guid.NewGuid().ToString("N");
                user=new Users { Id=id,DisplayName="مسافر جامان",PhoneNormalized=phone,Enabled=true,CreatedUtc=now };
                Add(user);
                Add(new GuestProfiles {UserId=id});
                Add(new UserRoles {UserId=id,RoleId="guest"});
                Add(new Identities {UserId=id,Issuer=SmsIssuer,Subject=id,VerifiedUtc=now});
                Add(new AuditEntry(Guid.NewGuid(),id,"guest.register",Guid.NewGuid(),now,"ثبت‌نام مسافر"));
                allowed=true;
            }
            else
            {
                allowed=user.StatusAt(now)=="active" &&
                    await Set<Identities>().AnyAsync(x=>x.UserId==user.Id && x.Issuer==SmsIssuer && x.Subject==user.Id && x.VerifiedUtc!=null,ct) &&
                    await Set<UserRoles>().AnyAsync(r=>r.UserId==user.Id && r.RoleId=="guest",ct);
            }
            if (allowed && user != null)
            {
                var session=new Sessions {UserId=user.Id,TokenHash=tokenHash,StartedUtc=now,LastSeenUtc=now,ExpiresUtc=now.Add(GuestLogin.SessionLifetime)};
                Add(session);
                Add(new AuditEntry(Guid.NewGuid(),user.Id,(panel?.Role ?? "guest")+".login",session.Id,now,
                    panel == null ? "ورود پیامکی مسافر" : "ورود با رمز و کد پیامکی"));
            }
        }
        await SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return allowed;
    }
}
