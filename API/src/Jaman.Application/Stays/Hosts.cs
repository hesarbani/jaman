using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public sealed record HostRow(string Id, string Name, string? BusinessName, bool Enabled, string Verification,
    DateTime JoinedUtc, int Revision, bool Suspended, double? Rating, int ReviewCount);
public sealed record HostDirectory(bool CanModerate, HostRow[] Items);
public sealed record HostChange(int Revision, bool Suspended, string Reason);
public sealed record DecisionLog(string ActorId, DateTime AtUtc, bool Suspended, string Reason);

public interface IHostStore
{
    Task<HostRow[]> ListHosts(CancellationToken ct);
    Task<HostRow?> Host(string id, CancellationToken ct);
    Task<DecisionLog[]> Decisions(string id, CancellationToken ct);
    Task Record(HostDecision decision, CancellationToken ct);
}
public sealed record HostModerators(string[] Ids);
public sealed class HostsHandler(IHostStore store, HostModerators moderators, TimeProvider time)
{
    bool Access(Actor actor)
    {
        if (!actor.Can("hosts.read")) throw new RequestError("دسترسی ندارید", 403);
        return actor.Can("hosts.manage") && moderators.Ids.Contains(actor.Id, StringComparer.Ordinal);
    }

    public async Task<HostDirectory> List(Actor actor, CancellationToken ct) =>
        new(Access(actor), await store.ListHosts(ct));

    public async Task<DecisionLog[]> History(Actor actor, string id, CancellationToken ct)
    {
        if (!Access(actor)) throw new RequestError("دسترسی ندارید", 403);
        return await store.Decisions(id, ct);
    }

    public async Task Change(Actor actor, string id, HostChange request, CancellationToken ct)
    {
        if (!Access(actor) || actor.Id.Equals(id, StringComparison.OrdinalIgnoreCase))
            throw new RequestError("مجوز تغییر وضعیت این مالک را ندارید", 403);
        var reason = request.Reason?.Trim();
        if (reason is not { Length: >= 5 and <= 500 })
            throw new RequestError("دلیل تغییر را در ۵ تا ۵۰۰ نویسه بنویسید");
        var host = await store.Host(id, ct);
        if (host == null || host.Id != id) throw new RequestError("مالک پیدا نشد", 404);
        if (host.Revision != request.Revision || host.Suspended == request.Suspended)
            throw new RequestError("وضعیت مالک تغییر کرده است. فهرست را تازه کنید.", 409);
        await store.Record(new HostDecision {
            HostId = id, ActorId = actor.Id, AtUtc = time.GetUtcNow().UtcDateTime,
            Revision = checked(host.Revision + 1), Suspended = request.Suspended, Reason = reason
        }, ct);
    }
}
