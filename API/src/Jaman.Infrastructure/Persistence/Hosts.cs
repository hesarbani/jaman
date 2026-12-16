using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IHostStore
{
    // Only the latest decision for each host is effective. Older decisions remain for auditing.
    private IQueryable<HostDecision> CurrentDecisions => Set<HostDecision>().Where(d =>
        !Set<HostDecision>().Any(n => n.HostId == d.HostId && n.Revision > d.Revision));

    private IQueryable<string> SellingHosts =>
        from p in Set<HostProfiles>()
        join u in Set<Users>() on p.UserId equals u.Id
        where (p.VerifiedUtc!=null||!Set<HostEnrollment>().Any(e=>e.UserId==p.UserId&&e.SelfService)) && u.Enabled && (u.SuspendedUntilUtc == null || u.SuspendedUntilUtc <= DateTime.UtcNow) && Set<UserRoles>().Any(r => r.UserId == p.UserId && r.RoleId == "host")
            && !CurrentDecisions.Any(d => d.HostId == p.UserId && d.Suspended)
        select p.UserId;

    public Task<bool> AcceptingBookings(string id, CancellationToken ct) => SellingHosts.ContainsAsync(id, ct);
    public IQueryable<Stay> AvailableStays => LocatedStays.Where(s => s.Status == "published" && SellingHosts.Contains(s.Owner));

    private IQueryable<HostRow> DirectoryQuery(string? id = null)
    {
        var ratings = from r in Set<Reviews>()
                      join b in Bookings on r.BookingId equals b.Id
                      join s in Stays on b.StayId equals s.Id
                      where r.Status == "published"
                      select new { s.Owner, r.Rating };
        return from h in Set<HostProfiles>()
               join u in Set<Users>() on h.UserId equals u.Id
               join d in CurrentDecisions on h.UserId equals d.HostId into decisions
               from d in decisions.DefaultIfEmpty()
               where (id == null || u.Id == id) && Set<UserRoles>().Any(r => r.UserId == h.UserId && r.RoleId == "host")
               orderby u.DisplayName, u.Id
               select new HostRow(u.Id, u.DisplayName, h.BusinessName, u.Enabled && (u.SuspendedUntilUtc == null || u.SuspendedUntilUtc <= DateTime.UtcNow),
                   Set<VerificationRequests>().Where(v => v.UserId == h.UserId)
                       .OrderByDescending(v => v.SubmittedUtc).ThenByDescending(v => v.Id)
                       .Select(v => v.Status).FirstOrDefault() ?? (h.VerifiedUtc != null ? "approved" : "none"),
                   u.CreatedUtc, d == null ? 0 : d.Revision, d != null && d.Suspended,
                   ratings.Where(r => r.Owner == u.Id).Average(r => (double?)r.Rating),
                   ratings.Count(r => r.Owner == u.Id));
    }

    public Task<HostRow[]> ListHosts(CancellationToken ct) => DirectoryQuery().ToArrayAsync(ct);
    public Task<HostRow?> Host(string id, CancellationToken ct) => DirectoryQuery(id).SingleOrDefaultAsync(ct);
    public Task<DecisionLog[]> Decisions(string id, CancellationToken ct) =>
        Set<HostDecision>().Where(x => x.HostId == id).OrderByDescending(x => x.Revision)
            .Take(20).Select(x => new DecisionLog(x.ActorId, x.AtUtc, x.Suspended, x.Reason)).ToArrayAsync(ct);

    public async Task Record(HostDecision decision, CancellationToken ct)
    {
        var action = decision.Suspended ? "host.suspended" : "host.resumed";
        Add(decision);
        Add(new AuditEntry(Guid.NewGuid(), decision.ActorId, action, decision.Id, decision.AtUtc, decision.Reason) { Target=decision.HostId, Revision=decision.Revision });
        Add(new Notifications { UserId = decision.HostId, CreatedUtc = decision.AtUtc, Kind = action,
            Title = "وضعیت میزبانی", Body = decision.Suspended ?
                "پذیرش رزرو جدید متوقف شد. برای پیگیری با پشتیبانی تماس بگیرید." : "تعلیق میزبانی رفع شد." });
        try { await SaveChangesAsync(ct); }
        catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 2601 or 2627 } ||
            e.InnerException?.Message.Contains("UNIQUE constraint failed") == true)
        { throw new RequestError("وضعیت مالک تغییر کرده است. فهرست را تازه کنید.", 409); }
    }
}
