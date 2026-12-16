using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public sealed record AccountModerators(string[] Ids, string[] AdminIds);
public sealed record AccessSummary(string Id, string Status, DateTime? UntilUtc, int Revision, bool CanChange, bool CanInspect);
public sealed record AccountChange(int? Revision, string Status, string Reason, int? Hours);
public interface IAccountStatusStore
{
    Task<Users[]> Accounts(string? id, CancellationToken ct);
    Task<string[]> AdminIds(CancellationToken ct);
    Task<AccountDecision[]> AccountHistory(string id, CancellationToken ct);
    Task ApplyDecision(Users user, AccountDecision decision, CancellationToken ct);
}

public sealed class AccountStatusHandler(IAccountStatusStore store, AccountModerators permissions, RolePolicy policy, TimeProvider clock)
{
    static void CheckAdmin(Actor actor)
    {
        if (actor.Role != "admin") throw new RequestError("دسترسی ندارید", 403);
    }
    bool Authorized(Actor actor, bool isAdmin) =>
        actor.Can(isAdmin ? "admins.manage" : "users.manage") && (isAdmin ? permissions.AdminIds : permissions.Ids).Contains(actor.Id, StringComparer.Ordinal);

    public async Task<AccessSummary[]> List(Actor actor, string? id, CancellationToken ct)
    {
        CheckAdmin(actor);
        if (!actor.Can("users.read")) throw new RequestError("دسترسی ندارید",403);
        var now = clock.GetUtcNow().UtcDateTime;
        var admins = (await store.AdminIds(ct)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var rows = await store.Accounts(id, ct);
        return rows.Select(u => {
            var allowed = Authorized(actor, admins.Contains(u.Id));
            var status = u.StatusAt(now);
            return new AccessSummary(u.Id, status, status == "suspended" ? u.SuspendedUntilUtc : null,
                u.AccessRevision, allowed && !policy.Root(u.Id) && !u.Id.Equals(actor.Id, StringComparison.OrdinalIgnoreCase), allowed);
        }).ToArray();
    }

    async Task<Users> Target(Actor actor, string id, CancellationToken ct)
    {
        CheckAdmin(actor);
        var admins = await store.AdminIds(ct);
        if (!Authorized(actor, admins.Contains(id, StringComparer.OrdinalIgnoreCase)))
            throw new RequestError("مجوز مدیریت این حساب را ندارید", 403);
        var user = (await store.Accounts(id, ct)).SingleOrDefault();
        if (user == null || user.Id != id) throw new RequestError("کاربر پیدا نشد", 404);
        return user;
    }

    public async Task<AccountDecision[]> History(Actor actor, string id, CancellationToken ct)
    {
        await Target(actor, id, ct);
        return await store.AccountHistory(id, ct);
    }

    public async Task Change(Actor actor, string id, AccountChange change, CancellationToken ct)
    {
        var user = await Target(actor, id, ct);
        if (policy.Root(id) || id.Equals(actor.Id, StringComparison.OrdinalIgnoreCase))
            throw new RequestError("تغییر وضعیت این حساب محافظت‌شده مجاز نیست", 403);
        var now = clock.GetUtcNow().UtcDateTime;
        var previous = user.StatusAt(now);
        var reason = change.Reason?.Trim();
        if (change.Status is not ("active" or "suspended" or "blocked") || change.Revision is null or < 0 ||
            reason is not { Length: >= 5 and <= 500 })
            throw new RequestError("وضعیت، نسخه و دلیل تغییر را بررسی کنید");
        if (change.Status == "suspended" ? change.Hours is null or < 1 or > 8760 : change.Hours != null)
            throw new RequestError("مدت تعلیق باید بین ۱ تا ۸۷۶۰ ساعت باشد");
        if (change.Revision != user.AccessRevision || change.Status == previous)
            throw new RequestError("وضعیت حساب تغییر کرده است. صفحه را تازه کنید.", 409);
        if (previous == "blocked" && change.Status != "active")
            throw new RequestError("برای رفع مسدودی، حساب را فعال کنید", 409);
        await store.ApplyDecision(user, new AccountDecision {
            UserId = id, ActorId = actor.Id, Reason = reason, PreviousStatus = previous,
            Status = change.Status, Revision = checked(user.AccessRevision + 1), AtUtc = now,
            UntilUtc = change.Hours.HasValue ? now.AddHours(change.Hours.Value) : null
        }, ct);
    }
}
