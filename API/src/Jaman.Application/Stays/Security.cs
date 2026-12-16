using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public record SessionFilter(string? UserId, string? Q, string? Status, string? Platform, Guid? Device, bool Group, int Page);
public record EndSessions(Guid Id, string Scope, string Reason);
public record SessionView(Guid Id, string UserId, string Name, string Role, string Device, string Platform,
    string Client, DateTime? StartedUtc, DateTime? LastSeenUtc, DateTime ExpiresUtc, DateTime? RevokedUtc,
    string? EndKind, string? EndedBy, string? EndReason, bool Current, bool CanEnd, int ActiveOnDevice);
public record SessionPage(int Total, int Active, int Revoked, int Devices, int Matches, int Size, DateTime NowUtc, SessionView[] Items);
public interface ISecurityStore
{
    Task<SessionPage> SessionsPage(SessionFilter filter, Guid current, Actor actor, RolePolicy policy, DateTime now, CancellationToken ct);
    Task<Sessions?> FindSession(Guid id, CancellationToken ct);
    Task EndSessions(Sessions anchor, Guid current, string scope, Actor actor, string reason, DateTime now, CancellationToken ct);
}
public sealed class SecurityHandler(ISecurityStore store, RolePolicy policy, TimeProvider time)
{
    public static bool CanManage(Actor actor, RolePolicy policy, string target, bool admin) =>
        actor.Can("sessions.manage") && (actor.Id==target || policy.Root(actor.Id) || (!admin && !policy.Root(target)));

    public Task<SessionPage> List(Actor actor, Guid current, SessionFilter filter, CancellationToken ct)
    {
        if (!actor.Can("sessions.read")) throw new RequestError("مجوز مشاهدهٔ نشست‌ها را ندارید",403);
        if (filter.Page is <1 or >100000 || filter.UserId?.Length>80 || filter.Q?.Length>100 ||
            filter.Status is not (null or "" or "active" or "expired" or "revoked") ||
            filter.Platform is not (null or "" or "Windows" or "Android" or "iOS" or "macOS" or "Linux" or "Other"))
            throw new RequestError("فیلتر نشست معتبر نیست");
        return store.SessionsPage(filter,current,actor,policy,time.GetUtcNow().UtcDateTime,ct);
    }

    public async Task Revoke(Actor actor, Guid current, EndSessions command, CancellationToken ct)
    {
        if (!actor.Can("sessions.manage")) throw new RequestError("مجوز لغو نشست را ندارید",403);
        var reason=command.Reason?.Trim();
        if (reason is not {Length: >=5 and <=500} || command.Scope is not ("session" or "device" or "account"))
            throw new RequestError("دامنه و دلیل لغو را بررسی کنید");
        var target=await store.FindSession(command.Id,ct) ?? throw new RequestError("نشست پیدا نشد",404);
        if (target.Id==current || !CanManage(actor,policy,target.UserId,policy.Admins.Contains(target.UserId)))
            throw new RequestError("لغو این نشست مجاز نیست",403);
        if (command.Scope=="device" && target.DeviceKey==null) throw new RequestError("دستگاه مشخص نیست");
        await store.EndSessions(target,current,command.Scope,actor,reason,time.GetUtcNow().UtcDateTime,ct);
    }
}
