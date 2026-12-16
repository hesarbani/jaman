using System.Security.Cryptography;
using System.Text.Json;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public record BulkPrices(Guid[] StayIds, DateOnly[] Nights, string Mode, long? Value,
    long? MinToman, long? MaxToman, bool KeepDaily, string? Stamp);
public record PriceLine(Guid StayId, DateOnly Night, long Before, long After, string Source,
    string Result, bool Limited);
public record PricePreview(PriceLine[] Rows, string Stamp);

public partial class StayCommands
{
    const long MaxToman = 10_000_000_000;
    public async Task<PricePreview> PriceBatch(Actor actor, BulkPrices c, bool apply, CancellationToken ct)
    {
        Check(actor.Role == "host");
        var today = clock.Today;
        Check(c.StayIds is { Length: > 0 and <= 100 } && c.Nights is { Length: > 0 and <= 731 }
            && c.StayIds.Length * c.Nights.Length <= 2048
            && c.StayIds.Distinct().Count() == c.StayIds.Length && c.Nights.Distinct().Count() == c.Nights.Length
            && c.Nights.All(n => n >= today && n < today.AddYears(2)),
            "اقامتگاه‌ها و شب‌های انتخابی معتبر نیستند.", 400);
        Check(c.Mode switch
        {
            "fixed" => c.Value is >= 1 and <= MaxToman,
            "amount" => c.Value is >= -MaxToman and <= MaxToman and not 0,
            "percent" => c.Value is >= -99 and <= 1000 and not 0,
            "reset" => c.Value == null && c.MinToman == null && c.MaxToman == null && !c.KeepDaily,
            _ => false
        }, "مبلغ یا درصد تغییر معتبر نیست.", 400);
        long min = c.MinToman ?? 1, max = c.MaxToman ?? MaxToman;
        Check(min >= 1 && max <= MaxToman && min <= max, "کف و سقف قیمت معتبر نیستند.", 400);
        Check(await db.AcceptingBookings(actor.Id, ct), "برای قیمت‌گذاری حساب مالک باید فعال و احراز شده باشد.", 403);
        var lines = new List<PriceLine>();
        var units = new List<Stay>();
        var existing = new Dictionary<(Guid,DateOnly),DailyRates>();
        var nights = c.Nights.Order().ToArray();
        var end = nights[^1].AddDays(1);
        foreach (var id in c.StayIds.Order())
        {
            var stay = await Load(id, ct);
            Check(stay.Owner == actor.Id, "اقامتگاه پیدا نشد.", 404);
            units.Add(stay);
            var (days, seasons) = await db.Prices(id, nights[0], end, ct);
            foreach (var day in days) existing[(id,day.Night)] = day;
            var occupied = (await db.Occupied(id, nights[0], end, ct)).ToHashSet();
            var blocked = (await db.Limits(id, nights[0], end, ct)).Where(x => x.BlockReason != null)
                .Select(x => x.Night).ToHashSet();
            foreach (var night in nights)
            {
                var daily = existing.GetValueOrDefault((id, night));
                var season = seasons.FirstOrDefault(x => x.StartsOn <= night && night < x.EndsOn);
                var fallback = season?.RateIrr ?? stay.RateIrr;
                var before = daily?.RateIrr ?? fallback;
                var source = daily != null ? "daily" : season != null ? "season" : "base";
                var skip = occupied.Contains(night) ? "reserved" : blocked.Contains(night) ? "blocked"
                    : c.KeepDaily && daily != null ? "protected" : null;
                long after = before;
                bool limited = false;
                if (skip == null && c.Mode == "reset") after = fallback;
                else if (skip == null)
                {
                    var value = c.Value!.Value;
                    decimal raw = c.Mode switch
                    {
                        "percent" => before * (100m + value) / 1000m,
                        "amount" => before / 10m + value,
                        _ => value
                    };
                    var toman = (long)decimal.Round(raw, 0, MidpointRounding.AwayFromZero);
                    if ((toman < 1 && !c.MinToman.HasValue) || (toman > MaxToman && !c.MaxToman.HasValue))
                        throw new RequestError("قیمت یک یا چند شب خارج از محدوده است. مبلغ تغییر یا کف و سقف را اصلاح کنید.");
                    after = Math.Clamp(toman, min, max) * 10;
                    limited = after != toman * 10;
                }
                var changed = c.Mode == "reset" ? daily != null : after != before;
                lines.Add(new(id, night, before, after, source, skip ?? (changed ? "change" : "same"), limited));
            }
        }
        var stamp = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new
        {
            actor.Id, Input = c with { Stamp = null }, Versions = units.Select(x => x.Version), Rows = lines
        })));
        if (apply)
        {
            Check(stamp == c.Stamp, "نرخ یا وضعیت شب‌ها تغییر کرده است. دوباره پیش‌نمایش بگیرید.", 409);
            var changes = lines.Where(x => x.Result == "change").ToLookup(x => x.StayId);
            Check(changes.Count > 0, "هیچ نرخی برای تغییر وجود ندارد.", 400);
            foreach (var stay in units.Where(s => changes.Contains(s.Id)))
            {
                foreach (var line in changes[stay.Id])
                {
                    var row = existing.GetValueOrDefault((stay.Id, line.Night));
                    if (c.Mode == "reset") db.RemoveDaily(row!);
                    else if (row == null) db.Insert(new DailyRates { StayId = stay.Id, Night = line.Night, RateIrr = line.After });
                    else row.RateIrr = line.After;
                }
                await db.AdvancePriceVersion(stay, ct);
                Audit(actor, "stay.rate.bulk", stay.Id,
                    $"{c.Mode} {c.Value} | {nights[0]:yyyy-MM-dd} … {nights[^1]:yyyy-MM-dd} | {changes[stay.Id].Count()} | {stamp}");
            }
            await db.Commit(ct);
        }
        return new(lines.ToArray(), stamp);
    }
}
