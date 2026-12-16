using System.Data;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext
{
    public async Task WalletChange(Actor actor,WalletCommand cmd,long amount,WalletPolicy policy,CancellationToken ct)
    {
        try
        {
            await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            if(cmd.Action=="create")await OpenAccount(actor,cmd,ct);
            else if(cmd.Action is "approve" or "reject" or "cancel")await Decide(actor,cmd,policy,ct);
            else await Propose(actor,cmd,amount,policy,ct);
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch(DbUpdateConcurrencyException){throw Conflict();}
        catch(Exception e) when(e.GetBaseException() is SqlException {Number:1205 or 2601 or 2627 or 51003} ||
            e.GetBaseException().Message.Contains("UNIQUE constraint failed") || e.GetBaseException().Message.Contains("database is locked"))
        {throw Conflict();}
    }

    async Task OpenAccount(Actor actor,WalletCommand cmd,CancellationToken ct)
    {
        var old=await Set<Wallets>().AsNoTracking().SingleOrDefaultAsync(w=>w.Id==cmd.Id,ct);
        if(old!=null)
        {
            if(old.UserId==cmd.UserId && old.Kind==cmd.Kind && await Set<AuditEntry>().AnyAsync(x=>x.ResourceId==old.Id &&
                x.Action=="wallet.create" && x.ActorId==actor.Id && x.Reason==cmd.Reason,ct))return;
            throw Conflict();
        }
        var owner=await Set<UserRoles>().Where(x=>x.UserId==cmd.UserId && x.RoleId==cmd.Kind).Select(x=>x.UserId).SingleOrDefaultAsync(ct);
        if(owner==null)throw new RequestError("حساب با این شناسه و نقش پیدا نشد",404);
        if(await Set<Wallets>().AnyAsync(x=>x.UserId==owner && x.Kind==cmd.Kind,ct))throw new RequestError("این کیف پول از قبل وجود دارد",409);
        var wallet=new Wallets{Id=cmd.Id,Kind=cmd.Kind!,UserId=owner,Code="W-"+cmd.Id.ToString("N")[..12].ToUpperInvariant(),CreatedUtc=DateTime.UtcNow};
        Add(wallet);
        Add(new AuditEntry(Guid.NewGuid(),actor.Id,"wallet.create",wallet.Id,wallet.CreatedUtc,cmd.Reason){Target=wallet.Code});
    }

    async Task Propose(Actor actor,WalletCommand cmd,long amount,WalletPolicy policy,CancellationToken ct)
    {
        var old=await Requests.SingleOrDefaultAsync(x=>x.Id==cmd.Id,ct);
        if(old!=null)
        {
            if(old.RequestedBy==actor.Id && old.WalletId==cmd.WalletId && old.Operation==cmd.Action &&
                old.OriginalId==cmd.OriginalId && old.Revision==cmd.Revision+1 && old.Reason==cmd.Reason &&
                (cmd.Action=="reverse" || amount==old.AmountIrr))return;
            throw Conflict();
        }
        var w=await Set<Wallets>().SingleOrDefaultAsync(x=>x.Id==cmd.WalletId,ct)??throw Missing();
        if(w.Kind is not ("guest" or "host") || w.UserId==null || w.UserId==actor.Id)
            throw new RequestError("تغییر این کیف پول مجاز نیست",403);
        if(w.Revision!=cmd.Revision || await Requests.AnyAsync(x=>x.WalletId==w.Id && x.Status=="pending",ct))throw Conflict();
        var request=new WalletRequest {Id=cmd.Id,WalletId=w.Id,Revision=++w.Revision,Operation=cmd.Action,
            AmountIrr=amount,OriginalId=cmd.OriginalId,RequestedBy=actor.Id,CreatedUtc=DateTime.UtcNow,Reason=cmd.Reason};
        if(cmd.Action is "freeze" or "unfreeze")
        {
            if(w.Frozen==(cmd.Action=="freeze"))throw Conflict();
        }
        else await PrepareTransfer(w,request,policy,false,ct);
        Add(request);
        LogWallet(actor,w,request,cmd.Action);
    }

    async Task Decide(Actor actor,WalletCommand cmd,WalletPolicy policy,CancellationToken ct)
    {
        var req=await Set<WalletRequest>().SingleOrDefaultAsync(x=>x.Id==cmd.Id,ct)??throw Missing();
        var cancel=cmd.Action=="cancel";
        if(cancel!=(actor.Id==req.RequestedBy))throw new RequestError("تأیید یا رد باید توسط مدیر دیگری انجام شود. لغو فقط برای ثبت‌کننده مجاز است",403);
        var status=cancel?"cancelled":cmd.Action=="approve"?"approved":"rejected";
        if(req.Status!="pending")
        {
            if(req.Status==status && req.DecidedBy==actor.Id && req.DecisionReason==cmd.Reason)return;
            throw Conflict();
        }
        var w=await Set<Wallets>().SingleAsync(x=>x.Id==req.WalletId,ct);
        if(w.Revision!=req.Revision || w.UserId==actor.Id || w.UserId==null || w.Kind is not ("guest" or "host"))throw Conflict();
        if(status=="approved")
        {
            if(req.Operation is "freeze" or "unfreeze")w.Frozen=req.Operation=="freeze";
            else await PrepareTransfer(w,req,policy,true,ct);
        }
        req.DecidedBy=actor.Id;
        req.DecisionReason=cmd.Reason;
        req.DecidedUtc=DateTime.UtcNow;
        req.Status=status;
        w.Revision++;
        LogWallet(actor,w,req,cmd.Action);
    }

    void LogWallet(Actor actor,Wallets wallet,WalletRequest request,string action)
    {
        Add(new AuditEntry(Guid.NewGuid(),actor.Id,"wallet."+action,request.Id,DateTime.UtcNow,"")
            {Target=wallet.Code,Revision=wallet.Revision});
    }

    async Task PrepareTransfer(Wallets w,WalletRequest req,WalletPolicy policy,bool post,CancellationToken ct)
    {
        if(w.Frozen)throw new RequestError("کیف پول مسدود است",409);
        var platform=await Set<Wallets>().AsNoTracking().SingleOrDefaultAsync(x=>x.Kind=="platform" &&
            x.UserId==null && !x.Frozen && x.Code==policy.AdjustmentCode,ct);
        if(platform==null || (post && req.PlatformId!=platform.Id))
            throw new RequestError("حساب اصلاحات مالی در دسترس نیست یا تغییر کرده است",409);
        req.PlatformId=platform.Id;
        bool credit=req.Operation=="credit";
        if(req.Operation=="reverse")
        {
            var original=await Requests.SingleOrDefaultAsync(r=>r.TransferId==req.OriginalId && r.WalletId==w.Id &&
                r.Status=="approved" && r.PlatformId==platform.Id && (r.Operation=="credit" || r.Operation=="debit"),ct);
            if(original==null || await Requests.AnyAsync(r=>r.OriginalId==req.OriginalId && r.Status=="approved",ct))
                throw new RequestError("فقط اصلاح مالی تأییدشده و معکوس‌نشده قابل بازگشت است",409);
            credit=original.Operation=="debit";
            req.AmountIrr=original.AmountIrr;
        }
        var source=credit?platform.Id:w.Id;
        var dest=credit?w.Id:platform.Id;
        var accounts=await Accounts().Where(a=>a.Wallet.Id==source || a.Wallet.Id==dest).ToArrayAsync(ct);
        if(accounts.Single(a=>a.Wallet.Id==source).Available<req.AmountIrr)
            throw new RequestError("موجودی آزاد حساب مبدأ کافی نیست",409);
        if(accounts.Single(a=>a.Wallet.Id==dest).Incoming>long.MaxValue-req.AmountIrr)
            throw new RequestError("مبلغ از ظرفیت دفتر مالی بیشتر است",409);
        if(!post)return;
        var t=new LedgerTransfers{DebitId=source,CreditId=dest,AmountIrr=req.AmountIrr,
            PostedUtc=DateTime.UtcNow,RequestKey="wallet-"+req.Id.ToString("N")};
        req.TransferId=t.Id;
        Add(t);
    }
}
