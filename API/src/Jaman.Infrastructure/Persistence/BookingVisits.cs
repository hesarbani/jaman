using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IVisitStore
{
    static void ConfigureVisits(ModelBuilder model)
    {
        model.Entity<BookingVisit>(b=>{
            b.ToTable("BookingVisits",t=>t.HasCheckConstraint("CK_BookingVisits",
                "[Headcount]>0 AND (([ExitedUtc] IS NULL AND [ExitedBy] IS NULL AND [ExitNote] IS NULL) OR ([ExitedUtc] IS NOT NULL AND [ExitedBy] IS NOT NULL AND [ExitedUtc]>=[EnteredUtc]))"));
            b.HasKey(x=>x.BookingId);
            b.HasOne<Reservation>().WithMany().HasForeignKey(x=>new{x.BookingId,x.StayId})
                .HasPrincipalKey(x=>new{x.Id,x.StayId}).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.EnteredBy).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.ExitedBy).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.EntryNote).HasMaxLength(500);
            b.Property(x=>x.ExitNote).HasMaxLength(500);
            b.Property(x=>x.ExitedUtc).IsConcurrencyToken();
            b.HasIndex(x=>x.StayId).IsUnique().HasFilter("[ExitedUtc] IS NULL");
        });
    }

    IQueryable<Guid> PaidVisits()=>MoneyRows(false).Where(x=>x.Status=="paid" && x.AmountIrr>0 && !x.Mismatch).Select(x=>x.BookingId);
    public Task<bool> HasVisit(Guid id,CancellationToken ct)=>Set<BookingVisit>().AnyAsync(v=>v.BookingId==id,ct);

    public async Task<object> Visits(Actor actor,VisitFilter filter,DateOnly today,CancellationToken ct)
    {
        const int size=12;
        var query=from b in Bookings.AsNoTracking()
            join s in Stays on b.StayId equals s.Id
            join u in Set<Users>() on b.Guest equals u.Id
            join record in Set<BookingVisit>() on b.Id equals record.BookingId into records
            from v in records.DefaultIfEmpty()
            where s.Owner==actor.Id && b.Status=="confirmed"
            select new {b,s,v,u.DisplayName};
        if(filter.BookingId is Guid booking) query=query.Where(x=>x.b.Id==booking);
        if(filter.StayId is Guid stay) query=query.Where(x=>x.b.StayId==stay);
        if(!string.IsNullOrWhiteSpace(filter.Q))
        {
            var term=filter.Q.Trim();
            var code=term.ToLowerInvariant();
            query=query.Where(x=>x.s.Title.Contains(term)||x.DisplayName.Contains(term)||x.b.Id.ToString().ToLower().Contains(code));
        }
        var arrivals=await query.CountAsync(x=>x.v==null && x.b.Arrival<=today && today<x.b.Departure,ct);
        var inside=await query.CountAsync(x=>x.v!=null && x.v.ExitedUtc==null,ct);
        var departures=await query.CountAsync(x=>x.v!=null && x.v.ExitedUtc==null && x.b.Departure<=today,ct);
        query=filter.State switch
        {
            "arrivals"=>query.Where(x=>x.v==null && x.b.Arrival<=today && today<x.b.Departure),
            "inside"=>query.Where(x=>x.v!=null && x.v.ExitedUtc==null),
            "departures"=>query.Where(x=>x.v!=null && x.v.ExitedUtc==null && x.b.Departure<=today),
            "upcoming"=>query.Where(x=>x.v==null && x.b.Arrival>today),
            "finished"=>query.Where(x=>x.v!=null && x.v.ExitedUtc!=null),
            "missed"=>query.Where(x=>x.v==null && x.b.Departure<=today),
            _=>query
        };
        var total=await query.CountAsync(ct);
        if(filter.BookingId!=null && total==0) throw new RequestError("رزرو تأییدشده یافت نشد.",404);
        var page=Math.Min(filter.Page,Math.Max(1,(total+size-1)/size));
        var entries=await query.OrderBy(x=>x.v!=null && x.v.ExitedUtc==null?0:x.v==null && x.b.Departure>today?1:2)
            .ThenBy(x=>x.v==null && x.b.Departure>today?x.b.Arrival:today)
            .ThenByDescending(x=>x.b.Departure).ThenBy(x=>x.b.Id)
            .Skip((page-1)*size).Take(size)
            .Select(x=>new{x.b.Id,x.b.StayId,x.s.Title,x.s.City,x.s.HouseRules,x.b.Arrival,x.b.Departure,x.b.Guests,x.DisplayName,x.v})
            .ToArrayAsync(ct);
        var ids=entries.Select(x=>x.Id).ToArray();
        var stays=entries.Select(x=>x.StayId).Distinct().ToArray();
        var paid=await PaidVisits().Where(id=>ids.Contains(id)).ToArrayAsync(ct);
        var occupied=await Set<BookingVisit>().Where(v=>stays.Contains(v.StayId)&&v.ExitedUtc==null).Select(x=>x.StayId).ToArrayAsync(ct);
        var items=entries.Select(x=>new{x.Id,x.StayId,x.Title,x.City,x.Arrival,x.Departure,x.Guests,x.DisplayName,
            arrivalTime=x.HouseRules?.Arrival,departureTime=x.HouseRules?.Departure,paid=paid.Contains(x.Id),
            blocked=x.v==null && occupied.Contains(x.StayId),headcount=x.v?.Headcount,enteredUtc=x.v?.EnteredUtc,exitedUtc=x.v?.ExitedUtc,entryNote=x.v?.EntryNote,exitNote=x.v?.ExitNote});
        return new{items,arrivals,inside,departures,total,page,size,today};
    }

    public async Task RecordVisit(Actor actor,VisitChange change,DateOnly today,DateTime now,CancellationToken ct)
    {
        var b=await (from booking in Bookings join s in Stays on booking.StayId equals s.Id
            where booking.Id==change.BookingId && s.Owner==actor.Id select booking).SingleOrDefaultAsync(ct)
            ?? throw new RequestError("رزرو یافت نشد.",404);
        if(b.Status!="confirmed")throw new RequestError("رزرو تأییدشده نیست.",409);
        var visit=await Set<BookingVisit>().SingleOrDefaultAsync(v=>v.BookingId==b.Id,ct);
        var entering=change.Action=="enter";
        if(entering)
        {
            if(visit!=null || today<b.Arrival || today>=b.Departure)
                throw new RequestError("ورود تنها یک بار و در بازه اقامت مجاز است.",409);
            if(change.Headcount>b.Guests)throw new RequestError("تعداد افراد از تعداد رزروشده بیشتر است.");
            if(!await PaidVisits().AnyAsync(id=>id==b.Id,ct))throw new RequestError("پرداخت کامل این رزرو تأیید نشده است.",409);
            if(await Set<BookingVisit>().AnyAsync(v=>v.StayId==b.StayId && v.ExitedUtc==null,ct))
                throw new RequestError("ابتدا خروج مسافر قبلی را ثبت کنید.",409);
            Add(new BookingVisit{BookingId=b.Id,StayId=b.StayId,Headcount=change.Headcount!.Value,
                EnteredUtc=now,EnteredBy=actor.Id,EntryNote=change.Note});
        }
        else
        {
            if(visit==null || visit.ExitedUtc!=null || now<visit.EnteredUtc)
                throw new RequestError("خروج فقط برای مسافر حاضر امکان‌پذیر است.",409);
            if(today<b.Departure && change.Note==null)throw new RequestError("دلیل خروج زودهنگام را بنویسید.");
            visit.ExitedUtc=now;
            visit.ExitedBy=actor.Id;
            visit.ExitNote=change.Note;
        }
        var action=entering?"booking.checkin":"booking.checkout";
        Add(new AuditEntry(Guid.NewGuid(),actor.Id,action,b.Id,now,""){Revision=entering?1:2,Target=b.Title});
        Add(new Notifications{UserId=b.Guest,Kind=action,Title=entering?"ثبت ورود":"ثبت خروج",
            Body=(entering?"ورود":"خروج")+" شما در اقامتگاه "+b.Title+" ثبت شد.",CreatedUtc=now});
        await SaveChangesAsync(ct);
    }
}
