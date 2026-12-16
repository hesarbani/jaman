using System.Data;
using Jaman.Application.Stays;
using Jaman.Domain.Platform;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IFinancialReportStore
{
    public async Task<FinancialEntry[]> ReadFinancialEntries(FinancialRange range,CancellationToken ct)
    {
        const int maxRows=50000;
        var start=range.Start;
        var end=range.End;
        var owner=range.Owner;
        var kind=range.Kind;
        var items=new List<FinancialEntry>();
        async Task Include(IQueryable<FinancialEntry> rows)
        {
            items.AddRange(await rows.Take(maxRows+1-items.Count).ToArrayAsync(ct));
            if(items.Count>maxRows)throw new RequestError("گزارش بیش از ۵۰ هزار ردیف دارد. بازه یا فیلتر را محدود کنید");
        }
        await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
        var hosts=Set<Users>().AsNoTracking().Where(u=>owner==null || u.Id==owner);
        var bookings=from b in Bookings.AsNoTracking()
            join s in Stays on b.StayId equals s.Id
            join h in hosts on s.Owner equals h.Id
            select new {b.Id,b.Status,Owner=h.Id,Name=h.DisplayName};
        // Count only completed capture/refund transactions. Payment attempts and ledger transfers overlap these amounts.
        if(kind is null or "capture" or "refund")
            await Include(from t in Set<PaymentTransactions>().AsNoTracking()
                join p in Set<Payments>() on t.PaymentId equals p.Id
                join b in bookings on p.BookingId equals b.Id
                where t.CreatedUtc>=start && t.CreatedUtc<end && t.Status=="success" &&
                    (t.Kind=="capture" || t.Kind=="refund") && (kind==null || kind==t.Kind)
                select new FinancialEntry(t.Id,t.Kind,t.CreatedUtc,b.Owner,b.Name,b.Id,t.Provider,t.ExternalId,t.AmountIrr));
        if(kind is null or "commission")
            await Include(from c in Set<Commissions>().AsNoTracking()
                join b in bookings on c.BookingId equals b.Id
                where c.CreatedUtc>=start && c.CreatedUtc<end && b.Status=="confirmed"
                select new FinancialEntry(c.Id,"commission",c.CreatedUtc,b.Owner,b.Name,b.Id,null,null,c.AmountIrr));
        if(kind is null or "pendingRefund")
            await Include(from r in Set<Refunds>().AsNoTracking()
                join b in bookings on r.BookingId equals b.Id
                where r.CreatedUtc>=start && r.CreatedUtc<end && r.Status=="pending"
                select new FinancialEntry(r.Id,"pendingRefund",r.CreatedUtc,b.Owner,b.Name,b.Id,null,null,r.AmountIrr));
        if(kind is null or "payout" or "pendingPayout")
            await Include(from s in Set<Settlements>().AsNoTracking()
                join h in hosts on s.UserId equals h.Id
                where ((kind==null || kind=="payout") && s.Status=="paid" && s.PaidUtc>=start && s.PaidUtc<end) ||
                    ((kind==null || kind=="pendingPayout") && s.Status=="pending" && s.CreatedUtc>=start && s.CreatedUtc<end)
                select new FinancialEntry(s.Id,s.Status=="paid"?"payout":"pendingPayout",
                    s.Status=="paid"?s.PaidUtc!.Value:s.CreatedUtc,h.Id,h.DisplayName,null,null,null,s.AmountIrr));
        await tx.CommitAsync(ct);
        return items.ToArray();
    }
}
