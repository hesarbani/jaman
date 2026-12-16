using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record SmartPrices(Guid StayId, DateOnly Start, int Nights, long MinToman, long MaxToman,
    string Strategy, bool KeepDaily = true, string? Stamp = null, DateOnly[]? Selected = null, bool Confirm = false);
public record NightMarket(int Count, long? Median);
public record SuggestedNight(DateOnly Night, long Before, long Anchor, long After, string Source,
    string Result, NightMarket Market, int CalendarPercent, decimal MarketPercent, int StrategyPercent, bool Limited);
public record SmartPreview(List<SuggestedNight> Rows, string Stamp, int Applied);

public partial class StayCommands
{
    public async Task<SmartPreview> SuggestPrices(Actor actor, SmartPrices c, bool apply, CancellationToken ct)
    {
        Check(actor.Role == "host");
        var today = clock.Today;
        Check(c.Nights is >= 1 and <= 30 && c.Start >= today && c.Start <= today.AddYears(2).AddDays(-c.Nights)
            && c.MinToman >= 1 && c.MaxToman >= c.MinToman && c.MaxToman <= MaxToman
            && c.Strategy is "balanced" or "occupancy" or "premium",
            "بازه یک تا ۳۰ شب، راهبرد و حدود قیمت را بررسی کنید.", 400);
        if (apply)
            Check(c.Confirm && c.Stamp is { Length: 64 } && c.Selected is { Length: >= 1 and <= 30 }
                && c.Selected.Distinct().Count() == c.Selected.Length, "انتخاب شب‌ها و تأیید مالک الزامی است.", 400);
        Check(await db.AcceptingBookings(actor.Id, ct), "حساب مالک باید فعال و احراز شده باشد.", 403);
        var stay = await Load(c.StayId, ct);
        Check(stay.Owner == actor.Id, "اقامتگاه پیدا نشد.", 404);
        var end = c.Start.AddDays(c.Nights);
        var (days, seasons) = await db.Prices(stay.Id, c.Start, end, ct);
        var occupied = await db.Occupied(stay.Id, c.Start, end, ct);
        var blocked = (await db.Limits(stay.Id, c.Start, end, ct)).Where(l => l.BlockReason != null)
            .Select(l => l.Night).ToHashSet();
        var markets = await db.NightMarkets(stay, c.Start, end, ct);
        var rows = new List<SuggestedNight>();
        var strategy = c.Strategy switch { "occupancy" => -5, "premium" => 5, _ => 0 };
        for (var night = c.Start; night < end; night = night.AddDays(1))
        {
            var daily = days.FirstOrDefault(x => x.Night == night);
            var season = seasons.FirstOrDefault(x => x.StartsOn <= night && night < x.EndsOn);
            // Never compound a previously accepted daily adjustment.
            long anchor = season?.RateIrr ?? stay.RateIrr;
            long before = daily?.RateIrr ?? anchor;
            var source = daily != null ? "daily" : season != null ? "season" : "base";
            var skip = occupied.Contains(night) ? "reserved" : blocked.Contains(night) ? "blocked"
                : c.KeepDaily && daily != null ? "protected" : null;
            var market = markets[night];
            var marketPct = market.Median is long median
                ? Math.Round(Math.Clamp((median - anchor) * 35m / anchor, -12m, 12m), 1, MidpointRounding.AwayFromZero) : 0m;
            var calendar = (season == null && night.DayOfWeek is DayOfWeek.Thursday or DayOfWeek.Friday ? 6 : 0)
                - (night.DayNumber - today.DayNumber <= 2 ? 5 : 0);
            var raw = (long)Math.Round(anchor * (100m + marketPct + calendar + strategy) / 1000m, MidpointRounding.AwayFromZero);
            var after = skip == null ? Math.Clamp(raw, c.MinToman, c.MaxToman) * 10 : before;
            rows.Add(new(night, before, anchor, after, source, skip ?? (before == after ? "same" : "change"),
                market, calendar, marketPct, strategy, skip == null && after != raw * 10));
        }
        var stamp = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new {
            actor.Id, today, stay.Version, c.StayId, c.Start, c.Nights, c.MinToman, c.MaxToman, c.Strategy, c.KeepDaily, rows
        })));
        if (!apply) return new(rows, stamp, 0);
        Check(c.Stamp == stamp, "نرخ‌ها، بازه یا وضعیت شب‌ها تغییر کرده است. دوباره پیشنهاد بگیرید.", 409);
        var selected = rows.Where(x => x.Result == "change" && c.Selected!.Contains(x.Night)).ToArray();
        Check(selected.Length == c.Selected!.Length, "یک یا چند شب قابل تغییر نیست.", 400);
        foreach (var line in selected)
        {
            var row = days.FirstOrDefault(x => x.Night == line.Night);
            if (row == null) db.Insert(new DailyRates { StayId = stay.Id, Night = line.Night, RateIrr = line.After });
            else row.RateIrr = line.After;
            Audit(actor, "stay.rate.smart", stay.Id,
                $"{line.Night:yyyy-MM-dd} | {line.Before} -> {line.After} IRR | {c.Strategy} | {c.MinToman}-{c.MaxToman} T | {stamp}");
        }
        await db.AdvancePriceVersion(stay, ct);
        await db.Commit(ct);
        return new(rows, stamp, selected.Length);
    }
}
