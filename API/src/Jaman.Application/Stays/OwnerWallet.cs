using System.Text.Json.Serialization;

namespace Jaman.Application.Stays;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record OwnerWithdrawal(Guid RequestId, Guid BankId, Guid[] Bookings, string AmountIrr, string Stamp, bool Confirm);
public record OwnerCancellation(Guid Id, int Revision, bool Confirm);
public interface IOwnerWalletStore
{
    Task<object> ReadOwnerWallet(string owner, WalletFilter filter, PayoutPolicy policy, DateOnly today, CancellationToken ct);
    Task<Guid> RequestWithdrawal(Actor actor, OwnerWithdrawal command, PayoutPolicy policy, DateOnly today, CancellationToken ct);
    Task<object> OwnerReceipt(string owner, Guid id, CancellationToken ct);
    Task CancelWithdrawal(Actor actor, OwnerCancellation command, CancellationToken ct);
}
public sealed class OwnerWalletHandler(IOwnerWalletStore store, PayoutPolicy policy, WorkspaceHandler clock)
{
    static void Host(Actor actor)
    {
        if (actor.Role != "host") throw new RequestError("دسترسی ندارید",403);
    }
    public Task<object> Read(Actor actor, StatementQuery query, CancellationToken ct)
    {
        Host(actor);
        return store.ReadOwnerWallet(actor.Id, WalletHandler.Filter(query), policy, clock.Today, ct);
    }
    public Task<object> Receipt(Actor actor, Guid id, CancellationToken ct)
    {
        Host(actor);
        return store.OwnerReceipt(actor.Id, id, ct);
    }
    public Task<Guid> Request(Actor actor, OwnerWithdrawal command, CancellationToken ct)
    {
        Host(actor);
        if (!policy.Enabled) throw new RequestError("ثبت تسویه در این محیط غیرفعال است.",403);
        if (!command.Confirm || command.RequestId == Guid.Empty || command.BankId == Guid.Empty ||
            command.Stamp is not {Length:64} || command.Bookings is not {Length:>0 and <=500} ||
            command.Bookings.Distinct().Count()!=command.Bookings.Length || command.Bookings.Contains(Guid.Empty) ||
            !long.TryParse(command.AmountIrr, out var amount) || amount<=0 || amount.ToString()!=command.AmountIrr)
            throw new RequestError("مبلغ، حساب مقصد و رزروهای انتخابی را بررسی و تأیید کنید.");
        return store.RequestWithdrawal(actor, command, policy, clock.Today, ct);
    }
    public Task Cancel(Actor actor, OwnerCancellation command, CancellationToken ct)
    {
        Host(actor);
        if(!command.Confirm || command.Id==Guid.Empty || command.Revision<0)
            throw new RequestError("انصراف از تسویه را تأیید کنید.");
        return store.CancelWithdrawal(actor, command, ct);
    }
}
