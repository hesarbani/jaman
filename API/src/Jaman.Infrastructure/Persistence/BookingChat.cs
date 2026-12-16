using System.Data;
using System.Security.Cryptography;
using System.Text.Json;
using Jaman.Application.Stays;
using Jaman.Domain.Platform;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IBookingChatStore
{
    // Binding the key to both participants keeps earlier messages private if ownership changes.
    static Guid ChatKey(object value) => new(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(value)).AsSpan(0,16));
    sealed record Room(Guid BookingId, Guid StayId, string Title, DateOnly Arrival, DateOnly Departure,
        string Host, string Guest, string Partner, DateTime CreatedUtc)
    {
        public Guid Id => ChatKey(new { BookingId, Host, Guest });
    }
    static RequestError ChatDenied() => new("گفتگو فقط برای طرفین رزرو تأییدشده با پرداخت کامل در دسترس است.",404);

    IQueryable<Room> Rooms(Actor actor, Guid? requested)
    {
        var host = actor.Role == "host";
        // Require one settled attempt backed by one full capture, including on direct thread requests.
        var paid = MoneyRows(false).Where(x => x.Status=="paid" && x.AmountIrr>0 && !x.Mismatch &&
            x.Review!="open" && x.Review!="escalated" &&
            Set<PaymentTransactions>().Count(t=>t.PaymentId==x.PaymentId && t.Kind=="capture" && t.Status=="success")==1 &&
            !Set<Payments>().Any(p=>p.BookingId==x.BookingId && p.Id!=x.PaymentId &&
                (p.Status=="pending" || p.Status=="refunded")));
        return from b in Bookings
               join s in Stays on b.StayId equals s.Id
               join u in Set<Users>() on (host ? b.Guest : s.Owner) equals u.Id
               where (requested==null || b.Id==requested) && b.Status=="confirmed" && b.Guest!=s.Owner &&
                   (host ? s.Owner==actor.Id : b.Guest==actor.Id) && paid.Any(p=>p.BookingId==b.Id)
               select new Room(b.Id,s.Id,b.Title,b.Arrival,b.Departure,s.Owner,b.Guest,u.DisplayName,b.CreatedUtc);
    }
    async Task<Room> RequireRoom(Actor actor, Guid bookingId, CancellationToken ct) =>
        await Rooms(actor,bookingId).SingleOrDefaultAsync(ct) ?? throw ChatDenied();

    public async Task<object> Inbox(Actor actor, Guid? bookingId, CancellationToken ct)
    {
        var rooms = await Rooms(actor,bookingId).ToArrayAsync(ct);
        var ids = rooms.Select(r=>r.Id).ToArray();
        var messages = Set<Messages>();
        var previews = await Set<Participants>().Where(p=>p.UserId==actor.Id && ids.Contains(p.ConversationId))
            .Select(p=>new {
                p.ConversationId,
                Last=messages.Where(m=>m.ConversationId==p.ConversationId).OrderByDescending(m=>m.SentUtc)
                    .Select(m=>new { m.SentUtc, Text=m.Body.Substring(0,100) }).FirstOrDefault(),
                Unread=messages.Count(m=>m.ConversationId==p.ConversationId && m.SenderId!=actor.Id &&
                    (p.LastReadUtc==null || m.SentUtc>p.LastReadUtc))
            }).ToDictionaryAsync(x=>x.ConversationId,ct);
        return rooms.Select(r=>{
            var p=previews.GetValueOrDefault(r.Id);
            return new {r.BookingId,r.Title,r.Arrival,r.Departure,r.Partner,unread=p?.Unread??0,
                preview=p?.Last?.Text,atUtc=p?.Last?.SentUtc??r.CreatedUtc};
        }).OrderByDescending(x=>x.atUtc).ThenBy(x=>x.BookingId).ToArray();
    }

    public async Task<object> Thread(Actor actor, Guid bookingId, Guid? before, CancellationToken ct)
    {
        var room=await RequireRoom(actor,bookingId,ct);
        var rows=Set<Messages>().Where(m=>m.ConversationId==room.Id);
        if (before.HasValue)
        {
            var cutoff=await rows.Where(m=>m.Id==before).Select(m=>(DateTime?)m.SentUtc).SingleOrDefaultAsync(ct)
                ?? throw ChatDenied();
            rows=rows.Where(m=>m.SentUtc<cutoff);
        }
        var seen=await Set<Participants>().Where(p=>p.ConversationId==room.Id && p.UserId!=actor.Id)
            .Select(p=>p.LastReadUtc).SingleOrDefaultAsync(ct);
        var page=await rows.OrderByDescending(m=>m.SentUtc).Take(41)
            .Select(m=>new {m.Id,m.Body,m.SentUtc,mine=m.SenderId==actor.Id,seen=m.SenderId==actor.Id && m.SentUtc<=seen})
            .ToArrayAsync(ct);
        return new {room.BookingId,room.Partner,room.Title,room.Arrival,room.Departure,
            more=page.Length>40,items=page.Take(40).Reverse()};
    }

    public async Task<Guid> SendMessage(Actor actor, Guid bookingId, SendBookingMessage command, CancellationToken ct)
    {
        try
        {
            await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            var room=await RequireRoom(actor,bookingId,ct);
            var id=ChatKey(new {room.Id,command.RequestId,Sender=actor.Id});
            var old=await Set<Messages>().SingleOrDefaultAsync(m=>m.Id==id,ct);
            if(old!=null)
            {
                if(old.Body!=command.Body) throw new RequestError("شناسه پیام تکراری است.",409);
                return id;
            }
            var now=DateTime.UtcNow;
            var recent=Set<Messages>().Where(m=>m.ConversationId==room.Id);
            if(await recent.CountAsync(m=>m.SenderId==actor.Id && m.SentUtc>now.AddMinutes(-1),ct)>=30)
                throw new RequestError("تعداد پیام‌ها زیاد است. یک دقیقه دیگر تلاش کنید.",429);
            var last=await recent.MaxAsync(m=>(DateTime?)m.SentUtc,ct);
            if(last.HasValue && now<=last.Value) now=last.Value.AddMilliseconds(1);
            if(!await Set<Conversations>().AnyAsync(c=>c.Id==room.Id,ct))
            {
                Add(new Conversations {Id=room.Id,BookingId=bookingId,StayId=room.StayId,CreatedUtc=now});
                foreach(var user in new[]{room.Host,room.Guest})
                    Add(new Participants { ConversationId=room.Id,UserId=user });
            }
            Add(new Messages {Id=id,ConversationId=room.Id,SenderId=actor.Id,Body=command.Body,SentUtc=now});
            Add(new Notifications { UserId=actor.Role=="host"?room.Guest:room.Host,Kind="booking.message",
                Title="پیام جدید رزرو",Body="در بخش گفتگوها پیام تازه‌ای برای رزرو "+bookingId.ToString("N")[..8]+" دارید.",CreatedUtc=now });
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return id;
        }
        catch(Exception ex) when(WalletRace(ex))
        {
            throw new RequestError("ثبت هم‌زمان پیام‌ها انجام نشد. دوباره تلاش کنید.",409);
        }
    }

    public async Task MarkMessages(Actor actor, Guid bookingId, Guid messageId, CancellationToken ct)
    {
        var room=await RequireRoom(actor,bookingId,ct);
        var at=await Set<Messages>().Where(m=>m.ConversationId==room.Id && m.Id==messageId && m.SenderId!=actor.Id)
            .Select(m=>(DateTime?)m.SentUtc).SingleOrDefaultAsync(ct) ?? throw ChatDenied();
        await Set<Participants>().Where(p=>p.ConversationId==room.Id && p.UserId==actor.Id &&
            (p.LastReadUtc==null || p.LastReadUtc<at)).ExecuteUpdateAsync(b=>b.SetProperty(p=>p.LastReadUtc,at),ct);
    }
}
