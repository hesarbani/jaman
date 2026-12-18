using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public record Actor(string Id, string Name, string Role)
{
    public string[] Permissions { get; init; } = [];
    public bool Can(string key) => Role=="admin" && Permissions.Contains(key);
}
public record WorkspaceQuery(Actor Actor);
public record Workspace(Actor Me, Stay[] Stays, Reservation[] Bookings, Ticket[] Tickets, Actor[] People, DateOnly Today,
    Guid[] Favorites, DailyRates[] DailyRates, SeasonRates[] SeasonRates, Notifications[] Notifications, Destination[]? Destinations=null,AmenityOption[]? Amenities=null,int UnreadNotifications=0,byte[]? HostAvatar=null,NightLimit[]? NightLimits=null,TravelDefaults? Travel=null);
public record StayCommand(string Title, string City, string Kind, string Description, int Capacity, long RateIrr, int Picture, Guid? Version, Guid? CityId=null, Guid? DistrictId=null,Guid[]? AmenityIds=null);
public record Decision(string Status, string Reason, Guid? Version);
public record BookingCommand(Guid StayId, DateOnly Arrival, DateOnly Departure, int Guests, Guid Version, long? ExpectedIrr = null,string? DiscountCode=null,long? ExpectedGrossIrr=null);
public record RateCommand(Guid Version, DateOnly Start, DateOnly? End, long? RateIrr, string? Occasion, int Priority = 0);

public class RequestError(string message, int code = 400) : Exception(message)
{
    public int Code => code;
    public int? RetryAfterSeconds { get; init; }
}

public interface IStayStore
{
    Task<Dictionary<DateOnly, NightMarket>> NightMarkets(Stay mine, DateOnly start, DateOnly end, CancellationToken ct);
    Task<NightLimit[]> Limits(Guid id, DateOnly start, DateOnly end, CancellationToken ct);
    Task<DateOnly[]> Occupied(Guid id, DateOnly start, DateOnly end, CancellationToken ct);
    void RemoveDaily(DailyRates row);
    Task AdvancePriceVersion(Stay stay, CancellationToken ct);
    void RemoveLimit(NightLimit row);
    Task<Workspace> Read(Actor a, DateOnly today, CancellationToken ct);
    Task<(DailyRates[] days, SeasonRates[] seasons)> Prices(Guid id, DateOnly start, DateOnly end, CancellationToken ct);
    Task Override(Guid id, RateCommand c, CancellationToken ct);
    Task<bool> AcceptingBookings(string id, CancellationToken ct);
    Task SetAmenities(Guid stayId,Guid[] ids,CancellationToken ct);
    Task SetDestination(Stay stay,Guid? city,Guid? district,string name,CancellationToken ct);
    Task<bool> LocationVisible(Guid id,CancellationToken ct);
    Task<Stay?> FindStay(Guid id, CancellationToken ct);
    Task<Reservation?> Previous(string guest, string key, CancellationToken ct);
    Task<Stay?> GuestListing(Guid id,CancellationToken ct);
    Task<CancellationTerms?> Terms(Guid id,CancellationToken ct);
    Task<long?> RecordedLimit(Guid bookingId,CancellationToken ct);
    Task<int> RefundBps(Guid policyId,int hoursBefore,CancellationToken ct);
    Task<bool> HasVisit(Guid id,CancellationToken ct);
    Task<Reservation?> FindBooking(Guid id, CancellationToken ct);
    Task<TicketEntry[]> Thread(Guid id, bool staff, int version, CancellationToken ct);
    Task<byte[]?> TicketFile(Guid id, Guid message, bool staff, CancellationToken ct);
    Task<int> TicketFiles(Guid id,string sender,CancellationToken ct);
    Task<Ticket?> FindTicket(Guid id, CancellationToken ct);
    Task Release(Guid bookingId, CancellationToken ct);
    void Insert<T>(T row) where T : class;
    Task Commit(CancellationToken ct);
}

public class WorkspaceHandler(IStayStore db, TimeProvider time)
{
    public DateOnly Today => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(
        time.GetUtcNow(), "Asia/Tehran").DateTime);
    public Task<Workspace> Handle(WorkspaceQuery query, CancellationToken ct) => db.Read(query.Actor, Today, ct);
}

