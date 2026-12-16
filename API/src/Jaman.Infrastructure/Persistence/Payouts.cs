using System.Data;
using System.Security.Cryptography;
using System.Text.Json;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IPayoutStore
{
    static string BankSuffix(string value)=>value.Length==4 && value.All(char.IsAsciiDigit)?value:"";
    public async Task<PayoutPage> PayoutList(PayoutFilter f,bool export,CancellationToken ct)
    {
        const int size=15;
        var q=f.Query;
        var rows=from s in Set<Settlements>().AsNoTracking()
            join u in Set<Users>() on s.UserId equals u.Id
            join w in Set<Wallets>() on s.WalletId equals w.Id
            join b in Set<BankAccounts>() on s.BankAccountId equals b.Id
            select new {s.Id,s.UserId,u.DisplayName,w.Code,b.LastFour,s.AmountIrr,s.CreatedUtc,s.PaidUtc,s.Revision,
                State=s.Status=="pending"?s.Stage:s.Status=="cancelled" && s.Stage=="rejected"?"rejected":s.Status,
                Verified=b.ArchivedUtc==null && b.VerifiedUtc!=null && b.UserId==s.UserId,
                Items=Set<SettlementItems>().Count(i=>i.SettlementId==s.Id)};
        if(q.HostId!=null)rows=rows.Where(x=>x.UserId==q.HostId);
        if(q.Status!=null)rows=rows.Where(x=>x.State==q.Status);
        if(f.Start is {} start)rows=rows.Where(x=>x.CreatedUtc>=start);
        if(f.End is {} end)rows=rows.Where(x=>x.CreatedUtc<end);
        if(q.Q is {Length:>0} term)
        {
            Guid.TryParse(term,out var id);
            var prefix=term.Length==8 && term.All(char.IsAsciiHexDigit)?term.ToLowerInvariant():"!";
            rows=rows.Where(x=>x.Id==id || x.Id.ToString().ToLower().StartsWith(prefix) ||
                x.LastFour==term || x.UserId==term || x.DisplayName.Contains(term) || x.Code.Contains(term) ||
                Set<SettlementItems>().Any(i=>i.SettlementId==x.Id && (i.BookingId==id ||
                    Bookings.Any(b=>b.Id==i.BookingId && b.Title.Replace("ي","ی").Replace("ك","ک").Contains(term)))));
        }
        var groups=await rows.GroupBy(x=>x.State).Select(g=>new{State=g.Key,Count=g.Count(),Amount=g.Sum(x=>x.AmountIrr)}).ToArrayAsync(ct);
        var total=groups.Sum(x=>x.Count);
        if(export && total>5000)throw new RequestError("فیلترها را به حداکثر ۵۰۰۰ ردیف محدود کنید");
        var page=await rows.OrderByDescending(x=>x.CreatedUtc).ThenByDescending(x=>x.Id)
            .Skip(export?0:(q.Page-1)*size).Take(export?5001:size).ToArrayAsync(ct);
        if(export && page.Length!=total)throw StalePayout();
        return new(total,q.Page,size,groups.Select(g=>new{g.State,g.Count,AmountIrr=g.Amount.ToString()}),
            page.Select(x=>new PayoutRow(x.Id,x.UserId,x.DisplayName,x.Code,BankSuffix(x.LastFour),x.AmountIrr.ToString(),
                x.State,x.Revision,x.CreatedUtc,x.PaidUtc,x.Items,x.Verified && BankSuffix(x.LastFour)!="")).ToArray());
    }

    public async Task<PayoutFile> PayoutReview(Guid id,PayoutPolicy policy,DateOnly today,CancellationToken ct)
    {
        await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
        var file=await InspectPayout(id,policy,today,ct);
        await tx.CommitAsync(ct);
        return file;
    }
    static string Digest(object data)=>Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(data)));
    async Task<PayoutFile> InspectPayout(Guid id,PayoutPolicy policy,DateOnly today,CancellationToken ct)
    {
        var s=await Set<Settlements>().SingleOrDefaultAsync(x=>x.Id==id,ct)??throw new RequestError("درخواست تسویه پیدا نشد",404);
        var history=await Set<PayoutDecision>().AsNoTracking().Where(x=>x.SettlementId==id).OrderByDescending(x=>x.Revision).ToArrayAsync(ct);
        var bank=await Set<BankAccounts>().AsNoTracking().SingleAsync(b=>b.Id==s.BankAccountId,ct);
        var suffix=BankSuffix(bank.LastFour);
        var owner=await Set<Users>().Where(u=>u.Id==s.UserId).Select(u=>u.DisplayName).SingleAsync(ct);
        var verified=await Set<HostProfiles>().Where(x=>x.UserId==s.UserId).Select(x=>x.VerifiedUtc).SingleOrDefaultAsync(ct);
        var active=await SellingHosts.ContainsAsync(s.UserId,ct);
        var risk=await Set<FraudCase>().AnyAsync(x=>x.UserId==s.UserId &&
            (x.Status=="new" || x.Status=="review" || x.Status=="confirmed" || x.Status=="appealed" || x.Status=="upheld"),ct);
        var w=await Accounts().SingleAsync(x=>x.Wallet.Id==s.WalletId,ct);
        var posted=await Ledger.AnyAsync(x=>x.SettlementId==id,ct);
        var other=w.Reserved-(s.Status=="pending"?s.AmountIrr:0L);
        var cover=w.Wallet.Frozen?0:Math.Max(0,w.Balance-other);
        var lines=await (from i in Set<SettlementItems>().AsNoTracking()
            join b in Bookings on i.BookingId equals b.Id
            join stay in Stays on b.StayId equals stay.Id
            join commission in Set<Commissions>() on b.Id equals commission.BookingId into fees
            from fee in fees.DefaultIfEmpty()
            where i.SettlementId==id orderby i.BookingId
            select new PayoutBasis(i.BookingId,i.AmountIrr,i.Released,b.Title,b.TotalIrr,b.Status,b.Departure,stay.Owner,
                fee==null?(long?)null:fee.AmountIrr,fee==null?null:fee.BaseIrr,fee==null?(Guid?)null:fee.Id)).ToArrayAsync(ct);
        var ids=lines.Select(x=>x.BookingId).ToArray();
        var (items,unresolved,payments,captures,movements)=await PayoutEvidence(s.WalletId,lines,ct);
        var checks=new List<PayoutCheck>{
            new("مالک فعال و احراز هویت شده",active && verified.HasValue && verified<=DateTime.UtcNow),
            new("حساب بانکی تأییدشده به نام مالک",bank.UserId==s.UserId && bank.ArchivedUtc==null && bank.VerifiedUtc.HasValue &&
                bank.VerifiedUtc<=DateTime.UtcNow && suffix!="" && !string.IsNullOrWhiteSpace(bank.ProviderToken)),
            new("کیف پول فعال مالک بدون درخواست باز",w.Wallet.UserId==s.UserId && w.Wallet.Kind=="host" && !w.Wallet.Frozen && w.Pending==null),
            new("پوشش مبلغ پس از کسر سایر درخواست‌ها",cover>=s.AmountIrr),
            new("نبود پرونده ریسک حل‌نشده",!risk),
            new("برابری مجموع ردیف‌ها با مبلغ درخواست",lines.Length>0 && lines.Sum(x=>(decimal)x.AmountIrr)==s.AmountIrr),
            new("اتمام اقامت و مهلت قرارداد برای همه رزروهای مالک",lines.Length>0 &&
                lines.All(x=>x.Owner==s.UserId && x.Status=="confirmed" && !x.Released && x.Departure<=today.AddDays(-policy.DelayDays))),
            new("تطبیق دریافت، کمیسیون و سند خالص کیف پول",items.Count>0 && items.All(x=>x.Matched)),
            new("نبود استرداد یا تراکنش تعیین‌تکلیف‌نشده",unresolved.Count==0),
            new("نبود سند پرداخت قبلی",!posted && s.PaidUtc==null)
        };
        if(await Set<Dispute>().AnyAsync(x=>ids.Contains(x.BookingId)&&x.State=="finance",ct))
            checks.Add(new("تعیین تکلیف ارجاع مالی اختلاف مالک و مسافر",false));
        // Exclude the workflow stage so two reviewers sign identical financial data.
        var fingerprint=Digest(new{s.Id,s.UserId,s.AmountIrr,s.WalletId,s.BankAccountId,s.CreatedUtc,
            bank.ProviderToken,bank.VerifiedUtc,suffix,verified,w.Wallet.Revision,w.Balance,w.Reserved,
            lines,payments,captures,movements,checks,policy.DelayDays});
        if(s.Stage is "reviewed" or "approved")
            checks.Add(new("عدم تغییر اطلاعات پس از بررسی",history.FirstOrDefault()?.Fingerprint==fingerprint));
        return new(s,owner,w.Wallet.Code,suffix,w.Balance.ToString(),w.Reserved.ToString(),cover.ToString(),
            fingerprint,items.ToArray(),checks.ToArray(),history,posted);
    }

    sealed record PayoutBasis(Guid BookingId,long AmountIrr,bool Released,string Title,long TotalIrr,
        string Status,DateOnly Departure,string Owner,long? Fee,long? Base,Guid? CommissionId);

    async Task<(List<PayoutItem>,HashSet<Guid>,MoneyRow[],object,object)> PayoutEvidence(
        Guid walletId,PayoutBasis[] lines,CancellationToken ct)
    {
        var ids=lines.Select(x=>x.BookingId).ToArray();
        var payments=await MoneyRows(false).Where(x=>ids.Contains(x.BookingId)).OrderBy(x=>x.Id).ToArrayAsync(ct);
        var payIds=payments.Select(x=>x.Id).ToArray();
        var captures=await Set<PaymentTransactions>().Where(t=>payIds.Contains(t.PaymentId) && t.Kind=="capture" && t.Status=="success")
            .OrderBy(t=>t.Id).Select(t=>new{t.Id,t.PaymentId,t.AmountIrr}).ToArrayAsync(ct);
        var captureIds=captures.Select(x=>x.Id).ToArray();
        var feeIds=lines.Where(x=>x.CommissionId.HasValue).Select(x=>x.CommissionId!.Value).ToArray();
        var movements=await Ledger.Where(l=>(l.CreditId==walletId || l.DebitId==walletId) &&
            ((l.TransactionId.HasValue && captureIds.Contains(l.TransactionId.Value)) ||
             (l.CommissionId.HasValue && feeIds.Contains(l.CommissionId.Value))))
            .OrderBy(l=>l.Id).Select(x=>new{x.Id,x.TransactionId,x.CommissionId,x.CreditId,x.DebitId,x.AmountIrr}).ToArrayAsync(ct);
        var refunds=await Set<Refunds>().Where(x=>ids.Contains(x.BookingId) && x.Status!="failed")
            .Select(x=>x.BookingId).Distinct().ToArrayAsync(ct);
        var pending=await Set<PaymentTransactions>().Where(x=>payIds.Contains(x.PaymentId) && x.Status=="pending")
            .Select(x=>x.PaymentId).Distinct().ToArrayAsync(ct);
        var unresolved=refunds.Concat(payments.Where(p=>pending.Contains(p.PaymentId)).Select(p=>p.BookingId)).ToHashSet();
        var items=new List<PayoutItem>();
        foreach(var line in lines)
        {
            var attempts=payments.Where(x=>x.BookingId==line.BookingId).ToArray();
            var paid=attempts.Where(x=>x.Status=="paid").ToArray();
            var payment=paid.Length==1?paid[0]:null;
            var refs=captures.Where(x=>x.PaymentId==payment?.Id).Select(x=>x.Id).ToHashSet();
            var postedNet=movements.Where(x=>x.TransactionId.HasValue?refs.Contains(x.TransactionId.Value):
                x.CommissionId.HasValue && x.CommissionId==line.CommissionId)
                .Sum(x=>x.CreditId==walletId?(decimal)x.AmountIrr:-x.AmountIrr);
            var matched=payment!=null && refs.Count>0 && postedNet==line.AmountIrr &&
                attempts.All(x=>!x.Mismatch && x.Review is not ("open" or "escalated") && x.Status is "paid" or "failed" or "expired") &&
                line.Fee.HasValue && (line.Base==null || line.Base==line.TotalIrr) && line.TotalIrr-line.Fee==line.AmountIrr;
            items.Add(new(line.BookingId,line.Title,line.Departure,line.TotalIrr.ToString(),line.Fee?.ToString(),
                line.AmountIrr.ToString(),payment?.Id,matched));
        }
        return (items,unresolved,payments,captures,movements);
    }

    static RequestError StalePayout()=>new("اطلاعات تسویه تغییر کرده است. پرونده را دوباره باز کنید",409);
    public async Task ApplyPayout(Actor actor,PayoutCommand command,PayoutPolicy policy,DateOnly today,CancellationToken ct)
    {
        try
        {
            await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            var previous=await Set<PayoutDecision>().AsNoTracking().SingleOrDefaultAsync(x=>x.Id==command.Id,ct);
            if(previous!=null)
            {
                if(previous.ActorId==actor.Id && previous.Action==command.Action && previous.SettlementId==command.SettlementId &&
                    previous.Revision==command.Revision+1 && previous.Fingerprint==command.Fingerprint && previous.Reason==command.Reason)return;
                throw StalePayout();
            }
            var file=await InspectPayout(command.SettlementId,policy,today,ct);
            var s=file.Request;
            if(s.Revision!=command.Revision || command.Fingerprint!=file.Fingerprint)throw StalePayout();
            if(actor.Id==s.UserId || command.Action=="approve" && file.History.FirstOrDefault()?.ActorId==actor.Id)
                throw new RequestError("تأیید نهایی باید توسط مدیر مستقل انجام شود",403);
            if(!PayoutHandler.Actions(actor,file,policy).Contains(command.Action))throw new RequestError("شرایط این تصمیم برقرار نیست",409);
            s.Stage=command.Action switch {"review"=>"reviewed","approve"=>"approved","hold"=>"held","resume"=>"waiting","reject"=>"rejected",_=>throw StalePayout()};
            if(s.Stage=="rejected")
            {
                s.Status="cancelled";
                await Set<SettlementItems>().Where(x=>x.SettlementId==s.Id).ExecuteUpdateAsync(b=>b.SetProperty(x=>x.Released,true),ct);
            }
            var now=DateTime.UtcNow;
            s.Revision++;
            Add(new PayoutDecision{Id=command.Id,SettlementId=s.Id,Revision=s.Revision,ActorId=actor.Id,Action=command.Action,
                Reason=command.Reason,AmountIrr=s.AmountIrr,LastFour=file.LastFour,Fingerprint=file.Fingerprint,AtUtc=now});
            Add(new AuditEntry(Guid.NewGuid(),actor.Id,"payout."+command.Action,s.Id,now,""){Target=s.UserId,Revision=s.Revision});
            var text=s.Stage switch {"approved"=>"درخواست تسویه تأیید شد و در انتظار پرداخت است.","rejected"=>"درخواست تسویه رد شد و مبلغ آزاد شد.",
                "held"=>"بررسی تسویه متوقف شده است.","reviewed"=>"بررسی اولیه تسویه انجام شد.","waiting"=>"درخواست دوباره در صف بررسی است.",_=>""};
            Add(new Notifications{UserId=s.UserId,Kind="payout."+s.Stage,Title="وضعیت تسویه",Body=text+" "+s.Id.ToString("N")[..8],CreatedUtc=now});
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch(DbUpdateConcurrencyException){throw StalePayout();}
        catch(Exception e) when(e.GetBaseException() is SqlException {Number:1205 or 2601 or 2627} ||
            e.GetBaseException().Message.Contains("UNIQUE constraint failed") || e.GetBaseException().Message.Contains("database is locked"))
        {throw StalePayout();}
    }
}
