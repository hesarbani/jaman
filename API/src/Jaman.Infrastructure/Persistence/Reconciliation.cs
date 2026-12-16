using System.Data;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IReconciliationStore
{
    public async Task<object> Runs(BankQuery q,CancellationToken ct)
    {
        const int size=15;
        var runs=Set<ReconciliationRun>().AsNoTracking();
        if(q.Provider is {Length:>0} term)runs=runs.Where(x=>x.Provider.Contains(term));
        if(q.From!=null)runs=runs.Where(x=>x.Day>=q.From);
        if(q.To!=null)runs=runs.Where(x=>x.Day<=q.To);
        if(q.State!=null)runs=runs.Where(x=>x.State==q.State);
        var total=await runs.CountAsync(ct);
        var rows=await runs.OrderByDescending(x=>x.CreatedUtc).ThenBy(x=>x.Id).Skip(size*(q.Page-1)).Take(size)
            .Select(r=>new{r.Id,r.Day,r.Provider,r.Source,r.State,r.Version,r.CreatedBy,r.CreatedUtc,
                Count=Set<ReconciliationLine>().Count(l=>l.RunId==r.Id),
                Errors=Set<ReconciliationLine>().Count(l=>l.RunId==r.Id && l.Issue!="matched"),
                Pending=Set<ReconciliationLine>().Count(l=>l.RunId==r.Id && (l.State=="open" || l.State=="reviewed"))}).ToArrayAsync(ct);
        var lines=Set<ReconciliationLine>().Where(l=>runs.Any(r=>r.Id==l.RunId && r.State!="archived"));
        var summary=await lines.GroupBy(x=>x.State).Select(g=>new{State=g.Key,Count=g.Count()}).ToArrayAsync(ct);
        var providers=await Set<PaymentTransactions>().Select(x=>x.Provider).Distinct().OrderBy(x=>x).Take(200).ToArrayAsync(ct);
        return new{items=rows,total,size,q.Page,summary,providers};
    }

    async Task<LocalEntry[]> DailyEntries(BankStatement s,CancellationToken ct)
    {
        var start=ActivityHandler.Midnight(s.Day);
        var end=ActivityHandler.Midnight(s.Day.AddDays(1));
        if(s.Source=="payout")
        {
            var paid=await Set<Settlements>().AsNoTracking().Where(x=>x.Status=="paid" && x.PaidUtc>=start && x.PaidUtc<end)
                .Select(x=>new{x.Id,x.AmountIrr,Net=
                    Set<LedgerTransfers>().Where(l=>l.SettlementId==x.Id && l.DebitId==x.WalletId).Sum(l=>l.AmountIrr)-
                    Set<LedgerTransfers>().Where(l=>l.SettlementId==x.Id && l.CreditId==x.WalletId).Sum(l=>l.AmountIrr)}).Take(DailyMatch.Limit+1).ToArrayAsync(ct);
            return paid.Select(x=>new LocalEntry(x.Id,x.Id.ToString(),"payout",x.AmountIrr,x.AmountIrr==x.Net)).ToArray();
        }
        var entries=await (from t in Set<PaymentTransactions>().AsNoTracking()
            join p in Set<Payments>() on t.PaymentId equals p.Id
            where t.Provider==s.Provider && t.CreatedUtc>=start && t.CreatedUtc<end && t.Status=="success" &&
                (t.Kind=="capture" || t.Kind=="refund")
            select new LocalEntry(t.Id,t.ExternalId,t.Kind,t.AmountIrr,t.Provider==p.Provider &&
                (t.Kind=="capture"?p.AmountIrr==t.AmountIrr && (p.Status=="paid" || p.Status=="partial" || p.Status=="refunded"):
                (p.Status=="partial" || p.Status=="refunded") && Set<Refunds>().Any(r=>r.TransactionId==t.Id &&
                    r.Status=="paid" && r.AmountIrr==t.AmountIrr)))).Take(DailyMatch.Limit+1).ToArrayAsync(ct);
        return entries;
    }
    public async Task<ReconciliationPreview> Preview(BankStatement s,Guid id,CancellationToken ct)
    {
        var report=DailyMatch.Parse(s);
        if(s.Source!="payout" && !await Set<PaymentTransactions>().AnyAsync(x=>x.Provider==s.Provider,ct))
            throw new RequestError("شناسه درگاه در جامان ثبت نشده است");
        var local=await DailyEntries(s,ct);
        var previous=await Set<ReconciliationRun>().SingleOrDefaultAsync(x=>x.Day==s.Day && x.Provider==s.Provider &&
            x.Source==s.Source && x.State!="archived",ct);
        return new(previous,DailyMatch.Compare(id,s,report,local),DailyMatch.Hash(s,report,local));
    }
    public async Task<ReconciliationFile> File(Guid id,CancellationToken ct)
    {
        var run=await Set<ReconciliationRun>().SingleOrDefaultAsync(x=>x.Id==id,ct)??throw new RequestError("گزارش یافت نشد",404);
        var lines=await Set<ReconciliationLine>().Where(x=>x.RunId==id).OrderBy(x=>x.Position).ToArrayAsync(ct);
        var history=await Set<ReconciliationEvent>().AsNoTracking().Where(x=>x.RunId==id).OrderByDescending(x=>x.Revision).ToArrayAsync(ct);
        var s=new BankStatement(run.Day,run.Source,run.Provider,"");
        var report=lines.Where(x=>x.ReportIrr.HasValue).Select(x=>new BankEntry(x.Reference,x.ReportKind!,x.ReportIrr!.Value)).ToArray();
        var stale=run.State!="archived" && DailyMatch.Hash(s,report,await DailyEntries(s,ct))!=run.Fingerprint;
        return new(run,lines,history,stale);
    }
    static RequestError BankConflict()=>new("گزارش تکراری یا تغییر کرده است. اطلاعات را به‌روز کنید",409);
    public async Task SaveReconciliation(Actor actor,BankCommand cmd,CancellationToken ct)
    {
        try
        {
            await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            var prior=await Set<ReconciliationEvent>().AsNoTracking().SingleOrDefaultAsync(x=>x.Id==cmd.Id,ct);
            if(prior!=null)
            {
                if(prior.ActorId==actor.Id && prior.RunId==cmd.RunId && prior.Action==cmd.Action && prior.LineId==cmd.LineId &&
                    prior.Reason==cmd.Reason && (cmd.Action=="import"
                        ?await Set<ReconciliationRun>().AnyAsync(x=>x.Id==cmd.RunId && x.Fingerprint==cmd.Fingerprint,ct)
                        :prior.Revision==cmd.Revision+1))return;
                throw BankConflict();
            }
            var now=DateTime.UtcNow;
            void Record(ReconciliationRun r,string action,Guid key,Guid? lineId)
            {
                r.Revision++;
                Add(new ReconciliationEvent{Id=key,RunId=r.Id,Revision=r.Revision,ActorId=actor.Id,Action=action,
                    Reason=cmd.Reason,LineId=lineId,AtUtc=now});
                Add(new AuditEntry(Guid.NewGuid(),actor.Id,"reconciliation."+action,r.Id,now,""){Revision=r.Revision,Target=lineId?.ToString()});
            }
            if(cmd.Action=="import")
            {
                var s=cmd.Statement!;
                var result=await Preview(s,cmd.RunId,ct);
                var prev=result.Previous;
                if(result.Fingerprint!=cmd.Fingerprint || prev?.Fingerprint==result.Fingerprint || prev?.Id!=cmd.PreviousId ||
                    (prev?.Revision??0)!=cmd.Revision)throw BankConflict();
                if(prev!=null)
                {
                    if(!actor.Can("reconciliation.approve"))throw new RequestError("نسخه جایگزین به مجوز تأیید نیاز دارد",403);
                    if(prev.State=="closed")throw new RequestError("ابتدا گزارش قبلی را بازگشایی کنید",409);
                    prev.State="archived";
                    Record(prev,"archive",Guid.NewGuid(),null);
                    await SaveChangesAsync(ct);
                }
                var run=new ReconciliationRun{Id=cmd.RunId,Provider=s.Provider,Source=s.Source,Day=s.Day,
                    CreatedBy=actor.Id,CreatedUtc=now,Fingerprint=result.Fingerprint,Version=(prev?.Version??0)+1};
                Record(run,"import",cmd.Id,null);
                Add(run);
                AddRange(result.Lines);
            }
            else
            {
                var file=await File(cmd.RunId,ct);
                var r=file.Run;
                if(r.Revision!=cmd.Revision)throw BankConflict();
                var line=cmd.LineId.HasValue?file.Lines.SingleOrDefault(x=>x.Id==cmd.LineId)??throw new RequestError("ردیف یافت نشد",404):null;
                if(!ReconciliationHandler.Actions(actor,file,line).Contains(cmd.Action))
                    throw new RequestError("مرحله، استقلال مدیر یا وضعیت اسناد اجازه این تصمیم را نمی‌دهد",409);
                if(line!=null)line.State=cmd.Action switch {"review"=>"reviewed","resolve"=>"resolved","return"=>"open",_=>throw BankConflict()};
                else r.State=cmd.Action=="close"?"closed":"open";
                Record(r,cmd.Action,cmd.Id,cmd.LineId);
            }
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch(DbUpdateConcurrencyException){throw BankConflict();}
        catch(Exception e) when(e.GetBaseException() is SqlException {Number:1205 or 2601 or 2627} ||
            e.GetBaseException().Message.Contains("UNIQUE constraint failed") || e.GetBaseException().Message.Contains("database is locked"))
        {throw BankConflict();}
    }
}