public record RequestPolicy(TimeSpan Timeout,TimeOnly? CheckIn=null);
public partial class StayCommands(IStayStore db, WorkspaceHandler clock, TimeProvider time, RequestPolicy policy, CommissionHandler commissions,CampaignHandler campaigns)
{
    void Audit(Actor a, string action, Guid id, string reason = "") =>
        db.Insert(new AuditEntry(Guid.NewGuid(), a.Id, action, id, time.GetUtcNow().UtcDateTime, reason));
    static void Check(bool allowed, string message = "دسترسی ندارید", int status = 403)
    {
        if (!allowed) throw new RequestError(message, status);
    }
    static string Text(string? value, int max = 500)
    {
        Check(!string.IsNullOrWhiteSpace(value) && value.Trim().Length <= max, "متن واردشده معتبر نیست", 400);
        return value!.Trim();
    }
    async Task<Stay> Load(Guid id, CancellationToken ct) =>
        await db.FindStay(id, ct) ?? throw new RequestError("اقامتگاه پیدا نشد", 404);

    public async Task SetRate(Actor a, Guid id, RateCommand c, CancellationToken ct)
    {
        var stay = await Load(id, ct);
        Check(a.Role == "host" && stay.Owner == a.Id);
        Check(await db.AcceptingBookings(a.Id, ct), "برای میزبانی، احراز هویت و فعال بودن حساب لازم است", 403);
        Check(stay.Version == c.Version, "نسخهٔ اقامتگاه تغییر کرده است", 409);
        Check(c.Start >= clock.Today && c.Start < clock.Today.AddYears(2) &&
              (c.End == null || c.End > c.Start && c.End <= clock.Today.AddYears(2)), "بازهٔ قیمت معتبر نیست", 400);
        Check(c.RateIrr == null || c.RateIrr is >= 10 and <= 100000000000 && c.RateIrr % 10 == 0,
            "قیمت معتبر نیست", 400);
        if (c.End != null && c.RateIrr != null) Text(c.Occasion, 120);
        await db.Override(id, c, ct);
        await db.AdvancePriceVersion(stay, ct);
        Audit(a, "stay.rate", id, $"{c.Start:yyyy-MM-dd} {c.End:yyyy-MM-dd} {c.RateIrr}");
        await db.Commit(ct);
    }

    public async Task<Guid> Save(Actor a, Guid? id, StayCommand c, CancellationToken ct)
    {
        Check(a.Role == "host");
        Check(await db.AcceptingBookings(a.Id, ct), "برای میزبانی، احراز هویت و فعال بودن حساب لازم است", 403);
        Check(c.Capacity is >= 1 and <= 100 && c.RateIrr is >= 10 and <= 100000000000 &&
              c.RateIrr % 10 == 0 && c.Picture is >= 0 and < 4, "قیمت یا ظرفیت معتبر نیست", 400);
        var stay = id.HasValue ? await Load(id.Value, ct) : new Stay
        {
            Owner = a.Id,
            Title = "",
            City = "",
            Kind = "",
            Description = ""
        };
        Check(stay.Owner == a.Id);
        Check(id == null || stay.Version == c.Version, "اطلاعات تغییر کرده، صفحه را تازه کنید", 409);
        stay.Title = Text(c.Title, 90);
        await db.SetDestination(stay,c.CityId,c.DistrictId,Text(c.City,60),ct);
        stay.Kind = Text(c.Kind, 40);
        stay.Description = Text(c.Description, 1500);
        stay.RateIrr = c.RateIrr;
        stay.Capacity = c.Capacity;
        stay.Picture = c.Picture;
        stay.Version = Guid.NewGuid();
        stay.Status = "pending";
        stay.Reason = "";
        if (!id.HasValue) db.Insert(stay);
        if(c.AmenityIds!=null)await db.SetAmenities(stay.Id,c.AmenityIds,ct);
        Audit(a, id.HasValue ? "stay.updated" : "stay.created", stay.Id);
        await db.Commit(ct);
        return stay.Id;
    }

    public async Task Review(Actor a, Guid id, Decision c, CancellationToken ct)
    {
        Check(a.Can("stays.review"));
        var stay = await Load(id, ct);
        Check(c.Status!="published" || await db.LocationVisible(stay.Id,ct),"مقصد غیرفعال است",409);
        Check(stay.Version == c.Version && c.Status is "published" or "rejected" && stay.Status != c.Status,
              "وضعیت اقامتگاه تغییر کرده است", 409);
        stay.Status = c.Status;
        stay.Reason = Text(c.Reason);
        Audit(a, "stay." + c.Status, stay.Id, stay.Reason);
        stay.Version = Guid.NewGuid();
        await db.Commit(ct);
    }

