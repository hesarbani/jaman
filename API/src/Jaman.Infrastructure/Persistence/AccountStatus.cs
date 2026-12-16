using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IAccountStatusStore
{
    public Task<Users[]> Accounts(string? id, CancellationToken ct) =>
        Set<Users>().Where(u => id == null || u.Id == id).ToArrayAsync(ct);
    public Task<string[]> AdminIds(CancellationToken ct) =>
        Set<UserRoles>().Where(r => r.RoleId == "admin").Select(r => r.UserId).ToArrayAsync(ct);
    public Task<AccountDecision[]> AccountHistory(string id, CancellationToken ct) =>
        Set<AccountDecision>().AsNoTracking().Where(d => d.UserId == id)
            .OrderByDescending(d => d.Revision).Take(20).ToArrayAsync(ct);

    public async Task ApplyDecision(Users user, AccountDecision decision, CancellationToken ct)
    {
        user.Enabled = decision.Status != "blocked";
        user.AccessRevision = decision.Revision;
        user.SuspendedUntilUtc = decision.UntilUtc;
        user.TokensInvalidThroughUtc = decision.UntilUtc ?? decision.AtUtc;
        var sessions = await Set<Sessions>().Where(x => x.UserId == user.Id &&
            x.RevokedUtc == null && x.ExpiresUtc > decision.AtUtc).ToArrayAsync(ct);
        foreach (var session in sessions)
        {
            session.RevokedUtc=decision.AtUtc;
            session.EndedBy=decision.ActorId;
            session.EndKind="status";
        }
        Add(decision);
        var action = "account." + decision.Status;
        Add(new AuditEntry(Guid.NewGuid(), decision.ActorId, action, decision.Id, decision.AtUtc, decision.Reason) { Target=decision.UserId, Revision=decision.Revision });
        Add(new Notifications {
            UserId = user.Id, Kind = action, CreatedUtc = decision.AtUtc, Title = "تغییر وضعیت حساب",
            Body = decision.Status switch {
                "active" => "حساب شما فعال شد.",
                "suspended" => "دسترسی حساب شما به‌طور موقت تعلیق شد.",
                _ => "حساب شما مسدود شد."
            }
        });
        // A single SaveChanges transaction includes the version check and all related writes.
        try { await SaveChangesAsync(ct); }
        catch (DbUpdateException e) when (e is DbUpdateConcurrencyException ||
            e.InnerException is SqlException { Number: 2601 or 2627 } ||
            e.InnerException?.Message.Contains("UNIQUE constraint failed") == true)
        { throw new RequestError("وضعیت حساب تغییر کرده است. صفحه را تازه کنید.", 409); }
    }
}
