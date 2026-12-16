using System.Data;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IOwnerWalletStore
{
    sealed record DestinationBank(Guid Id, string? BankName, string LastFour, bool IsDefault, int Revision);
    sealed record WalletSnapshot(WalletRow Wallet, PayoutBasis[] Eligible, DestinationBank[] Banks,
        List<string> Blocks, string Stamp, long Limit);

    async Task<WalletSnapshot?> SnapshotForOwner(string owner, PayoutPolicy policy, DateOnly today, CancellationToken ct)
    {
        var w = await Accounts().SingleOrDefaultAsync(x => x.Wallet.UserId == owner && x.Wallet.Kind == "host", ct);
        if (w == null) return null;
        var blocks = new List<string>();
        if (!policy.Enabled) blocks.Add("درخواست تسویه در این محیط غیرفعال است.");
        if (!await BankEligible(owner,false,ct)) blocks.Add("احراز هویت و فعال بودن حساب مالک برای تسویه لازم است.");
        if (w.Wallet.Frozen || w.Pending != null) blocks.Add("کیف پول مسدود یا در حال بررسی است.");
        if (await Set<FraudCase>().AnyAsync(x=>x.UserId==owner &&
            (x.Status=="new" || x.Status=="review" || x.Status=="confirmed" || x.Status=="appealed" || x.Status=="upheld"),ct))
            blocks.Add("برای ادامه، وضعیت حساب باید توسط پشتیبانی بررسی شود.");
        var bankRows = await Set<BankAccounts>().AsNoTracking()
            .Where(b => b.UserId == owner && b.ArchivedUtc == null && b.VerifiedUtc <= DateTime.UtcNow)
            .OrderByDescending(b=>b.IsDefault).ThenBy(b=>b.Id).ToArrayAsync(ct);
        var banks = bankRows.Where(b=>BankSuffix(b.LastFour)!="" && !string.IsNullOrWhiteSpace(b.ProviderToken))
            .Select(b=>new DestinationBank(b.Id,b.BankName,b.LastFour,b.IsDefault,b.Revision)).ToArray();
        if (banks.Length == 0) blocks.Add("ابتدا حساب بانکی تأییدشده اضافه کنید.");
        var threshold = today.AddDays(-policy.DelayDays);
        var candidates = await (from b in Bookings
            join stay in Stays on b.StayId equals stay.Id
            join fee in Set<Commissions>() on b.Id equals fee.BookingId
            where stay.Owner == owner && b.Status == "confirmed" && b.Departure <= threshold &&
                fee.AmountIrr < b.TotalIrr && fee.AmountIrr >= 0 &&
                !Set<SettlementItems>().Any(i=>i.BookingId==b.Id && !i.Released) &&
                !Set<Dispute>().Any(d=>d.BookingId==b.Id && d.State=="finance") &&
                Set<Payments>().Any(p=>p.BookingId==b.Id && p.Status=="paid")
            orderby b.Departure,b.Id
            select new PayoutBasis(b.Id,b.TotalIrr-fee.AmountIrr,false,b.Title,b.TotalIrr,b.Status,
                b.Departure,stay.Owner,fee.AmountIrr,fee.BaseIrr,fee.Id)).ToArrayAsync(ct);
        var eligible = new List<PayoutBasis>();
        foreach (var group in candidates.Chunk(250))
        {
            var (items, unresolved, _, _, _) = await PayoutEvidence(w.Wallet.Id,group,ct);
            var matched = items.Where(x=>x.Matched && !unresolved.Contains(x.BookingId)).Select(x=>x.BookingId).ToHashSet();
            eligible.AddRange(group.Where(x=>matched.Contains(x.BookingId)));
        }
        var limit = blocks.Count==0 ? Math.Min(w.Available, eligible.Sum(x=>x.AmountIrr)) : 0L;
        var stamp = Digest(new {owner,w.Wallet.Id,w.Wallet.Revision,w.Balance,w.Reserved,blocks,
            banks=bankRows.Select(b=>new{b.Id,b.ProviderToken,b.Revision,b.VerifiedUtc,b.LastFour}),eligible});
        return new(w,eligible.ToArray(),banks,blocks,stamp,limit);
    }

    public async Task<object> ReadOwnerWallet(string owner, WalletFilter filter, PayoutPolicy policy, DateOnly today, CancellationToken ct)
    {
        var view = await SnapshotForOwner(owner,policy,today,ct);
        if (view == null) return new { exists=false };
        var w = view.Wallet;
        var statement = await WalletStatement(w.Wallet.Id,filter,false,ct);
        return new { exists=true, w.Wallet.Code,w.Wallet.Frozen,policy.DelayDays,
            balance=w.Balance.ToString(),incoming=w.Incoming.ToString(),outgoing=w.Outgoing.ToString(),
            reserved=w.Reserved.ToString(),available=w.Available.ToString(),limit=view.Limit.ToString(),
            view.Banks,view.Blocks,view.Stamp,
            eligible=view.Eligible.Select(x=>new{x.BookingId,x.Title,x.Departure,gross=x.TotalIrr.ToString(),
                fee=x.Fee!.Value.ToString(),net=x.AmountIrr.ToString()}),
            statement=new{statement.Page,statement.Total,size=WalletPageSize,items=statement.Items.Select(x=>new{
                x.Id,x.PostedUtc,x.AmountIrr,x.Direction,kind=x.SettlementId!=null?"payout":x.CommissionId!=null?"fee":
                    x.TransactionId!=null?"payment":x.OriginalId!=null?"reverse":"transfer"})} };
    }

    static string OwnerKey(string owner,Guid requestId) => "owner-" + Digest(new{owner,requestId});
    static bool WalletRace(Exception e) => e is DbUpdateConcurrencyException ||
        e.GetBaseException() is SqlException {Number:1205 or 2601 or 2627} ||
        e.GetBaseException().Message.Contains("UNIQUE constraint failed") || e.GetBaseException().Message.Contains("database is locked");

    async Task<Guid?> PreviousWithdrawal(string owner, OwnerWithdrawal input, CancellationToken ct)
    {
        var key=OwnerKey(owner,input.RequestId);
        var old=await Set<Settlements>().AsNoTracking().SingleOrDefaultAsync(s=>s.UserId==owner && s.RequestKey==key,ct);
        if(old==null)return null;
        var ids=await Set<SettlementItems>().Where(x=>x.SettlementId==old.Id).Select(x=>x.BookingId).ToArrayAsync(ct);
        if(old.BankAccountId!=input.BankId || old.AmountIrr.ToString()!=input.AmountIrr || !ids.ToHashSet().SetEquals(input.Bookings))
            throw StalePayout();
        return old.Id;
    }

    public async Task<Guid> RequestWithdrawal(Actor actor, OwnerWithdrawal input, PayoutPolicy policy, DateOnly today, CancellationToken ct)
    {
        try
        {
            await using var tx = await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            if(await PreviousWithdrawal(actor.Id,input,ct) is Guid previous) return previous;
            var view=await SnapshotForOwner(actor.Id,policy,today,ct) ?? throw StalePayout();
            if(view.Blocks.Count>0 || !view.Banks.Any(b=>b.Id==input.BankId))
                throw new RequestError("شرایط ثبت تسویه یا حساب انتخابی معتبر نیست.",409);
            var selected=input.Bookings.ToHashSet();
            var items=view.Eligible.Where(x=>selected.Contains(x.BookingId)).ToArray();
            var total=items.Sum(x=>x.AmountIrr);
            if(view.Stamp!=input.Stamp || items.Length!=selected.Count || total.ToString()!=input.AmountIrr || total>view.Limit)
                throw StalePayout();
            var now=DateTime.UtcNow;
            var s=new Settlements { UserId=actor.Id,WalletId=view.Wallet.Wallet.Id,BankAccountId=input.BankId,
                AmountIrr=total,Status="pending",CreatedUtc=now,RequestKey=OwnerKey(actor.Id,input.RequestId) };
            Add(s);
            foreach(var item in items) Add(new SettlementItems{SettlementId=s.Id,BookingId=item.BookingId,AmountIrr=item.AmountIrr});
            Add(new AuditEntry(Guid.NewGuid(),actor.Id,"payout.request",s.Id,now,""){Target=actor.Id,Revision=0});
            Add(new Notifications{UserId=actor.Id,Title="درخواست تسویه",Kind="payout.request",
                Body="درخواست تسویه در صف بررسی قرار گرفت. "+s.Id.ToString("N")[..8],CreatedUtc=now});
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return s.Id;
        }
        catch(Exception ex) when(WalletRace(ex))
        {
            ChangeTracker.Clear();
            return await PreviousWithdrawal(actor.Id,input,ct) ?? throw StalePayout();
        }
    }

    static bool CanWithdrawRequest(Settlements s) => s.RequestKey.StartsWith("owner-",StringComparison.Ordinal)
        && s.Status=="pending" && s.Stage=="waiting" && s.Revision==0 && s.PaidUtc==null;

    public async Task<object> OwnerReceipt(string owner,Guid id,CancellationToken ct)
    {
        var s=await Set<Settlements>().AsNoTracking().SingleOrDefaultAsync(x=>x.Id==id && x.UserId==owner,ct)
            ?? throw new RequestError("درخواست تسویه پیدا نشد.",404);
        var items=await (from i in Set<SettlementItems>() join b in Bookings on i.BookingId equals b.Id
            where i.SettlementId==id orderby b.Departure,b.Id
            select new {b.Title,b.Departure,i.AmountIrr}).ToArrayAsync(ct);
        var changes=await Set<PayoutDecision>().Where(x=>x.SettlementId==id).OrderBy(x=>x.Revision)
            .Select(x=>new{x.Action,x.AtUtc}).ToArrayAsync(ct);
        return new{s.Revision,canCancel=CanWithdrawRequest(s) && !await Ledger.AnyAsync(x=>x.SettlementId==id,ct),
            items=items.Select(x=>new{x.Title,x.Departure,amount=x.AmountIrr.ToString()}),changes};
    }

    public async Task CancelWithdrawal(Actor actor, OwnerCancellation input,CancellationToken ct)
    {
        try
        {
            await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            var s=await Set<Settlements>().SingleOrDefaultAsync(x=>x.Id==input.Id && x.UserId==actor.Id,ct)
                ?? throw new RequestError("درخواست تسویه پیدا نشد.",404);
            if(!CanWithdrawRequest(s) || input.Revision!=s.Revision || await Ledger.AnyAsync(x=>x.SettlementId==s.Id,ct))
                throw StalePayout();
            s.Status="cancelled";
            s.Revision++;
            await Set<SettlementItems>().Where(x=>x.SettlementId==s.Id).ExecuteUpdateAsync(b=>b.SetProperty(x=>x.Released,true),ct);
            var now=DateTime.UtcNow;
            Add(new AuditEntry(Guid.NewGuid(),actor.Id,"payout.cancel",s.Id,now,""){Target=actor.Id,Revision=s.Revision});
            Add(new Notifications{UserId=actor.Id,Title="انصراف از تسویه",Kind="payout.cancel",
                Body="درخواست تسویه لغو و مبلغ آزاد شد. "+s.Id.ToString("N")[..8],CreatedUtc=now});
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch(Exception ex) when(WalletRace(ex)){throw StalePayout();}
    }
}