    public async Task<Guid?> Replay(Actor a, BookingCommand c, string key, CancellationToken ct)
    {
        Check(a.Role == "guest");
        Check(key.Length is >= 16 and <= 80 && key.All(x => char.IsAsciiLetterOrDigit(x) || x == '-'),
            "شناسه درخواست معتبر نیست", 400);
        var previous = await db.Previous(a.Id, key, ct);
        if (previous == null) return null;
        Check(previous.StayId == c.StayId && previous.Arrival == c.Arrival && previous.Departure == c.Departure &&
            previous.Guests == c.Guests && previous.ListingVersion == c.Version, "شناسه درخواست قبلاً استفاده شده است", 409);
        Check(c.ExpectedIrr==null||c.ExpectedIrr==previous.TotalIrr,"مبلغ درخواست قبلی متفاوت است",409);
        await campaigns.CheckReplay(previous.Id,c.DiscountCode,ct);
        return previous.Id;
    }

    public static (long Price,string Source) Nightly(Stay stay,DateOnly day,IEnumerable<DailyRates> daily,IEnumerable<SeasonRates> seasons)
    {
        if(daily.FirstOrDefault(x=>x.Night==day) is {} rate)return (rate.RateIrr,"daily");
        if(seasons.FirstOrDefault(x=>x.StartsOn<=day&&day<x.EndsOn) is {} season)return (season.RateIrr,"season");
        return (stay.RateIrr,"base");
    }

    async Task<(Stay stay,Reservation booking,BookingQuote quote,CouponMatch? discount)> Price(Actor a,BookingCommand c,string? key,CancellationToken ct)
    {
        Check(a.Role == "guest");
        var stay = await Load(c.StayId, ct);
        Check(await db.AcceptingBookings(stay.Owner, ct), "این اقامتگاه فعلاً رزرو نمی‌پذیرد", 409);
        Check(await db.LocationVisible(stay.Id,ct),"مقصد غیرفعال است",409);
        Check(stay.Status == "published" && stay.Version == c.Version, "مشخصات اقامتگاه تغییر کرده است", 409);
        var nights = c.Departure.DayNumber - c.Arrival.DayNumber;
        Check(nights is > 0 and <= 90 && c.Arrival >= clock.Today && c.Departure <= clock.Today.AddYears(2)
            && c.Guests >= 1 && c.Guests <= stay.Capacity, "تاریخ یا ظرفیت معتبر نیست", 400);
        var limits = await db.Limits(stay.Id, c.Arrival, c.Departure, ct);
        Check(!limits.Any(x => x.BlockReason != null || x.Capacity < c.Guests),
            "در این بازه یک یا چند شب مسدود است یا ظرفیت کافی ندارد.", 409);
        Check((await db.Occupied(stay.Id, c.Arrival, c.Departure, ct)).Length == 0,
            "این بازه قبلاً رزرو شده است.", 409);
        var booking = new Reservation
        {
            RequestKey = key,
            ListingVersion = c.Version,
            CreatedUtc = time.GetUtcNow().UtcDateTime,
            StayId = stay.Id,
            Guest = a.Id,
            Title = stay.Title,
            Guests = c.Guests,
            Arrival = c.Arrival,
            Departure = c.Departure,
            PolicyId = stay.PolicyId
        };
        var charges=new List<BookingCharges>();
        var rates = await db.Prices(stay.Id, c.Arrival, c.Departure, ct);
        for (var day = c.Arrival; day < c.Departure; day = day.AddDays(1))
        {
            var (price,source)=Nightly(stay,day,rates.days,rates.seasons);
            booking.TotalIrr = checked(booking.TotalIrr + price);
            charges.Add(new BookingCharges { BookingId = booking.Id, Night = day, RateIrr = price,
                Source = source });
        }
        var gross=booking.TotalIrr;
        var code=CampaignHandler.Normalize(c.DiscountCode);
        var discount=code==null?null:await campaigns.Apply(code,a.Id,stay.Id,nights,gross,booking.CreatedUtc,ct);
        booking.TotalIrr-=discount?.AmountIrr??0;
        return (stay,booking,new(gross,discount?.AmountIrr??0,booking.TotalIrr,booking.PolicyId,charges.ToArray(),code,discount?.Details),discount);
    }

