using System.Text.Json.Serialization;

namespace Jaman.Application.Stays;

public record VisitFilter(Guid? BookingId,Guid? StayId,string? State,string? Q,int Page);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record VisitChange(Guid BookingId,string Action,int? Headcount,string? Note,bool Confirm);
public interface IVisitStore
{
    Task<object> Visits(Actor actor,VisitFilter filter,DateOnly today,CancellationToken ct);
    Task RecordVisit(Actor actor,VisitChange change,DateOnly today,DateTime now,CancellationToken ct);
}

public sealed class VisitHandler(IVisitStore store,TimeProvider time)
{
    static DateOnly Today(DateTime now)=>DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(now,"Asia/Tehran"));
    static void Check(Actor actor)
    {
        if(actor.Role!="host")throw new RequestError("فقط مالک اقامتگاه مجاز است.",403);
    }
    public Task<object> List(Actor actor,VisitFilter filter,CancellationToken ct)
    {
        Check(actor);
        if(filter.Page is <1 or >1000000 || filter.State is not (null or "arrivals" or "inside" or "departures" or "upcoming" or "finished" or "missed") ||
            filter.Q?.Length>100)throw new RequestError("فیلتر معتبر نیست.");
        return store.Visits(actor,filter,Today(time.GetUtcNow().UtcDateTime),ct);
    }
    public Task Apply(Actor actor,VisitChange change,CancellationToken ct)
    {
        Check(actor);
        var note=change.Note?.Trim();
        if(!change.Confirm || change.BookingId==Guid.Empty || change.Action is not ("enter" or "exit") ||
            (change.Action=="enter"?change.Headcount is null or <1:change.Headcount!=null) || note?.Length>500)
            throw new RequestError("اطلاعات ورود یا خروج را بررسی و تأیید کنید.");
        var now=time.GetUtcNow().UtcDateTime;
        return store.RecordVisit(actor,change with { Note=string.IsNullOrEmpty(note)?null:note },Today(now),now,ct);
    }
}
