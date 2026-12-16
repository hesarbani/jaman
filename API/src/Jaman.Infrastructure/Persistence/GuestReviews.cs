using System.Data;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IGuestReviewStore
{
    async Task LoadRatings(Stay[] listings,CancellationToken ct)
    {
        if(listings.Length==0)return;
        var ids=listings.Select(s=>s.Id).ToArray();
        var values=await (from r in Set<Reviews>() join b in Bookings on r.BookingId equals b.Id
            where r.Status=="published"&&ids.Contains(b.StayId)
            group r by b.StayId into g
            select new {Id=g.Key,Average=g.Average(x=>(double)x.Rating),Count=g.Count()}).ToDictionaryAsync(x=>x.Id,ct);
        foreach(var s in listings)
            if(values.TryGetValue(s.Id,out var v)){s.Rating=v.Average;s.ReviewCount=v.Count;}
    }

    public async Task<StayReviewPage> ReadReviews(Actor a,ReviewQuery f,CancellationToken ct)
    {
        var admin=a.Role=="admin";
        var host=a.Role=="host";
        var general=a.Role=="guest"&&f.StayId!=null;
        var own=a.Role=="guest"&&!general;
        var manage=a.Can("reviews.manage");
        var query=from r in Set<Reviews>().AsNoTracking()
                  join b in Bookings on r.BookingId equals b.Id
                  join s in Stays on b.StayId equals s.Id
                  where admin||host&&s.Owner==a.Id&&(r.Status=="published"||r.HostReply!=null||r.Issue=="report")||
                     own&&b.Guest==a.Id||general&&r.Status=="published"&&AvailableStays.Any(x=>x.Id==s.Id)
                  select new {r,b,s};
        if(f.BookingId is Guid bookingId){
            if(!own||!await Bookings.AnyAsync(b=>b.Id==bookingId&&b.Guest==a.Id,ct))
                throw new RequestError("رزرو پیدا نشد",404);
            query=query.Where(x=>x.b.Id==bookingId);
        }
        if(f.StayId is Guid stay)query=query.Where(x=>x.s.Id==stay);
        if(f.Id is Guid id)query=query.Where(x=>x.r.Id==id);
        // Keep the full published distribution visible while the guest filters by stars.
        var counts=Array.Empty<int>();
        if(general){
            var grouped=await query.GroupBy(x=>x.r.Rating)
                .Select(g=>new{Rating=g.Key,Count=g.Count()}).ToDictionaryAsync(x=>x.Rating,x=>x.Count,ct);
            counts=Enumerable.Range(1,5).Select(i=>grouped.GetValueOrDefault(i)).ToArray();
        }
        if(f.Rating is int rating)query=query.Where(x=>x.r.Rating==rating);
        query=f.Status switch
        {
            null=>query,
            "reply"=>query.Where(x=>(admin||host)&&x.r.ReplyStatus=="pending"),
            "unanswered"=>query.Where(x=>x.r.Status=="published"&&x.r.HostReply==null),
            "replyPublished"=>query.Where(x=>x.r.Status=="published"&&x.r.ReplyStatus=="published"),
            "replyRejected"=>query.Where(x=>x.r.ReplyStatus=="rejected"),
            _=>query.Where(x=>x.r.Status==f.Status)
        };
        if(f.Issue!=null)query=query.Where(x=>!general&&(
            (admin||host&&f.Issue!="appeal"||own&&f.Issue!="report")&&x.r.Issue==f.Issue||
            (admin||host&&f.Issue!="report"||own&&f.Issue!="appeal")&&x.r.ReplyIssue==f.Issue));
        if(!string.IsNullOrWhiteSpace(f.Q))
        {
            var term=f.Q.Trim();
            query=query.Where(x=>x.s.Title.Contains(term)||x.r.Body.Contains(term)||
                x.r.HostReply!=null&&(admin||host||x.r.ReplyStatus=="published")&&x.r.HostReply.Contains(term)||
                admin&&(x.b.Guest.Contains(term)||x.s.Owner.Contains(term)));
        }
        var stats=await query.GroupBy(x=>1).Select(g=>new{
            Unanswered=g.Count(x=>x.r.Status=="published"&&x.r.HostReply==null),
            Total=g.Count(),Pending=g.Count(x=>x.r.Status=="pending"||(admin||host)&&x.r.ReplyStatus=="pending"),
            Published=g.Count(x=>x.r.Status=="published"),
            Reports=g.Sum(x=>(admin||host)&&x.r.Issue=="report"||(admin||own)&&x.r.ReplyIssue=="report"?1:0),
            Appeals=g.Sum(x=>(admin||own)&&x.r.Issue=="appeal"||(admin||host)&&x.r.ReplyIssue=="appeal"?1:0),
            Average=g.Average(x=>x.r.Status=="published"?(double?)x.r.Rating:null)
        }).SingleOrDefaultAsync(ct);
        var page=Math.Min(f.Page,Math.Max(1,((stats?.Total??0)+9)/10));
        var entries=await query.OrderByDescending(x=>x.r.CreatedUtc).ThenBy(x=>x.r.Id).Skip((page-1)*10).Take(10)
            .Select(x=>new{x.r,x.b.Guest,x.s.Owner,x.s.Title,x.b.StayId}).ToArrayAsync(ct);
        if(f.Id!=null&&entries.Length==0)throw new RequestError("نظر یافت نشد",404);
        var rows=entries.Select(x=>{
            var r=x.r;
            var showReply=admin||host||r.ReplyStatus=="published";
            return new ReviewItem(r.Id,general?null:r.BookingId,x.StayId,x.Title,admin?x.Guest:null,admin?x.Owner:null,
                r.Rating,r.Body,r.Status,showReply?r.HostReply:null,showReply?r.ReplyStatus:null,
                admin||host&&r.Issue=="report"||own&&r.Issue!="report"?r.Issue:null,
                admin||own&&r.ReplyIssue=="report"||host&&r.ReplyIssue!="report"?r.ReplyIssue:null,
                manage||own?r.Decision:null,manage||host?r.ReplyDecision:null,r.CreatedUtc,
                showReply?r.RepliedUtc:null,general?0:r.Revision);
        }).ToArray();
        ReviewLog[] history=[];
        if(admin&&f.Id is Guid key)
            history=await Set<AuditEntry>().Where(x=>x.ResourceId==key&&x.Action.StartsWith("review.")&&x.Revision!=null)
                .OrderByDescending(x=>x.Revision).Take(50)
                .Select(x=>new ReviewLog(x.ActorName??x.ActorId,x.Action,x.AtUtc,manage?x.Reason:null,x.Revision)).ToArrayAsync(ct);
        Guid[] reviewed=own?await Set<Reviews>().Where(x=>(f.BookingId==null||x.BookingId==f.BookingId)&&Bookings.Any(b=>b.Id==x.BookingId&&b.Guest==a.Id))
            .Select(x=>x.BookingId).ToArrayAsync(ct):[];
        return new(rows,history,reviewed,stats?.Total??0,stats?.Pending??0,stats?.Published??0,
            stats?.Reports??0,stats?.Appeals??0,stats?.Average,page,host?(stats?.Unanswered??0):0,counts);
    }

    public async Task SaveReview(Actor a,StayReviewCommand c,DateOnly today,DateTime now,CancellationToken ct)
    {
        try
        {
            await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            var submit=c.Action=="submit";
            var review=submit?new Reviews{BookingId=c.Id,Body=c.Text,Rating=c.Rating!.Value,Status="pending",CreatedUtc=now}
                :await Set<Reviews>().FindAsync([c.Id],ct)??throw new RequestError("نظر پیدا نشد",404);
            var b=await Bookings.FindAsync([review.BookingId],ct)??throw new RequestError("رزرو پیدا نشد",404);
            var stay=await Stays.FindAsync([b.StayId],ct)??throw new RequestError("اقامتگاه پیدا نشد",404);
            if(a.Role=="guest"&&a.Id!=b.Guest||a.Role=="host"&&a.Id!=stay.Owner)
                throw new RequestError("دسترسی ندارید",403);
            if(submit)
            {
                if(stay.Owner==a.Id)throw new RequestError("مالک نمی‌تواند به اقامتگاه خود امتیاز دهد",403);
                if(b.Status!="confirmed"||b.Departure>=today)throw new RequestError("ثبت نظر پس از روز خروج برای رزرو تأییدشده ممکن است",409);
                if(await Set<Reviews>().AnyAsync(x=>x.BookingId==b.Id,ct))throw new RequestError("برای این رزرو نظر ثبت شده است",409);
                Add(review);
            }
            GuestReviews.Apply(review,c,now);
            Add(new AuditEntry(Guid.NewGuid(),a.Id,"review."+c.Action,review.Id,now,
                c.Action is "submit" or "reply" or "editReply"?"":c.Text){Target=stay.Title,Revision=review.Revision});
            void Notify(string user,string body)=>Add(new Notifications{UserId=user,Kind="review",Title="نظرات اقامتگاه",
                Body=stay.Title+" • "+body,CreatedUtc=now});
            if(a.Role=="admin")
            {
                var reply=c.Action.EndsWith("Reply");
                var published=c.Action.StartsWith("publish");
                Notify(reply?stay.Owner:b.Guest,(reply?"پاسخ شما":"نظر شما")+(published?" منتشر شد":" تأیید نشد"));
                if(published&&review.Status=="published")Notify(reply?b.Guest:stay.Owner,reply?"پاسخ مالک منتشر شد":"نظر مسافر منتشر شد");
            }
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch(Exception e) when(e is DbUpdateConcurrencyException ||
            e.GetBaseException() is SqlException{Number:2601 or 2627 or 1205}||
            Database.ProviderName=="Microsoft.EntityFrameworkCore.Sqlite"&&
            (e.GetBaseException().Message.Contains("UNIQUE constraint")||e.GetBaseException().Message.Contains("database is locked")))
        {throw new RequestError("نظر تکراری است یا تغییر کرده است. صفحه را تازه کنید",409);}
    }
}
