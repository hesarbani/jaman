using Jaman.Domain;

namespace Jaman.Application.Stays;

public sealed record GuestConditionsQuery(Guid? StayId,Guid? BookingId,DateOnly? Arrival);
public sealed record CancellationBand(int HoursBefore,int RefundBps);
public sealed record CancellationTerms(string Name,int Revision,string Terms,CancellationBand[] Bands);
public sealed record GuestConditions(CancellationTerms? Policy,DateTime NowUtc,string? CheckInTehran,
    DateTime? ReferenceUtc,int? CurrentBps,long? EstimatedLimitIrr,long? RecordedLimitIrr,string State);

public static class CancellationMath
{
    public static DateTime Reference(DateOnly arrival,TimeOnly checkIn) =>
        TimeZoneInfo.ConvertTimeToUtc(arrival.ToDateTime(checkIn),TimeZoneInfo.FindSystemTimeZoneById("Asia/Tehran"));

    public static int? Hours(DateTime reference,DateTime now) =>
        reference<now?null:(int)((reference-now).Ticks/TimeSpan.TicksPerHour);

    public static long Limit(long total,int bps)=>(long)((decimal)total*bps/10000m);
}

public sealed class GuestConditionsHandler(IStayStore db,WorkspaceHandler clock,TimeProvider time,RequestPolicy settings)
{
    public async Task<GuestConditions> Handle(Actor a,GuestConditionsQuery q,CancellationToken ct)
    {
        if(a.Role!="guest")throw new RequestError("دسترسی ندارید",403);
        if(q.StayId.HasValue==q.BookingId.HasValue || (q.BookingId.HasValue && q.Arrival.HasValue))
            throw new RequestError("یک اقامتگاه یا یک رزرو را انتخاب کنید.");
        var day=q.Arrival;
        Guid? policyId;
        Reservation? booking=null;
        long? recorded=null;
        var state="listing";
        if(q.BookingId is Guid bid)
        {
            booking=await db.FindBooking(bid,ct);
            if(booking==null||booking.Guest!=a.Id)throw new RequestError("رزرو پیدا نشد",404);
            day=booking.Arrival;
            policyId=booking.PolicyId;
            state=booking.Status=="cancelled"?"cancelled":
                await db.HasVisit(bid,ct)?"entered":day<clock.Today?"past":"open";
            if(state=="cancelled")recorded=await db.RecordedLimit(bid,ct);
        }
        else
        {
            var stay=await db.GuestListing(q.StayId!.Value,ct)??throw new RequestError("اقامتگاه پیدا نشد",404);
            policyId=stay.PolicyId;
            if(day is {} date && (date<clock.Today||date>clock.Today.AddYears(2)))throw new RequestError("تاریخ ورود معتبر نیست.");
        }
        var terms=policyId is Guid id?await db.Terms(id,ct):null;
        var now=time.GetUtcNow().UtcDateTime;
        DateTime? reference=day is {} arrival && settings.CheckIn is {} checkIn ? CancellationMath.Reference(arrival,checkIn):null;
        int? bps=null;
        if(state is "open" or "listing" && terms!=null && terms.Bands.Length>0 && reference is {} start)
        {
            var hours=CancellationMath.Hours(start,now);
            bps=hours is int h ? terms.Bands.FirstOrDefault(x=>x.HoursBefore<=h)?.RefundBps??0 : 0;
        }
        long? estimate=booking!=null&&bps is int rate?CancellationMath.Limit(booking.TotalIrr,rate):null;
        return new(terms,now,settings.CheckIn?.ToString("HH:mm",System.Globalization.CultureInfo.InvariantCulture),
            reference,bps,estimate,recorded,state);
    }
}
