using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IFinanceStore
{
    IQueryable<MoneyRow> MoneyRows(bool transactions)
    {
        var attempts=Set<Payments>().AsNoTracking();
        var tx=Set<PaymentTransactions>().AsNoTracking();
        var lines=transactions
            ? from t in tx select new {PaymentId=t.PaymentId,t.Id,t.Kind,t.AmountIrr,t.Status,t.CreatedUtc,t.Provider,Reference=(string?)t.ExternalId}
            : from p in attempts select new {PaymentId=p.Id,p.Id,Kind="payment",p.AmountIrr,p.Status,p.CreatedUtc,p.Provider,Reference=(string?)null};
        return from line in lines
            join p in attempts on line.PaymentId equals p.Id
            join b in Bookings on p.BookingId equals b.Id
            join s in Stays on b.StayId equals s.Id
            join u in Set<Users>() on b.Guest equals u.Id
            join h in Set<Users>() on s.Owner equals h.Id
            let captured=tx.Where(t=>t.PaymentId==p.Id && t.Kind=="capture" && t.Status=="success").Sum(t=>t.AmountIrr)
            let returned=tx.Where(t=>t.PaymentId==p.Id && t.Kind=="refund" && t.Status=="success").Sum(t=>t.AmountIrr)
            let paid=p.Status=="paid" || p.Status=="partial" || p.Status=="refunded"
            select new MoneyRow{
                Id=line.Id,PaymentId=p.Id,BookingId=b.Id,Title=b.Title,Guest=b.Guest,Payer=u.DisplayName,
                Owner=s.Owner,Host=h.DisplayName,Provider=line.Provider,Reference=line.Reference,
                AmountIrr=line.AmountIrr,AtUtc=line.CreatedUtc,Status=line.Status,Kind=line.Kind,
                Review=Set<PaymentReview>().Where(r=>r.PaymentId==p.Id).OrderByDescending(r=>r.Revision).Select(r=>r.State).FirstOrDefault(),
                Mismatch=p.AmountIrr!=b.TotalIrr || captured!=(paid?p.AmountIrr:0L) ||
                    (p.Status=="partial"?returned<=0 || returned>=p.AmountIrr:returned!=(p.Status=="refunded"?p.AmountIrr:0L)) ||
                    (b.Status=="cancelled" && captured>returned) ||
                    tx.Any(t=>t.PaymentId==p.Id && t.Provider!=p.Provider) ||
                    (paid && p.Status!="refunded" && attempts.Any(x=>x.BookingId==b.Id && x.Id!=p.Id && (x.Status=="paid" || x.Status=="partial"))) ||
                    Set<Refunds>().Where(x=>x.PaymentId==p.Id && x.Status=="paid").Sum(x=>x.AmountIrr)!=returned
            };
    }

    public async Task<FinancePage> FinanceList(FinanceFilter f,bool export,CancellationToken ct)
    {
        var q=f.Query;
        var rows=MoneyRows(q.View=="transactions");
        if(q.View=="reviews")rows=rows.Where(x=>x.Review!=null || x.Mismatch);
        if(q.Review=="unreviewed")rows=rows.Where(x=>x.Review==null);
        else if(q.Review=="mismatch")rows=rows.Where(x=>x.Mismatch);
        else if(q.Review!=null)rows=rows.Where(x=>x.Review==q.Review);
        if(q.Status!=null)rows=rows.Where(x=>x.Status==q.Status);
        if(q.Kind!=null)rows=rows.Where(x=>x.Kind==q.Kind);
        if(q.Guest!=null)rows=rows.Where(x=>x.Guest==q.Guest);
        if(q.Provider is {Length:>0})rows=rows.Where(x=>x.Provider==q.Provider);
        if(f.Start is {} start)rows=rows.Where(x=>x.AtUtc>=start);
        if(f.End is {} end)rows=rows.Where(x=>x.AtUtc<end);
        if(q.Q is {Length:>0} term)
        {
            Guid.TryParse(term,out var id);
            var prefix=term.Length>=6 && term.Length<=8 && term.All(char.IsAsciiHexDigit)?term.ToLowerInvariant():"!";
            rows=rows.Where(x=>x.Id.ToString().ToLower().StartsWith(prefix) || x.BookingId.ToString().ToLower().StartsWith(prefix) || x.Id==id || x.PaymentId==id || x.BookingId==id || x.Payer.Contains(term) ||
                x.Host.Contains(term) || x.Title.Contains(term) || x.Guest==term || x.Owner==term ||
                Set<PaymentTransactions>().Any(t=>t.PaymentId==x.PaymentId && (q.View!="transactions" || t.Id==x.Id) &&
                    (t.Id==id || t.ExternalId.Contains(term))));
        }
        var groups=await rows.GroupBy(x=>new{x.Kind,x.Status}).Select(g=>new{g.Key.Status,g.Key.Kind,
            Count=g.Count(),Amount=g.Sum(x=>x.AmountIrr)}).ToArrayAsync(ct);
        var total=groups.Sum(x=>x.Count);
        if(export && total>5000)throw new RequestError("خروجی حداکثر ۵۰۰۰ ردیف دارد. فیلترها را محدود کنید");
        var items=await rows.OrderByDescending(x=>x.AtUtc).ThenByDescending(x=>x.Id)
            .Skip(export?0:(q.Page-1)*q.Size).Take(export?5001:q.Size).ToArrayAsync(ct);
        if(export && items.Length!=total)throw new RequestError("اطلاعات تغییر کرد، دوباره تلاش کنید",409);
        return new(total,q.Page,q.Size,groups.Select(g=>new MoneyGroup(g.Status,g.Kind,g.Count,g.Amount.ToString())).ToArray(),items);
    }

    public async Task<object?> PaymentDetail(Guid id,bool history,CancellationToken ct)
    {
        var item=await MoneyRows(false).SingleOrDefaultAsync(x=>x.PaymentId==id,ct);
        if(item==null)return null;
        var booking=await Bookings.Where(x=>x.Id==item.BookingId).Select(x=>new{x.Status,x.Arrival,x.Departure,x.TotalIrr}).SingleAsync(ct);
        var entries=await Set<PaymentTransactions>().AsNoTracking().Where(x=>x.PaymentId==id)
            .OrderBy(x=>x.CreatedUtc).ThenBy(x=>x.Id).ToArrayAsync(ct);
        var refunds=await Set<Refunds>().AsNoTracking().Where(x=>x.PaymentId==id).OrderBy(x=>x.CreatedUtc).ToArrayAsync(ct);
        var reviews=history?await Set<PaymentReview>().AsNoTracking().Where(x=>x.PaymentId==id).OrderByDescending(x=>x.Revision).ToArrayAsync(ct):[];
        var received=entries.Where(x=>x.Kind=="capture" && x.Status=="success").Sum(x=>(decimal)x.AmountIrr);
        var returned=entries.Where(x=>x.Kind=="refund" && x.Status=="success").Sum(x=>(decimal)x.AmountIrr);
        var issues=new List<string>();
        var paid=item.Status is "paid" or "partial" or "refunded";
        if(item.AmountIrr!=booking.TotalIrr)issues.Add("مبلغ تلاش پرداخت با مبلغ رزرو متفاوت است.");
        if(received!=(paid?item.AmountIrr:0))issues.Add("جمع برداشت‌های موفق با وضعیت یا مبلغ پرداخت سازگار نیست.");
        if(item.Status=="partial"?returned<=0 || returned>=item.AmountIrr:returned!=(item.Status=="refunded"?item.AmountIrr:0))
            issues.Add("مبلغ بازگشت وجه با وضعیت پرداخت سازگار نیست.");
        if(booking.Status=="cancelled" && received>returned)issues.Add("رزرو لغو شده و بخشی از وجه هنوز برگشت نخورده است.");
        if(entries.Any(x=>x.Provider!=item.Provider))issues.Add("درگاه تراکنش با درگاه پرداخت فرق دارد.");
        if(paid && item.Status!="refunded" && await Set<Payments>().AnyAsync(x=>x.BookingId==item.BookingId && x.Id!=id && (x.Status=="paid" || x.Status=="partial"),ct))
            issues.Add("بیش از یک دریافت برای رزرو ثبت شده است.");
        if(refunds.Where(x=>x.Status=="paid").Sum(x=>(decimal)x.AmountIrr)!=returned)
            issues.Add("جمع درخواست‌های استرداد پرداخت‌شده با تراکنش‌های بازگشت وجه برابر نیست.");
        return new {Issues=issues,Item=item,booking.Status,booking.Arrival,booking.Departure,TotalIrr=booking.TotalIrr.ToString(),
            Received=received.ToString(),Returned=returned.ToString(),Net=(received-returned).ToString(),
            Transactions=entries.Select(x=>new{x.Id,x.Provider,x.ExternalId,x.Kind,x.CreatedUtc,x.Status,AmountIrr=x.AmountIrr.ToString()}),
            Refunds=refunds.Select(x=>new{x.Id,x.TransactionId,x.CreatedUtc,x.Status,AmountIrr=x.AmountIrr.ToString()}),Reviews=reviews};
    }

    public async Task<PaymentReview?> LastReview(Guid id,CancellationToken ct)
    {
        if(!await Set<Payments>().AnyAsync(x=>x.Id==id,ct))throw new RequestError("پرداخت پیدا نشد",404);
        return await Set<PaymentReview>().AsNoTracking().Where(x=>x.PaymentId==id).OrderByDescending(x=>x.Revision).FirstOrDefaultAsync(ct);
    }

    public async Task SaveFinance(AuditEntry log,PaymentReview? review,CancellationToken ct)
    {
        if(review!=null)Add(review);
        Add(log);
        try { await SaveChangesAsync(ct); }
        catch(DbUpdateException e) when(review!=null && (e.InnerException is SqlException {Number:2601 or 2627}
            || e.InnerException?.Message.Contains("UNIQUE constraint failed: PaymentReviews")==true))
        { throw new RequestError("پرونده هم‌زمان تغییر کرد. دوباره باز کنید",409); }
    }
}
