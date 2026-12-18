using System.Data;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IGuestPaymentStore
{
    public async Task<PaymentContext> PaymentContext(Guid id,string guest,bool locked,CancellationToken ct)
    {
        var query=locked&&Database.IsSqlServer()
            ?Bookings.FromSqlInterpolated($"SELECT * FROM [Bookings] WITH (UPDLOCK,HOLDLOCK) WHERE [Id]={id}")
            :Bookings.AsQueryable();
        var booking=await query.AsNoTracking().SingleOrDefaultAsync(x=>x.Id==id&&x.Guest==guest,ct)
            ??throw new RequestError("رزرو پیدا نشد",404);
        var attempts=Set<Payments>().Where(x=>x.BookingId==id);
        var rows=Set<PaymentTransactions>().Where(t=>attempts.Any(x=>x.Id==t.PaymentId));
        return new(booking,await (locked?attempts:attempts.AsNoTracking()).ToListAsync(ct),
            await (locked?rows:rows.AsNoTracking()).ToListAsync(ct),await HasVisit(id,ct),
            await Set<PaymentReview>().AnyAsync(r=>(r.State=="open"||r.State=="escalated")&&attempts.Any(x=>x.Id==r.PaymentId)
                &&!Set<PaymentReview>().Any(later=>later.PaymentId==r.PaymentId&&later.Revision>r.Revision),ct));
    }

    public async Task<T> PaymentChange<T>(Guid id,string guest,Func<PaymentContext,Task<T>> action,CancellationToken ct)
    {
        try
        {
            await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            var context=await PaymentContext(id,guest,true,ct);
            var result=await action(context);
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            ChangeTracker.Clear();
            return result;
        }
        catch(Exception ex) when(ex is DbUpdateConcurrencyException ||
            ex.GetBaseException() is SqlException { Number:1205 or 2601 or 2627 } ||
            ex.GetBaseException().Message.Contains("UNIQUE constraint failed") ||
            ex.GetBaseException().Message.Contains("database is locked"))
        {
            throw new RequestError("وضعیت تراکنش تغییر کرده است. قبل از پرداخت مجدد، وضعیت را استعلام کنید.",409);
        }
    }

    public void RecordPaymentEvent(Payments payment,string guest,string action,DateTime now,PaymentTransactions? entry=null)
    {
        if(action=="started")Add(payment);
        if(entry!=null)Add(entry);
        Add(new AuditEntry(Guid.NewGuid(),guest,"payment."+action,payment.Id,now,""){ActorRole="guest"});
    }

    public async Task PostCapture(PaymentContext context,PaymentTransactions entry,bool review,CancellationToken ct)
    {
        var b=context.Booking;
        var owner=await Stays.Where(x=>x.Id==b.StayId).Select(x=>x.Owner).SingleAsync(ct);
        var fee=await Set<Commissions>().AsNoTracking().SingleOrDefaultAsync(x=>x.BookingId==b.Id,ct);
        if(fee!=null&&(fee.AmountIrr<0||fee.AmountIrr>entry.AmountIrr||fee.BaseIrr!=null&&fee.BaseIrr!=entry.AmountIrr))review=true;
        async Task<Wallets> Account(string kind,string? user=null)
        {
            var existing=await Set<Wallets>().SingleOrDefaultAsync(w=>w.Kind==kind&&w.UserId==user,ct);
            if(existing!=null)return existing;
            var account=new Wallets{Kind=kind,UserId=user,Code="JP-"+Guid.NewGuid().ToString("N"),CreatedUtc=entry.CreatedUtc};
            Add(account);
            return account;
        }
        var clearing=await Account("clearing");
        void Credit(Wallets to,long amount,string part)
        {
            if(amount>0)Add(new LedgerTransfers{DebitId=clearing.Id,CreditId=to.Id,AmountIrr=amount,
                TransactionId=entry.Id,RequestKey="capture-"+part+"-"+entry.PaymentId.ToString("N"),PostedUtc=entry.CreatedUtc});
        }
        if(review)
        {
            Credit(await Account("platform"),entry.AmountIrr,"review");
            Add(new PaymentReview{PaymentId=entry.PaymentId,ActorId=b.Guest,State="open",Revision=1,
                Reason="دریافت پس از تغییر وضعیت رزرو یا مغایرت مبلغ؛ نیازمند رسیدگی مالی",CreatedUtc=entry.CreatedUtc});
        }
        else
        {
            var commission=fee?.AmountIrr??0;
            Credit(await Account("host",owner),entry.AmountIrr-commission,"host");
            if(commission>0)Credit(await Account("platform"),commission,"commission");
        }
        void Notify(string user,string body)=>Add(new Notifications{UserId=user,Kind="booking.payment",Title="پرداخت رزرو",
            Body=body+" · "+b.Title,CreatedUtc=entry.CreatedUtc});
        Notify(b.Guest,review?"وجه دریافت شد و در انتظار بررسی مالی است":"پرداخت تأیید شد");
        if (sms != null) pendingPayments.Add((b, owner, review));
        if(!review)Notify(owner,"پرداخت مسافر تأیید شد");
    }
}
