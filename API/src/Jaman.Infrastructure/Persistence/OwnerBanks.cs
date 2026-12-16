using System.Data;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IOwnerBankStore
{
    public async Task<bool> BankEligible(string owner, bool demo, CancellationToken ct) =>
        await AcceptingBookings(owner,ct) && (demo || await Set<HostProfiles>()
            .AnyAsync(x => x.UserId == owner && x.VerifiedUtc <= DateTime.UtcNow,ct));

    public async Task<object> OwnerBanks(Actor a, bool demo, bool available, DateTime now, CancellationToken ct)
    {
        var accounts = await Set<BankAccounts>().AsNoTracking().Where(b => b.UserId == a.Id)
            .OrderBy(x => x.ArchivedUtc != null).ThenByDescending(b => b.IsDefault).ThenByDescending(b => b.VerifiedUtc)
            .Select(b => new { b.Id, b.LastFour, b.BankName, b.Revision, b.IsDefault, b.VerifiedUtc, b.ArchivedUtc,
                pending = Set<Settlements>().Count(s => s.BankAccountId == b.Id && s.Status == "pending"),
                paid = Set<Settlements>().Count(s => s.BankAccountId == b.Id && s.Status == "paid") })
            .ToArrayAsync(ct);
        var links = await Set<ListingPlan>().Where(p => p.OwnerId == a.Id && p.BankId != null)
            .Select(p => new { p.BankId, p.Id, p.Title, p.StayId, p.Submitted }).ToArrayAsync(ct);
        var history = await Set<AuditEntry>().AsNoTracking().Where(x => x.ActorId == a.Id && x.Action.StartsWith("bank."))
            .OrderByDescending(x => x.AtUtc).Take(20).Select(x => new { x.Action, x.AtUtc, x.ResourceId }).ToArrayAsync(ct);
        var holder = await Set<Users>().Where(x => x.Id == a.Id).Select(x => x.DisplayName).SingleAsync(ct);
        return new { demo, available, eligible = await BankEligible(a.Id,demo,ct), holder, history,
            accounts = accounts.Select(b => new { b.Id, suffix = BankSuffix(b.LastFour), b.BankName, b.Revision,
                b.IsDefault, b.VerifiedUtc, b.ArchivedUtc, b.pending, b.paid,
                verified = b.VerifiedUtc <= now && BankSuffix(b.LastFour) != "",
                links = links.Where(x => x.BankId == b.Id) }) };
    }

    public async Task ChangeBank(Actor a, BankChange command, VerifiedBank? verified, bool demo, DateTime now, CancellationToken ct)
    {
        try
        {
            await using var tx = await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            if (!await BankEligible(a.Id,demo,ct)) throw new RequestError("حساب مالک برای این تغییر مجاز نیست.",403);
            var banks = await Set<BankAccounts>().Where(b => b.UserId == a.Id).ToArrayAsync(ct);
            var primary = banks.SingleOrDefault(b => b.IsDefault);
            if (primary?.Id != command.CurrentDefault) throw new RequestError("حساب پیش‌فرض تغییر کرده است. صفحه را تازه کنید.",409);
            BankAccounts bank;
            var action = command.Action;
            if (verified != null)
            {
                var old = banks.SingleOrDefault(b => b.ProviderToken == verified.Token);
                if (old != null && (old.ArchivedUtc == null || old.LastFour != verified.Suffix))
                    throw new RequestError("ثبت این حساب امکان‌پذیر نیست یا قبلاً ثبت شده است.",409);
                bank = old ?? new BankAccounts { UserId = a.Id, LastFour = verified.Suffix, ProviderToken = verified.Token };
                if (old == null) Add(bank);
                else action = "restore";
                bank.BankName = verified.Name;
                bank.VerifiedUtc = now;
                bank.ArchivedUtc = null;
            }
            else
            {
                bank = banks.SingleOrDefault(b => b.Id == command.Id) ?? throw new RequestError("حساب پیدا نشد.",404);
                if (bank.ArchivedUtc != null || bank.Revision != command.Revision || bank.LastFour != command.Suffix)
                    throw new RequestError("اطلاعات حساب تغییر کرده است. صفحه را تازه کنید.",409);
                if (action == "default")
                {
                    if (bank.IsDefault || !(bank.VerifiedUtc <= now) || string.IsNullOrWhiteSpace(bank.ProviderToken))
                        throw new RequestError("یک حساب تأییدشده دیگر را انتخاب کنید.",409);
                    if (primary != null)
                    {
                        primary.IsDefault = false;
                        primary.Revision++;
                        await SaveChangesAsync(ct);
                    }
                    bank.IsDefault = true;
                }
                else
                {
                    if (await Set<Settlements>().AnyAsync(s => s.BankAccountId == bank.Id && s.Status == "pending",ct) ||
                        await Set<ListingPlan>().AnyAsync(p => p.BankId == bank.Id,ct))
                        throw new RequestError("این حساب به تسویه باز، اقامتگاه یا پیش‌نویس متصل است.",409);
                    bank.IsDefault = false;
                    bank.ArchivedUtc = now;
                }
            }
            bank.Revision++;
            Add(new AuditEntry(Guid.NewGuid(),a.Id,"bank."+action,bank.Id,now,""){Revision=bank.Revision});
            Add(new Notifications { UserId=a.Id, Kind="bank."+action, Title="حساب‌های بانکی",
                Body=action switch { "default"=>"حساب پیش‌فرض تغییر کرد.", "archive"=>"حساب بانکی بایگانی شد.",
                    _=>"حساب بانکی تأیید و ثبت شد." }, CreatedUtc=now });
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch (Exception e) when (e is DbUpdateConcurrencyException ||
            e.GetBaseException() is SqlException { Number: 2601 or 2627 or 1205 } ||
            (Database.ProviderName == "Microsoft.EntityFrameworkCore.Sqlite" && (e.GetBaseException().Message.Contains("UNIQUE constraint") ||
                e.GetBaseException().Message.Contains("database is locked"))))
        {
            throw new RequestError("حساب تکراری است یا اطلاعات تغییر کرده است. صفحه را تازه کنید.",409);
        }
    }
}
