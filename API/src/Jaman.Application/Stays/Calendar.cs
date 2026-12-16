using Jaman.Domain;

namespace Jaman.Application.Stays;

public record CalendarDay(DateOnly Night, Guid? Revision);
public record CalendarChange(Guid StayId, Guid Version, CalendarDay[] Days, string Action, int? Capacity, string? Reason);

public partial class StayCommands
{
    public Task<int> ChangeCalendar(Actor actor, CalendarChange change, CancellationToken ct) =>
        ApplyCalendar(actor,change,false,ct);
    internal Task<int> CalendarForTeam(Actor actor, CalendarChange change, CancellationToken ct) =>
        ApplyCalendar(actor,change,true,ct);
    async Task<int> ApplyCalendar(Actor actor, CalendarChange change, bool delegated, CancellationToken ct)
    {
        Check(actor.Role == "host");
        var stay = await Load(change.StayId, ct);
        Check(delegated || stay.Owner == actor.Id, "اقامتگاه پیدا نشد", 404);
        Check(stay.Version == change.Version, "مشخصات ملک تغییر کرده است. تقویم را تازه کنید.", 409);
        var today = clock.Today;
        Check(change.Days is { Length: > 0 and <= 731 } &&
              change.Days.All(d => d != null && d.Night >= today && d.Night < today.AddYears(2)) &&
              change.Days.DistinctBy(d => d.Night).Count() == change.Days.Length,
              "شب‌های انتخاب‌شده معتبر نیستند.", 400);
        Check(change.Action is "block" or "open" or "capacity" or "default" or "reset",
              "عملیات انتخاب‌شده معتبر نیست.", 400);
        if (change.Action == "capacity")
            Check(change.Capacity is >= 1 && change.Capacity <= stay.Capacity, "ظرفیت از سقف ملک بیشتر است یا معتبر نیست.", 400);
        var reason = change.Action == "block" ? Text(change.Reason, 200) : null;
        var days = change.Days.OrderBy(d => d.Night).ToArray();
        var end = days[^1].Night.AddDays(1);
        var rows = (await db.Limits(stay.Id, days[0].Night, end, ct)).ToDictionary(x => x.Night);
        var occupied = (await db.Occupied(stay.Id, days[0].Night, end, ct)).ToHashSet();
        Check(!days.Any(d => occupied.Contains(d.Night)), "بازه شامل رزرو قطعی یا در انتظار است. هیچ تغییری اعمال نشد.", 409);
        int count = 0;
        foreach (var day in days)
        {
            rows.TryGetValue(day.Night, out var current);
            Check(current?.Revision == day.Revision, "تقویم تغییر کرده است. صفحه را تازه کنید.", 409);
            var capacity = change.Action switch
            {
                "capacity" => change.Capacity,
                "default" or "reset" => null,
                _ => current?.Capacity
            };
            var block = change.Action switch
            {
                "block" => reason,
                "open" or "reset" => null,
                _ => current?.BlockReason
            };
            if (capacity == current?.Capacity && block == current?.BlockReason) continue;
            var row = current ?? new NightLimit { StayId = stay.Id, Night = day.Night };
            row.Revision = Guid.NewGuid();
            row.Capacity = capacity;
            row.BlockReason = block;
            if (current == null) db.Insert(row);
            else if (capacity == null && block == null) db.RemoveLimit(row);
            count++;
        }
        Check(count > 0, "وضعیت شب‌های انتخابی تغییری نکرده است.", 400);
        Audit(actor, "stay.calendar." + change.Action, stay.Id,
            $"{days[0].Night:yyyy-MM-dd} … {days[^1].Night:yyyy-MM-dd} | {count} | {change.Capacity}");
        await db.Commit(ct);
        return count;
    }
}
