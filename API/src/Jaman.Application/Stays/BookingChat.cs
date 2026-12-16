using System.Text.Json.Serialization;

namespace Jaman.Application.Stays;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record SendBookingMessage(Guid RequestId, string Body);
public record ReadBookingMessages(Guid MessageId);

public interface IBookingChatStore
{
    Task<object> Inbox(Actor actor, Guid? bookingId, CancellationToken ct);
    Task<object> Thread(Actor actor, Guid bookingId, Guid? before, CancellationToken ct);
    Task<Guid> SendMessage(Actor actor, Guid bookingId, SendBookingMessage command, CancellationToken ct);
    Task MarkMessages(Actor actor, Guid bookingId, Guid messageId, CancellationToken ct);
}

public sealed class BookingChatHandler(IBookingChatStore store)
{
    static Actor Check(Actor actor)
    {
        if (actor.Role is not ("host" or "guest")) throw new RequestError("اجازه دسترسی به گفتگو را ندارید.",403);
        return actor;
    }
    public Task<object> List(Actor actor, Guid? bookingId, CancellationToken ct) =>
        store.Inbox(Check(actor),bookingId,ct);
    public Task<object> Messages(Actor actor, Guid bookingId, Guid? before, CancellationToken ct) =>
        store.Thread(Check(actor),bookingId,before,ct);
    public Task<Guid> Send(Actor actor, Guid bookingId, SendBookingMessage command, CancellationToken ct)
    {
        Check(actor);
        var body = command.Body?.Trim();
        if (command.RequestId == Guid.Empty || string.IsNullOrWhiteSpace(body) || body.Length > 2000 ||
            body.Any(c => char.IsControl(c) && c is not ('\n' or '\r' or '\t')))
            throw new RequestError("متن پیام باید بین ۱ تا ۲۰۰۰ نویسه باشد.");
        return store.SendMessage(actor,bookingId,command with { Body=body },ct);
    }
    public Task Read(Actor actor, Guid bookingId, ReadBookingMessages command, CancellationToken ct) =>
        store.MarkMessages(Check(actor),bookingId,command.MessageId,ct);
}
