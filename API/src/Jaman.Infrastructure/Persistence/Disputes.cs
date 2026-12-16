using System.Data;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IDisputeStore
{
    IQueryable<Dispute> CasesFor(Actor a)=>Set<Dispute>().Where(d=>a.Role=="admin"||
        a.Role=="host"&&d.HostId==a.Id||a.Role=="guest"&&d.GuestId==a.Id);

    IQueryable<DisputeEvent> Timeline(Actor a)
    {
        var staff=a.Can("disputes.manage")||a.Can("disputes.finance");
        return Set<DisputeEvent>().AsNoTracking().Where(e=>CasesFor(a).Any(d=>d.Id==e.DisputeId)&&
            (staff||e.Action!="note"&&(e.Action!="evidence"||e.ActorId==a.Id)));
    }

    public async Task<byte[]> DisputeImage(Actor actor,Guid eventId,CancellationToken ct)=>
        await Timeline(actor).Where(x=>x.Id==eventId&&x.Action=="evidence").Select(x=>x.Evidence).SingleOrDefaultAsync(ct)
            ??throw new RequestError("تصویر پیدا نشد",404);

    public async Task<DisputePage> Disputes(Actor actor,DisputeQuery f,DateTime now,CancellationToken ct)
    {
        var admin=actor.Role=="admin";
        var staff=actor.Can("disputes.manage")||actor.Can("disputes.finance");
        var scope=CasesFor(actor).AsNoTracking();
        if(f.Id is Guid id)scope=scope.Where(d=>d.Id==id);
        if(f.Category!=null)scope=scope.Where(d=>d.Category==f.Category);
        if(f.Priority!=null)scope=scope.Where(d=>d.Priority==f.Priority);
        if(f.State!=null)scope=scope.Where(d=>d.State==f.State);
        scope=f.Scope switch{
            "received"=>scope.Where(d=>d.OpenedBy!=actor.Id),
            "active"=>scope.Where(d=>d.State!="resolved"),
            "mine"=>scope.Where(d=>admin?d.AssigneeId==actor.Id:d.OpenedBy==actor.Id),
            "unassigned"=>scope.Where(d=>d.AssigneeId==null&&d.State!="resolved"),
            "late"=>scope.Where(d=>d.State!="resolved"&&d.DueUtc<now),
            _=>scope
        };
        var q=from d in scope join b in Bookings on d.BookingId equals b.Id select new{d,b};
        if(f.StayId is Guid stayId)q=q.Where(x=>x.b.StayId==stayId);
        if(!string.IsNullOrWhiteSpace(f.Q))
        {
            var term=f.Q.Trim();
            if(Guid.TryParse(term,out var key))q=q.Where(x=>x.b.Id==key||x.d.Id==key);
            else q=q.Where(x=>x.d.Subject.Contains(term)||x.b.Title.Contains(term)||
                x.d.Id.ToString().ToLower().StartsWith(term.ToLower())||x.b.Id.ToString().ToLower().StartsWith(term.ToLower())||
                admin&&(x.d.HostId.Contains(term)||x.d.GuestId.Contains(term)||x.d.AssigneeId!=null&&x.d.AssigneeId.Contains(term)));
        }
        var stats=await q.GroupBy(x=>1).Select(g=>new{
            Waiting=g.Count(x=>x.d.State=="host"),Total=g.Count(),Pending=g.Count(x=>x.d.State!="resolved"),Finance=g.Count(x=>x.d.State=="finance"),
            Appeals=g.Count(x=>x.d.State=="appeal"),Late=g.Count(x=>x.d.State!="resolved"&&x.d.DueUtc<now)
        }).SingleOrDefaultAsync(ct);
        var page=Math.Min(f.Page,Math.Max(1,((stats?.Total??0)+9)/10));
        var entries=await q.OrderBy(x=>x.d.State=="resolved").ThenBy(x=>x.d.DueUtc).ThenBy(x=>x.d.Id)
            .Skip((page-1)*10).Take(10).ToArrayAsync(ct);
        var rows=entries.Select(x=>{
            var d=x.d;
            return new DisputeRow(d.Id,d.BookingId,x.b.Title,x.b.Status,x.b.TotalIrr,x.b.Arrival,x.b.Departure,d.Subject,
                d.Category,d.State,d.Priority,d.OpenedBy==d.HostId?"host":"guest",admin?d.GuestId:null,admin?d.HostId:null,
                admin?d.AssigneeId:null,d.CreatedUtc,d.UpdatedUtc,d.DueUtc,d.ClosedUtc,d.State!="resolved"&&d.DueUtc<now,
                d.Outcome,d.AmountIrr,d.Revision);
        }).ToArray();
        DisputeEntry[] events=[];
        string[] actions=[];
        if(f.Id.HasValue)
        {
            if(entries.Length==0)throw new RequestError("پرونده یافت نشد",404);
            var d=entries[0].d;
            events=await Timeline(actor).Where(x=>x.DisputeId==d.Id&&x.Revision<=d.Revision).OrderBy(x=>x.Revision)
                .Select(x=>new DisputeEntry(x.Id,x.Role,admin?x.ActorId:null,x.Action,x.Body,x.State,x.Outcome,x.AmountIrr,
                    staff?x.Reference:null,x.AtUtc,x.Digest,x.Revision)).ToArrayAsync(ct);
            var proposal=events.LastOrDefault(e=>DisputeHandler.ProposalEvents.Contains(e.Action))?.Action;
            actions=DisputeHandler.Actions(actor,d,events.Any(e=>e.Action=="appeal"&&e.Role==actor.Role),proposal);
        }
        return new(rows,events,actions,page,stats?.Total??0,stats?.Pending??0,stats?.Late??0,stats?.Finance??0,stats?.Appeals??0,actor.Role=="host"?(stats?.Waiting??0):0);
    }

    public async Task<Guid> SaveDispute(Actor a,DisputeCommand c,DateTime now,CancellationToken ct)
    {
        try
        {
            await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            Dispute d;
            Reservation b;
            if(c.Action=="open")
            {
                b=await Bookings.FindAsync([c.BookingId!.Value],ct)??throw new RequestError("رزرو یافت نشد",404);
                var host=await Stays.Where(s=>s.Id==b.StayId).Select(s=>s.Owner).SingleAsync(ct);
                if(a.Role=="guest"?b.Guest!=a.Id:host!=a.Id)throw new RequestError("دسترسی ندارید",403);
                if(await Set<Dispute>().AnyAsync(x=>x.BookingId==b.Id&&x.Category==c.Category,ct))
                    throw new RequestError("برای این موضوع پرونده دارید. از صفحه پرونده پیگیری کنید",409);
                d=new Dispute{Id=c.Id,BookingId=b.Id,GuestId=b.Guest,HostId=host,OpenedBy=a.Id,
                    Subject=c.Subject!,Category=c.Category!,CreatedUtc=now};
                Add(d);
            }
            else
            {
                d=await CasesFor(a).SingleOrDefaultAsync(x=>x.Id==c.Id,ct)??throw new RequestError("پرونده یافت نشد",404);
                b=await Bookings.FindAsync([d.BookingId],ct)??throw new RequestError("رزرو یافت نشد",404);
            }
            var events=Set<DisputeEvent>().Where(x=>x.DisputeId==d.Id);
            if(c.Evidence!=null&&await events.CountAsync(x=>x.ActorId==a.Id&&x.Digest!=null,ct)>=10)
                throw new RequestError("سقف ده تصویر برای هر طرف تکمیل شده است");
            var appealed=c.Action=="appeal"&&await events.AnyAsync(x=>x.Action=="appeal"&&x.ActorId==a.Id,ct);
            var proposal=await events.Where(x=>DisputeHandler.ProposalEvents.Contains(x.Action))
                .OrderByDescending(x=>x.Revision).Select(x=>x.Action).FirstOrDefaultAsync(ct);
            var entry=DisputeHandler.Apply(a,d,b,c,appealed,now,proposal);
            Add(entry);
            Add(new AuditEntry(Guid.NewGuid(),a.Id,"dispute."+c.Action,d.Id,now,
                c.Action is "message" or "evidence" or "note" or "open" or "propose" or "acceptProposal" or "declineProposal" or "withdrawProposal"?"":c.Body){Revision=d.Revision,Target=d.Subject});
            if(c.Action=="open" && c.EvidenceText!=null)
            {
                var proof=new DisputeCommand(d.Id,"evidence",d.Revision,c.EvidenceText,Evidence:c.Evidence);
                Add(DisputeHandler.Apply(a,d,b,proof,false,now));
                Add(new AuditEntry(Guid.NewGuid(),a.Id,"dispute.evidence",d.Id,now,""){Revision=d.Revision,Target=d.Subject});
            }
            var notice=c.Action switch {
                "resolve"=>"نتیجه رسیدگی ثبت شد","refer"=>"ارجاع به مالی","askHost"=>"درخواست پاسخ مالک",
                "askGuest"=>"درخواست پاسخ مسافر","propose"=>"پیشنهاد سازش مالک","acceptProposal"=>"مسافر پیشنهاد را پذیرفت",
                "declineProposal"=>"مسافر پیشنهاد را نپذیرفت","withdrawProposal"=>"پیشنهاد پس گرفته شد",
                "appeal"=>"اعتراض به رأی ثبت شد",_=>"پرونده به‌روزرسانی شد"};
            if(c.Action is not ("note" or "evidence"))
                foreach(var user in new[]{d.HostId,d.GuestId}.Where(x=>x!=a.Id))
                    Add(new Notifications{UserId=user,Kind="dispute",Title="پیگیری اختلاف",CreatedUtc=now,
                        Body=b.Title+" · "+notice+" · "+d.Id.ToString("N")[..8]});
            if(d.AssigneeId!=null&&a.Id!=d.AssigneeId)
                Add(new Notifications{UserId=d.AssigneeId,Kind="dispute",Title="پیگیری اختلاف",CreatedUtc=now,Body="رویداد جدید برای "+b.Title});
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return d.Id;
        }
        catch(Exception e) when(e is DbUpdateConcurrencyException ||
            e.GetBaseException() is SqlException{Number:2601 or 2627 or 1205}||
            Database.ProviderName=="Microsoft.EntityFrameworkCore.Sqlite"&&
            (e.GetBaseException().Message.Contains("UNIQUE constraint")||e.GetBaseException().Message.Contains("database is locked")))
        {throw new RequestError("پرونده تکراری است یا تغییر کرده است. صفحه را تازه کنید",409);}
    }
}
