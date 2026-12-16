using System.Data;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IWalletStore
{
    const int WalletPageSize=15;
    IQueryable<LedgerTransfers> Ledger=>Set<LedgerTransfers>().AsNoTracking();
    IQueryable<WalletRequest> Requests=>Set<WalletRequest>().AsNoTracking();

    sealed class WalletRow
    {
        public Wallets Wallet {get;init;}=null!;
        public string? Name {get;init;}
        public long Incoming {get;init;}
        public long Outgoing {get;init;}
        public long Reserved {get;init;}
        public Guid? Pending {get;init;}
        public long Balance=>checked(Incoming-Outgoing);
        public long Available=>Wallet.Frozen?0:Math.Max(0,checked(Balance-Reserved));
        public object View()=>new {Wallet.Id,Wallet.UserId,Wallet.Code,Wallet.Kind,Wallet.Frozen,Wallet.Revision,Wallet.CreatedUtc,
            Name,Pending,Incoming=Incoming.ToString(),Outgoing=Outgoing.ToString(),Balance=Balance.ToString(),
            Available=Available.ToString(),Reserved=Reserved.ToString()};
    }
    IQueryable<WalletRow> Accounts()=>
        from w in Set<Wallets>().AsNoTracking()
        join u in Set<Users>() on w.UserId equals u.Id into owners
        from u in owners.DefaultIfEmpty()
        select new WalletRow {
            Wallet=w, Name=u==null?null:u.DisplayName,
            Incoming=Ledger.Where(t=>t.CreditId==w.Id).Sum(t=>t.AmountIrr),
            Outgoing=Ledger.Where(t=>t.DebitId==w.Id).Sum(t=>t.AmountIrr),
            Reserved=Set<Settlements>().Where(s=>s.WalletId==w.Id && s.Status=="pending").Sum(s=>s.AmountIrr),
            Pending=Requests.Where(r=>r.WalletId==w.Id && r.Status=="pending").Select(r=>(Guid?)r.Id).FirstOrDefault()
        };
    public async Task<object> WalletList(WalletQuery query,CancellationToken ct)
    {
        await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
        var rows=Accounts();
        if(query.Kind!=null)rows=rows.Where(x=>x.Wallet.Kind==query.Kind);
        if(query.UserId!=null)rows=rows.Where(x=>x.Wallet.UserId==query.UserId);
        if(query.Q is {Length:>0} term)
        {
            Guid.TryParse(term,out var id);
            rows=rows.Where(x=>x.Wallet.Id==id || x.Wallet.Code.Contains(term) || x.Wallet.UserId==term ||
                (x.Name!=null && x.Name.Contains(term)));
        }
        rows=query.Status switch {
            "active"=>rows.Where(x=>!x.Wallet.Frozen),
            "frozen"=>rows.Where(x=>x.Wallet.Frozen),
            "negative"=>rows.Where(x=>x.Incoming<x.Outgoing),
            "pending"=>rows.Where(x=>x.Pending!=null),
            _=>rows
        };
        var total=await rows.CountAsync(ct);
        var frozen=await rows.CountAsync(x=>x.Wallet.Frozen,ct);
        var ids=rows.Select(x=>x.Wallet.Id);
        var pending=await Requests.CountAsync(x=>x.Status=="pending" && ids.Contains(x.WalletId),ct);
        var customerIds=rows.Where(x=>x.Wallet.Kind=="guest" || x.Wallet.Kind=="host").Select(x=>x.Wallet.Id);
        var balance=await Ledger.Where(x=>customerIds.Contains(x.CreditId)).SumAsync(x=>x.AmountIrr,ct)
                   -await Ledger.Where(x=>customerIds.Contains(x.DebitId)).SumAsync(x=>x.AmountIrr,ct);
        var reserved=await Set<Settlements>().Where(x=>x.Status=="pending" && customerIds.Contains(x.WalletId)).SumAsync(x=>x.AmountIrr,ct);
        var items=await rows.OrderBy(x=>x.Wallet.Code).Skip((query.Page-1)*WalletPageSize).Take(WalletPageSize).ToArrayAsync(ct);
        await tx.CommitAsync(ct);
        return new {total,frozen,pending,Balance=balance.ToString(),Reserved=reserved.ToString(),
            query.Page,Size=WalletPageSize,Items=items.Select(x=>x.View())};
    }

    public async Task<object> WalletQueue(string? status,Guid? walletId,int page,bool reasons,CancellationToken ct)
    {
        var rows=Requests;
        if(status!=null)rows=rows.Where(x=>x.Status==status);
        if(walletId!=null)rows=rows.Where(x=>x.WalletId==walletId);
        var total=await rows.CountAsync(ct);
        var items=await (from r in rows join w in Set<Wallets>() on r.WalletId equals w.Id
            orderby r.CreatedUtc descending,r.Id descending
            select new {r.Id,r.WalletId,w.Code,w.UserId,w.Kind,r.Revision,r.Status,r.Operation,r.RequestedBy,r.CreatedUtc,
                Direction=r.Operation=="reverse"?Ledger.Where(t=>t.Id==r.OriginalId).Select(t=>t.CreditId==r.WalletId?"debit":"credit").FirstOrDefault():
                    r.AmountIrr>0?r.Operation:null,
                r.DecidedBy,r.DecidedUtc,r.OriginalId,r.TransferId,r.PlatformId,AmountIrr=r.AmountIrr.ToString(),
                Reason=reasons?r.Reason:null,DecisionReason=reasons?r.DecisionReason:null})
            .Skip((page-1)*WalletPageSize).Take(WalletPageSize).ToArrayAsync(ct);
        return new {total,page,Size=WalletPageSize,items};
    }

    public async Task<Statement> WalletStatement(Guid id,WalletFilter f,bool export,CancellationToken ct)
    {
        if(!await Set<Wallets>().AnyAsync(w=>w.Id==id,ct))throw Missing();
        var rows=Ledger.Where(t=>t.CreditId==id || t.DebitId==id);
        if(f.Direction=="credit")rows=rows.Where(t=>t.CreditId==id);
        if(f.Direction=="debit")rows=rows.Where(t=>t.DebitId==id);
        if(f.Start is {} start)rows=rows.Where(t=>t.PostedUtc>=start);
        if(f.End is {} end)rows=rows.Where(t=>t.PostedUtc<end);
        if(f.Q is {Length:>0} term)
        {
            Guid.TryParse(term,out var key);
            rows=rows.Where(t=>t.Id==key || t.TransactionId==key || t.CommissionId==key || t.SettlementId==key ||
                Set<Wallets>().Any(w=>w.Id==(t.CreditId==id?t.DebitId:t.CreditId) && w.Code.Contains(term)));
        }
        var total=await rows.CountAsync(ct);
        if(export && total>5000)throw new RequestError("فیلتر را به حداکثر ۵۰۰۰ ردیف محدود کنید");
        var items=await (from t in rows
            join w in Set<Wallets>() on (t.CreditId==id?t.DebitId:t.CreditId) equals w.Id
            orderby t.PostedUtc descending,t.Id descending
            select new WalletEntry(t.Id,w.Code,t.CreditId==id?"credit":"debit",t.AmountIrr.ToString(),t.PostedUtc,
                t.TransactionId,t.SettlementId,t.CommissionId,Requests.Where(r=>r.TransferId==t.Id).Select(x=>x.OriginalId).FirstOrDefault(),
                Requests.Any(x=>x.WalletId==id && x.TransferId==t.Id && x.OriginalId==null) &&
                !Requests.Any(x=>x.OriginalId==t.Id && (x.Status=="approved" || x.Status=="pending"))))
            .Skip(export?0:(f.Page-1)*WalletPageSize).Take(export?5001:WalletPageSize).ToArrayAsync(ct);
        if(export && items.Length!=total)throw Conflict();
        return new(total,f.Page,items);
    }
    public async Task<object> WalletDetail(Guid id,WalletFilter f,bool reasons,WalletPolicy policy,CancellationToken ct)
    {
        await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
        var row=await Accounts().SingleOrDefaultAsync(x=>x.Wallet.Id==id,ct)??throw Missing();
        var statement=await WalletStatement(id,f,false,ct);
        var history=await WalletQueue(null,id,1,reasons,ct);
        var adjustments=policy.AdjustmentCode!=null && await Set<Wallets>().AnyAsync(w=>w.Code==policy.AdjustmentCode &&
            w.UserId==null && w.Kind=="platform" && !w.Frozen,ct);
        await tx.CommitAsync(ct);
        return new {Item=row.View(),statement,history,adjustments};
    }
    static RequestError Missing()=>new("کیف پول یا درخواست پیدا نشد",404);
    static RequestError Conflict()=>new("اطلاعات کیف پول تغییر کرده یا درخواست دیگری در جریان است. صفحه را تازه کنید",409);
}
