using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IUserDetailsReader
{
    static string? MaskPhone(string? phone) =>
        string.IsNullOrWhiteSpace(phone) ? null :
        phone.Length >= 8 && phone[^4..].All(char.IsAsciiDigit) ? "•••• ••• " + phone[^4..] : "••••";

    static string? MaskEmail(string? email)
    {
        if (string.IsNullOrWhiteSpace(email)) return null;
        var split = email.LastIndexOf('@');
        return split > 1 && split < email.Length - 1 ? email[0] + "•••@" + email[(split+1)..] : "•••@•••";
    }

    public async Task<UserDetails?> ReadUser(string id, int page, bool includeFraud, CancellationToken ct,string action,string resource)
    {
        const int size = 8;
        var user = await Set<Users>().AsNoTracking().SingleOrDefaultAsync(u => u.Id == id, ct);
        if (user == null || user.Id != id) return null;
        var now = DateTime.UtcNow;
        var roles = Set<UserRoles>().Where(x => x.UserId == id).Select(x => x.RoleId);
        var permissions = Set<RolePermissions>().Where(p => roles.Contains(p.RoleId)).Select(p => p.PermissionId);
        var profile = await Set<HostProfiles>().Where(x => x.UserId == id)
            .Select(x => new { x.BusinessName, x.VerifiedUtc }).SingleOrDefaultAsync(ct);
        var verification = await Set<VerificationRequests>().Where(x => x.UserId == id)
            .OrderByDescending(x => x.SubmittedUtc).ThenByDescending(x => x.Id)
            .Select(x => new { x.Status, x.SubmittedUtc, x.ReviewedUtc,
                Documents = Set<IdentityDocuments>().Count(d => d.RequestId == x.Id) }).FirstOrDefaultAsync(ct);
        var bank = await Set<BankAccounts>().Where(x => x.UserId == id)
            .OrderBy(x => x.Id).Select(x => x.LastFour).ToArrayAsync(ct);
        var bookings = Bookings.Where(b => b.Guest == id).Select(b => b.Id);
        var activity = Set<AuditEntry>().Where(x => x.ActorId == id && (x.StatusCode==null || x.StatusCode<400) && (includeFraud || !x.Action.StartsWith("fraud.")));
        if(action.Length>0)activity=activity.Where(x=>x.Action==action);
        if(resource.Length>0)activity=activity.Where(x=>x.ResourceId.ToString().ToLower().Contains(resource));
        return new UserDetails(user.Id, user.DisplayName, user.StatusAt(now) == "active", user.CreatedUtc,
            MaskPhone(user.PhoneNormalized), MaskEmail(user.Email),
            await Set<Roles>().Where(x=>roles.Contains(x.Id)).OrderBy(x=>x.Id)
                .Select(x=>x.Id=="admin" || x.Id=="host" || x.Id=="guest" ? x.Id : x.Name).ToArrayAsync(ct),
            await permissions.Distinct().OrderBy(x => x).ToArrayAsync(ct),
            profile?.BusinessName, profile?.VerifiedUtc, verification?.Status, verification?.SubmittedUtc,
            verification?.ReviewedUtc, verification?.Documents ?? 0,
            await Set<Identities>().AnyAsync(x => x.UserId == id && x.VerifiedUtc != null, ct),
            await Set<Sessions>().CountAsync(x => x.UserId == id && x.RevokedUtc == null && x.ExpiresUtc > now, ct),
            await Set<Favorites>().CountAsync(x => x.UserId == id, ct),
            await Set<Reviews>().CountAsync(x => bookings.Contains(x.BookingId), ct),
            await Set<Wallets>().CountAsync(x => x.UserId == id, ct),
            bank.Select(x => x.Length == 4 && x.All(char.IsAsciiDigit) ? "•••• " + x : "••••").ToArray(),
            await Set<Payments>().CountAsync(x => bookings.Contains(x.BookingId), ct),
            await Set<Settlements>().CountAsync(x => x.UserId == id, ct),
            await activity.OrderByDescending(x => x.AtUtc).ThenByDescending(x => x.Id)
                .Skip((page-1)*size).Take(size).Select(x => new ActivityItem(x.Action, x.ResourceId, x.AtUtc)).ToArrayAsync(ct),
            await activity.CountAsync(ct), size);
    }
}
