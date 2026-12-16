using System.Data;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IRefundStore
{
    public async Task<RefundPage> RefundList(RefundFilter filter,bool export,CancellationToken ct)
    {
        const int size=15;
        var q=filter.Query;
        var payments=from p in Set<Payments>().AsNoTracking()
            join b in Bookings on p.BookingId equals b.Id
            join u in Set<Users>() on b.Guest equals u.Id
            select new {p.Id,p.BookingId,b.Title,Payer=u.DisplayName,p.Provider,p.CreatedUtc,p.AmountIrr,p.Status,Booking=b.Status};
        var rows=from r in Set<Refunds>().AsNoTracking()
            join p in payments on r.PaymentId equals p.Id
            join entry in Set<PaymentTransactions>() on r.TransactionId equals entry.Id into entries
            from t in entries.DefaultIfEmpty()
            select new {r.Id,r.PaymentId,r.BookingId,p.Title,p.Payer,p.Provider,
                State=r.Status=="pending" || r.Stage=="rejected"?r.Stage:r.Status,r.CreatedUtc,r.AmountIrr,
                Reference=t==null?null:t.ExternalId,Gateway=t==null?null:t.Status};
        if(q.Status=="candidate")
            rows=from p in payments where p.Booking=="cancelled" && (p.Status=="paid" || p.Status=="partial")
                select new {p.Id,PaymentId=p.Id,p.BookingId,p.Title,p.Payer,p.Provider,State="candidate",p.CreatedUtc,p.AmountIrr,
                    Reference=(string?)null,Gateway=(string?)null};
        else if(q.Status!=null)rows=rows.Where(x=>x.State==q.Status);
        if(filter.Start is {} start)rows=rows.Where(x=>x.CreatedUtc>=start);
        if(filter.End is {} end)rows=rows.Where(x=>x.CreatedUtc<end);
        if(q.Q is {Length:>0} term)
        {
            Guid.TryParse(term,out var id);
            var prefix=term.Length==8 && term.All(char.IsAsciiHexDigit)?term.ToLowerInvariant():"!";
            rows=rows.Where(x=>x.Id==id || x.PaymentId==id || x.BookingId==id || x.Id.ToString().ToLower().StartsWith(prefix)
                || x.Payer.Contains(term) || x.Title.Contains(term) || x.Provider.Contains(term) || x.Reference==term);
        }
        var groups=await rows.GroupBy(x=>x.State).Select(g=>new{State=g.Key,Count=g.Count(),Amount=g.Sum(x=>x.AmountIrr)}).ToArrayAsync(ct);
        var total=groups.Sum(x=>x.Count);
        if(export && total>5000)throw new RequestError("فیلتر را به حداکثر ۵۰۰۰ ردیف محدود کنید");
        var page=await rows.OrderByDescending(x=>x.CreatedUtc).ThenByDescending(x=>x.Id)
            .Skip(export?0:(q.Page-1)*size).Take(export?5000:size).ToArrayAsync(ct);
        return new(q.Page,size,total,groups.Select(g=>new{g.State,g.Count,AmountIrr=g.Amount.ToString()}),
            page.Select(x=>new RefundRow(x.Id,x.PaymentId,x.BookingId,x.Title,x.Payer,x.Provider,x.State,x.CreatedUtc,
                x.AmountIrr.ToString(),x.Reference,x.Gateway)).ToArray());
    }

    public async Task<RefundFile> InspectRefund(Guid id,bool payment,CancellationToken ct)
    {
        var r=payment?null:await Set<Refunds>().SingleOrDefaultAsync(x=>x.Id==id,ct)??throw new RequestError("درخواست یافت نشد",404);
        var pid=r?.PaymentId??id;
        var p=await MoneyRows(false).SingleOrDefaultAsync(x=>x.Id==pid,ct)??throw new RequestError("پرداخت یافت نشد",404);
        var booking=await Bookings.AsNoTracking().SingleAsync(x=>x.Id==p.BookingId,ct);
        var cancel=await Set<Cancellations>().AsNoTracking().SingleOrDefaultAsync(x=>x.BookingId==p.BookingId,ct);
        var history=payment?Array.Empty<RefundDecision>():await Set<RefundDecision>().AsNoTracking()
            .Where(x=>x.RefundId==id).OrderByDescending(x=>x.Revision).ToArrayAsync(ct);
        var tx=await Set<PaymentTransactions>().AsNoTracking().Where(x=>x.PaymentId==pid).OrderBy(x=>x.Id).ToArrayAsync(ct);
        var captures=tx.Where(x=>x.Kind=="capture" && x.Status=="success").ToArray();
        var captured=captures.Sum(x=>x.AmountIrr);
        var refunds=tx.Where(x=>x.Kind=="refund" && x.Status=="success").ToArray();
        var returned=refunds.Sum(x=>x.AmountIrr);
        var requests=await Set<Refunds>().AsNoTracking().Where(x=>x.BookingId==p.BookingId && x.Status!="failed")
            .OrderBy(x=>x.Id).Select(x=>new{x.Id,x.PaymentId,x.TransactionId,x.AmountIrr,x.Status}).ToArrayAsync(ct);
        var pending=requests.Where(x=>x.Status=="pending" && x.Id!=r?.Id).Sum(x=>x.AmountIrr);
        var paid=requests.Where(x=>x.Status=="paid").ToArray();
        var limit=cancel?.RefundIrr??0;
        var available=(long)Math.Max(0,Math.Min((decimal)captured,limit)-returned-pending);
        var settled=await Set<SettlementItems>().AnyAsync(x=>x.BookingId==p.BookingId && !x.Released,ct);
        var other=await Set<Payments>().AnyAsync(x=>x.BookingId==p.BookingId && x.Id!=pid &&
            (x.Status=="paid" || x.Status=="partial" || x.Status=="pending" || x.Status=="refunded"),ct);
        var blocks=new List<string>();
        if(booking.Status!="cancelled" || cancel==null || limit<=0 || limit>booking.TotalIrr || r!=null && r.CancellationId!=cancel?.Id)
            blocks.Add("لغو معتبر با سقف مثبت و منطبق با رزرو ثبت نشده است.");
        if(p.AmountIrr!=booking.TotalIrr || captured!=p.AmountIrr || other || tx.Any(t=>t.Provider!=p.Provider) ||
            !(p.Status=="paid" && returned==0 || p.Status=="partial" && returned>0 && returned<captured))
            blocks.Add("مبلغ دریافت، وضعیت پرداخت یا سوابق رزرو تطبیق ندارد.");
        if(requests.Any(x=>x.PaymentId!=pid) || paid.Length!=refunds.Length ||
            paid.Any(x=>!refunds.Any(t=>t.Id==x.TransactionId && t.AmountIrr==x.AmountIrr)))
            blocks.Add("مغایرت بین اسناد استرداد و تراکنش‌های درگاه وجود دارد.");
        if(p.Review is "open" or "escalated" || tx.Any(x=>x.Status=="pending") || r?.TransactionId!=null)
            blocks.Add("بررسی مالی یا تراکنش درگاه باید تعیین تکلیف شود.");
        if(settled)blocks.Add("رزرو در پرونده تسویه مالک است و به بررسی مالی نیاز دارد.");
        if(pending>0)blocks.Add("درخواست باز دیگری برای همین رزرو وجود دارد.");
        if(available==0 || r?.AmountIrr>available)blocks.Add("مانده مجاز برای این درخواست کافی نیست.");
        LedgerTransfers? source=null;
        if(p.Provider=="Jaman-Sandbox" && captures.Length==1 && captures[0].ExternalId=="DEMO-REFUND-01")
        {
            var captureId=captures[0].Id;
            source=await (from l in Ledger.AsNoTracking()
                join d in Set<Wallets>() on l.DebitId equals d.Id
                join c in Set<Wallets>() on l.CreditId equals c.Id
                where l.TransactionId==captureId && l.AmountIrr==captured && d.Code=="DEMO-CLEARING" &&
                    c.Code=="DEMO-ADJUSTMENTS" && !c.Frozen && !d.Frozen select l).SingleOrDefaultAsync(ct);
        }
        var fingerprint=Digest(new{p,booking.Status,booking.TotalIrr,cancel,tx,paid,settled,other,source});
        if(r?.Stage is "reviewed" or "approved" && (history.Length==0 || history[0].Fingerprint!=fingerprint ||
            history[0].AmountIrr!=r.AmountIrr || history[0].Revision!=r.Revision))
            blocks.Add("اطلاعات مالی تغییر کرده است. بررسی را پس از توقف از ابتدا انجام دهید.");
        return new(p,r,history,captured,returned,limit,pending,available,cancel?.Reason,cancel?.Id,fingerprint,
            blocks.ToArray(),tx.FirstOrDefault(x=>x.Id==r?.TransactionId),source);
    }

    static RequestError RefundConflict()=>new("شرایط استرداد تغییر کرده یا این عملیات مجاز نیست. پرونده را به‌روز کنید",409);
    public async Task ChangeRefund(Actor actor,RefundCommand cmd,long amount,RefundPolicy policy,CancellationToken ct)
    {
        try
        {
            await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            var prior=await Set<RefundDecision>().AsNoTracking().SingleOrDefaultAsync(x=>x.Id==cmd.Id,ct);
            if(prior!=null)
            {
                if(prior.ActorId==actor.Id && prior.Action==cmd.Action && prior.Reason==cmd.Reason && prior.AmountIrr==amount &&
                    prior.Fingerprint==cmd.Fingerprint && prior.Revision==cmd.Revision+1 && (cmd.RefundId==null || prior.RefundId==cmd.RefundId)
                    && await Set<Refunds>().AnyAsync(x=>x.Id==prior.RefundId && x.PaymentId==cmd.PaymentId,ct))return;
                throw RefundConflict();
            }
            var f=await InspectRefund(cmd.RefundId??cmd.PaymentId,cmd.RefundId==null,ct);
            if(f.Payment.Id!=cmd.PaymentId || (f.Request?.Revision??0)!=cmd.Revision || f.Fingerprint!=cmd.Fingerprint ||
                f.Request!=null && amount!=f.Request.AmountIrr)throw RefundConflict();
            if(actor.Id==f.Payment.Owner || actor.Id==f.Payment.Guest || cmd.Action=="approve" &&
                (f.History.FirstOrDefault()?.ActorId==actor.Id || f.History.Any(x=>x.Action=="request" && x.ActorId==actor.Id)))
                throw new RequestError("این عملیات به مدیر مستقل نیاز دارد",403);
            if(!RefundHandler.Actions(actor,f,policy).Contains(cmd.Action))throw RefundConflict();
            if(cmd.Action=="request" && amount>f.Available)throw new RequestError("مبلغ از مانده مجاز بیشتر است");
            var now=DateTime.UtcNow;
            var r=f.Request;
            if(r==null)
            {
                r=new Refunds{PaymentId=cmd.PaymentId,BookingId=f.Payment.BookingId,CancellationId=f.CancellationId,
                    RequestKey="refund-"+cmd.Id.ToString("N"),Status="pending",AmountIrr=amount,CreatedUtc=now};
                Add(r);
            }
            r.Revision++;
            r.Stage=cmd.Action switch {"request" or "review"=>"reviewed","approve" or "simulate"=>"approved","hold"=>"held",
                "resume"=>"waiting","reject"=>"rejected",_=>throw RefundConflict()};
            if(cmd.Action=="reject")r.Status="failed";
            if(cmd.Action=="simulate")
            {
                var source=f.Source??throw RefundConflict();
                var funds=await Accounts().SingleAsync(x=>x.Wallet.Id==source.CreditId,ct);
                if(!policy.Demo || funds.Available<amount || funds.Pending!=null)throw RefundConflict();
                var payment=await Set<Payments>().SingleAsync(x=>x.Id==r.PaymentId,ct);
                var entry=new PaymentTransactions{PaymentId=payment.Id,Provider=payment.Provider,Kind="refund",Status="success",
                    AmountIrr=amount,ExternalId="SIM-"+r.Id.ToString("N"),CreatedUtc=now};
                Add(entry);
                Add(new LedgerTransfers{DebitId=source.CreditId,CreditId=source.DebitId,AmountIrr=amount,TransactionId=entry.Id,
                    PostedUtc=now,RequestKey="refund-post-"+r.Id.ToString("N")});
                r.Status="paid";
                r.TransactionId=entry.Id;
                payment.Status=f.Returned+amount==f.Captured?"refunded":"partial";
            }
            Add(new RefundDecision{Id=cmd.Id,RefundId=r.Id,Revision=r.Revision,ActorId=actor.Id,Reason=cmd.Reason,
                Action=cmd.Action,Fingerprint=f.Fingerprint,AmountIrr=amount,AtUtc=now});
            Add(new AuditEntry(Guid.NewGuid(),actor.Id,"refund."+cmd.Action,r.Id,now,""){Target=f.Payment.Guest,Revision=r.Revision});
            var label=RefundHandler.State(r) switch {"reviewed"=>"در انتظار تأیید دوم","approved"=>"در انتظار درگاه","paid"=>"بازگشت آزمایشی موفق",
                "rejected"=>"رد شد","held"=>"متوقف شد",_=>"در صف بررسی"};
            Add(new Notifications{UserId=f.Payment.Guest,Kind="refund."+r.Stage,Title="وضعیت استرداد",
                Body=r.Id.ToString("N")[..8]+" · "+label,CreatedUtc=now});
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch(DbUpdateConcurrencyException){throw RefundConflict();}
        catch(Exception e) when(e.GetBaseException() is SqlException {Number:1205 or 2601 or 2627} ||
            e.GetBaseException().Message.Contains("UNIQUE constraint failed") || e.GetBaseException().Message.Contains("database is locked"))
        {throw RefundConflict();}
    }
}