    public async Task<BookingQuote> Quote(Actor a,BookingCommand c,CancellationToken ct)=>
        (await Price(a,c,null,ct)).quote;

    public async Task<Guid> Book(Actor a, BookingCommand c, string key, CancellationToken ct)
    {
        var (stay,booking,quote,discount)=await Price(a,c,key,ct);
        var nights=quote.Charges.Length;
        Check((c.ExpectedGrossIrr==null||c.ExpectedGrossIrr==quote.GrossIrr)&&(discount==null||c.ExpectedIrr!=null)&&booking.TotalIrr == (c.ExpectedIrr ?? stay.RateIrr * nights), "قیمت تغییر کرده، مبلغ جدید را بررسی کنید", 409);
        db.Insert(booking);
        foreach(var charge in quote.Charges)db.Insert(charge);
        if(discount!=null)db.Insert(new Redemptions{DiscountId=discount.DiscountId,BookingId=booking.Id,
            AmountIrr=discount.AmountIrr,CreatedUtc=booking.CreatedUtc});
        var allocation=await commissions.Snapshot(stay,booking,ct);
        if(allocation!=null)db.Insert(allocation);
        Notify(stay.Owner, "booking.requested", stay.Title);
        Audit(a, "booking.requested", booking.Id);
        // Each listing is an exclusive unit. A guest may occupy other units on these same nights.
        for (var night = c.Arrival; night < c.Departure; night = night.AddDays(1))
            db.Insert(new OccupiedNight(stay.Id, night, booking.Id));
        await db.Commit(ct);
        return booking.Id;
    }

    void Notify(string user, string kind, string body) => db.Insert(new Notifications {
        UserId = user, Kind = kind, Title = "جامان", Body = body, CreatedUtc = time.GetUtcNow().UtcDateTime });

    public Task Decide(Actor a, Guid id, Decision c, CancellationToken ct) => DecideCore(a,id,c,null,ct);
    internal Task ConfirmForTeam(Actor a, Guid stayId, Guid id, CancellationToken ct) =>
        DecideCore(a,id,new Decision("confirmed","",null),stayId,ct);
    async Task DecideCore(Actor a, Guid id, Decision c, Guid? delegatedStay, CancellationToken ct)
    {
        var b = await db.FindBooking(id, ct) ?? throw new RequestError("رزرو پیدا نشد", 404);
        if(delegatedStay.HasValue && b.StayId!=delegatedStay) throw new RequestError("رزرو خارج از محدوده است.",403);
        var host = a.Role == "host" && (delegatedStay==b.StayId || (await Load(b.StayId, ct)).Owner == a.Id);
        var guest = a.Role == "guest" && b.Guest == a.Id;
        Check(host || guest || a.Can("bookings.manage"));
        Check(b.Status != "cancelled" && b.Arrival >= clock.Today, "امکان تغییر این رزرو وجود ندارد", 409);
        if (c.Status == "confirmed")
        {
            Check(host && b.Status == "requested");
            Check(b.CreatedUtc > time.GetUtcNow().UtcDateTime - policy.Timeout, "مهلت تأیید گذشته است", 409);
        }
        else
        {
            Check(c.Status == "cancelled", "وضعیت نامعتبر است", 400);
            Check(!await db.HasVisit(b.Id,ct),"پس از ثبت ورود، امکان لغو رزرو وجود ندارد.",409);
            b.Reason = Text(c.Reason);
            var now=time.GetUtcNow().UtcDateTime;
            long refundable=0;
            // Only guest cancellations use the policy version attached to the booking.
            if(guest && b.PolicyId is {} policyId && policy.CheckIn is {} checkIn)
            {
                var arrival=CancellationMath.Reference(b.Arrival,checkIn);
                if(CancellationMath.Hours(arrival,now) is int hours)
                    refundable=CancellationMath.Limit(b.TotalIrr,await db.RefundBps(policyId,hours,ct));
            }
            db.Insert(new Cancellations { BookingId = id, ActorId = a.Id, Reason = b.Reason, CreatedUtc = now, RefundIrr=refundable });
            await db.Release(id, ct);
        }
        b.Status = c.Status;
        Notify(guest ? (await Load(b.StayId, ct)).Owner : b.Guest, "booking." + b.Status, b.Title);
        Audit(a, "booking." + b.Status, b.Id, b.Reason);
        await db.Commit(ct);
    }

}
