using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.EntityFrameworkCore;
using Microsoft.Data.SqlClient;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IStayStore
{
    public DbSet<Stay> Stays => Set<Stay>();
    public DbSet<Reservation> Bookings => Set<Reservation>();
    public DbSet<OccupiedNight> Nights => Set<OccupiedNight>();
    public DbSet<Ticket> Tickets => Set<Ticket>();

    public Task<NightLimit[]> Limits(Guid id, DateOnly start, DateOnly end, CancellationToken ct) =>
        Set<NightLimit>().Where(x => x.StayId == id && x.Night >= start && x.Night < end).ToArrayAsync(ct);
    public Task<DateOnly[]> Occupied(Guid id, DateOnly start, DateOnly end, CancellationToken ct) =>
        Nights.Where(x => x.StayId == id && x.Night >= start && x.Night < end).Select(x => x.Night).ToArrayAsync(ct);
    public void RemoveDaily(DailyRates row) => Remove(row);
    public async Task AdvancePriceVersion(Stay stay, CancellationToken ct)
    {
        // Nightly overrides live outside the listing draft. Keep its content editable.
        var draft = await Set<ListingPlan>().SingleOrDefaultAsync(p => p.StayId == stay.Id &&
            !p.Submitted && p.OwnerId == stay.Owner && p.OriginalVersion == stay.Version, ct);
        stay.Version = Guid.NewGuid();
        if (draft != null) draft.OriginalVersion = stay.Version;
    }
    public void RemoveLimit(NightLimit row) => Remove(row);

    public async Task<Workspace> Read(Actor a, DateOnly today, CancellationToken ct)
    {
        var review = a.Can("stays.review");
        var finance = a.Can("bookings.read");
        var support = a.Can("tickets.reply");
        var stays = Stays.AsNoTracking().Where(x => review ||
            (a.Role == "host" && x.Owner == a.Id) ||
            (a.Role == "guest" && AvailableStays.Any(s=>s.Id==x.Id)));
        var bookings = Bookings.AsNoTracking().Where(x => finance ||
            (a.Role == "host" && Stays.Any(p => p.Id == x.StayId && p.Owner == a.Id)) ||
            (a.Role == "guest" && x.Guest == a.Id));
        var listings=await stays.OrderBy(x=>x.Title).ToArrayAsync(ct);
        await LoadRatings(listings,ct);
        await LoadPlans(stays,listings,a,ct);
        var destinations=a.Role=="host"?await Choices(true,ct):null;
        if(listings.Any(x=>x.CityId!=null))
        {
            var names=(await Choices(false,ct)).ToDictionary(x=>x.Id);
            foreach(var s in listings)
                if(s.CityId is Guid id&&names.TryGetValue(id,out var city))
                {
                    s.Province=city.Province;
                    s.District=city.Districts.FirstOrDefault(d=>d.Id==s.DistrictId)?.Name;
                }
        }
        var reservations=await bookings.OrderByDescending(x=>x.CreatedUtc).ToArrayAsync(ct);
        var savings=await Set<Redemptions>().Where(r=>bookings.Any(b=>b.Id==r.BookingId))
            .ToDictionaryAsync(r=>r.BookingId,r=>r.AmountIrr,ct);
        var visits=await Set<BookingVisit>().Where(v=>bookings.Any(b=>b.Id==v.BookingId))
            .Select(v=>new{v.BookingId,v.EnteredUtc,v.ExitedUtc}).ToDictionaryAsync(v=>v.BookingId,ct);
        foreach(var b in reservations)
        {
            b.DiscountIrr=savings.GetValueOrDefault(b.Id);
            if(!visits.TryGetValue(b.Id,out var v))continue;
            b.EnteredUtc=v.EnteredUtc;
            b.ExitedUtc=v.ExitedUtc;
        }
        var tickets=await Tickets.AsNoTracking().Where(x => support || (a.Role != "admin" && x.Sender == a.Id))
            .OrderByDescending(x=>x.UpdatedUtc??x.CreatedUtc).ToArrayAsync(ct);
        if(!support)foreach(var ticket in tickets)ticket.AssigneeId=null;
        return new(a,listings,reservations,tickets, [], today,
            await Set<Favorites>().Where(f => f.UserId == a.Id).Select(f => f.StayId).ToArrayAsync(ct),
            await Set<DailyRates>().AsNoTracking().Where(r => stays.Any(s => s.Id == r.StayId) && r.Night >= today).ToArrayAsync(ct),
            await Set<SeasonRates>().AsNoTracking().Where(r => stays.Any(s => s.Id == r.StayId) && r.EndsOn > today)
                .OrderByDescending(r => r.Priority).ThenBy(r => r.Id).ToArrayAsync(ct),
            await Set<Notifications>().AsNoTracking().Where(n => n.UserId == a.Id)
                .OrderByDescending(n => n.CreatedUtc).Take(100).ToArrayAsync(ct),destinations,
            review||a.Role is "guest" or "host"?await LoadAmenities(stays,listings,ct):null,
            await Set<Notifications>().CountAsync(n=>n.UserId==a.Id&&n.ReadUtc==null,ct),
            a.Role=="host"?await Set<HostProfiles>().Where(x=>x.UserId==a.Id).Select(x=>x.Avatar).SingleOrDefaultAsync(ct):null,
            a.Role=="host"?await Set<NightLimit>().AsNoTracking()
                .Where(x=>x.Night>=today && stays.Any(s=>s.Id==x.StayId)).ToArrayAsync(ct):null,
            a.Role=="guest"?await TravelFor(a.Id,ct):null);
    }

    public async Task<(DailyRates[] days, SeasonRates[] seasons)> Prices(Guid id, DateOnly start, DateOnly end, CancellationToken ct) =>
        (await Set<DailyRates>().Where(x => x.StayId == id && x.Night >= start && x.Night < end).ToArrayAsync(ct),
         await Set<SeasonRates>().Where(x => x.StayId == id && x.StartsOn < end && x.EndsOn > start)
            .OrderByDescending(x => x.Priority).ThenBy(x => x.Id).ToArrayAsync(ct));

    public async Task Override(Guid id, RateCommand c, CancellationToken ct)
    {
        if (c.End is DateOnly end)
        {
            var set = Set<SeasonRates>();
            var rate = await set.FirstOrDefaultAsync(r => r.StayId == id && r.StartsOn == c.Start && r.EndsOn == end && r.Priority == c.Priority, ct);
            if (c.RateIrr == null) { if (rate != null) set.Remove(rate); return; }
            if (rate == null)
            {
                rate = new SeasonRates { StayId = id, StartsOn = c.Start, EndsOn = end, Priority = c.Priority, Occasion = c.Occasion! };
                set.Add(rate);
            }
            rate.Occasion = c.Occasion!.Trim();
            rate.RateIrr = c.RateIrr.Value;
        }
        else
        {
            var set = Set<DailyRates>();
            var rate = await set.FindAsync([id, c.Start], ct);
            if (c.RateIrr == null) { if (rate != null) set.Remove(rate); return; }
            if (rate == null) set.Add(new DailyRates { StayId = id, Night = c.Start, RateIrr = c.RateIrr.Value });
            else rate.RateIrr = c.RateIrr.Value;
        }
    }

    public Task<Reservation?> Previous(string guest, string key, CancellationToken ct) =>
        Bookings.AsNoTracking().SingleOrDefaultAsync(b => b.Guest == guest && b.RequestKey == key, ct);

    public Task<Stay?> FindStay(Guid id, CancellationToken ct) => Stays.FindAsync([id], ct).AsTask();
    public Task<Stay?> GuestListing(Guid id,CancellationToken ct) =>
        AvailableStays.AsNoTracking().SingleOrDefaultAsync(s=>s.Id==id,ct);
    public Task<long?> RecordedLimit(Guid bookingId,CancellationToken ct) =>
        Set<Cancellations>().Where(x=>x.BookingId==bookingId).Select(x=>(long?)x.RefundIrr).SingleOrDefaultAsync(ct);
    public async Task<CancellationTerms?> Terms(Guid id,CancellationToken ct)
    {
        var p=await Set<CancellationPolicies>().AsNoTracking().SingleOrDefaultAsync(x=>x.Id==id,ct);
        if(p==null)return null;
        var bands=await Set<CancellationRules>().Where(x=>x.PolicyId==id).OrderByDescending(x=>x.HoursBefore)
            .Select(x=>new CancellationBand(x.HoursBefore,x.RefundBps)).ToArrayAsync(ct);
        return new(p.Name,p.Revision,p.Terms,bands);
    }
    public Task<int> RefundBps(Guid policyId,int hoursBefore,CancellationToken ct) =>
        Set<CancellationRules>().Where(x=>x.PolicyId==policyId && x.HoursBefore<=hoursBefore)
            .OrderByDescending(x=>x.HoursBefore).Select(x=>x.RefundBps).FirstOrDefaultAsync(ct);
    public Task<Reservation?> FindBooking(Guid id, CancellationToken ct) => Bookings.FindAsync([id], ct).AsTask();
    IQueryable<TicketMessages> VisibleMessages(Guid id,bool staff)=>Set<TicketMessages>().AsNoTracking()
        .Where(m=>m.TicketId==id&&(staff||m.Action=="open"||m.Action=="reply"||m.Action=="follow"||m.Action=="close"||m.Action=="reopen"));
    public Task<TicketEntry[]> Thread(Guid id,bool staff,int version,CancellationToken ct)=>
        VisibleMessages(id,staff).Where(m=>m.Revision==null||m.Revision<=version)
            .OrderBy(m=>m.Revision??0).ThenBy(m=>m.SentUtc).ThenBy(m=>m.Id)
            .Select(m=>new TicketEntry(m.Id,m.Action,m.Body,staff?m.SenderId:null,m.Detail,m.SentUtc,m.Attachment!=null))
            .ToArrayAsync(ct);
    public Task<byte[]?> TicketFile(Guid id,Guid message,bool staff,CancellationToken ct)=>
        VisibleMessages(id,staff).Where(m=>m.Id==message).Select(m=>m.Attachment).SingleOrDefaultAsync(ct);
    public Task<int> TicketFiles(Guid id,string sender,CancellationToken ct)=>
        Set<TicketMessages>().CountAsync(m=>m.TicketId==id&&m.SenderId==sender&&m.Attachment!=null,ct);
    public Task<Ticket?> FindTicket(Guid id, CancellationToken ct) => Tickets.FindAsync([id], ct).AsTask();
    public void Insert<T>(T row) where T : class => Add(row);
    public async Task Release(Guid bookingId, CancellationToken ct) =>
        Nights.RemoveRange(await Nights.Where(x => x.ReservationId == bookingId).ToArrayAsync(ct));
    public async Task Commit(CancellationToken ct)
    {
        try { await SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { throw new RequestError("اطلاعات تغییر کرده، صفحه را تازه کنید", 409); }
        catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 2601 or 2627 } ||
            (Database.ProviderName == "Microsoft.EntityFrameworkCore.Sqlite" &&
             e.InnerException?.Message.Contains("UNIQUE constraint failed") == true))
        { throw new RequestError(ChangeTracker.Entries<Ticket>().Any()?"تیکت تغییر کرده است. صفحه را تازه کنید":"این اقامتگاه در تاریخ انتخابی رزرو شده است", 409); }
    }
}
