using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public record ReviewQuery(Guid? Id,Guid? StayId,string? Status,string? Issue,int? Rating,string? Q,int Page,Guid? BookingId=null);
public record StayReviewCommand(Guid Id,string Action,int Revision,string Text,int? Rating);
public record ReviewItem(Guid Id,Guid? BookingId,Guid StayId,string Title,string? Guest,string? Owner,int Rating,string Body,
    string Status,string? HostReply,string? ReplyStatus,string? Issue,string? ReplyIssue,string? Decision,string? ReplyDecision,
    DateTime CreatedUtc,DateTime? RepliedUtc,int Revision);
public record ReviewLog(string Actor,string Action,DateTime AtUtc,string? Reason,int? Revision);
public record StayReviewPage(ReviewItem[] Rows,ReviewLog[] History,Guid[] Reviewed,int Total,int Pending,int Published,int Reported,
    int Appeals,double? Average,int Page,int Unanswered,int[] RatingCounts);
public interface IGuestReviewStore
{
    Task<StayReviewPage> ReadReviews(Actor a,ReviewQuery query,CancellationToken ct);
    Task SaveReview(Actor a,StayReviewCommand c,DateOnly today,DateTime now,CancellationToken ct);
}

public class GuestReviews(IGuestReviewStore store,WorkspaceHandler clock,TimeProvider time)
{
    static void Check(Actor a,bool admin,bool write)
    {
        if(admin?(!a.Can("reviews.read")||write&&!a.Can("reviews.manage")):a.Role is not ("guest" or "host"))
            throw new RequestError("دسترسی ندارید",403);
    }
    public Task<StayReviewPage> Read(Actor a,bool admin,ReviewQuery q,CancellationToken ct)
    {
        Check(a,admin,false);
        if(q.BookingId!=null&&(a.Role!="guest"||q.StayId!=null)) throw new RequestError("فیلتر رزرو فقط برای نظرهای خود مسافر است");
        if(q.Page is <1 or >1000000||q.Q?.Length>100||q.Rating is <1 or >5||
           q.Status is not (null or "pending" or "rejected" or "published" or "reply" or "unanswered" or "replyPublished" or "replyRejected")||
           (a.Role!="host" && q.Status is ("unanswered" or "replyPublished" or "replyRejected"))||
           q.Issue is not (null or "report" or "appeal" or "closed"))
            throw new RequestError("فیلتر نظرات معتبر نیست");
        return store.ReadReviews(a,q,ct);
    }
    public Task Save(Actor a,bool admin,StayReviewCommand c,CancellationToken ct)
    {
        Check(a,admin,true);
        var text=(c.Text??"").Trim();
        if(text.Any(ch=>char.IsControl(ch)&&ch is not ('\n' or '\r' or '\t'))||
           text.Any(ch=>ch is >= '\u202a' and <= '\u202e' or >= '\u2066' and <= '\u2069')||
           !text.Any(char.IsLetterOrDigit))
            throw new RequestError("متن خوانا و بدون نویسه‌های کنترلی وارد کنید");
        if(c.Id==Guid.Empty||c.Revision<0||text.Length<5||text.Length>(c.Action is "submit" or "reply" or "editReply"?2000:500))
            throw new RequestError("متن معتبر با حداقل ۵ نویسه وارد کنید");
        if(c.Action!="submit" && c.Rating!=null) throw new RequestError("امتیاز نظر قابل تغییر نیست");
        if(c.Action=="submit"&&(c.Rating is not (>=1 and <=5)||c.Revision!=0))
            throw new RequestError("امتیاز باید بین ۱ تا ۵ باشد");
        if(admin?c.Action is not ("publish" or "reject" or "publishReply" or "rejectReply"):
           a.Role=="host"?c.Action is not ("reply" or "editReply" or "withdrawReply" or "report" or "appealReply"):
           c.Action is not ("submit" or "appeal" or "reportReply"))
            throw new RequestError("اجازه این عملیات را ندارید",403);
        return store.SaveReview(a,c with{Text=text},clock.Today,time.GetUtcNow().UtcDateTime,ct);
    }

    public static void Apply(Reviews r,StayReviewCommand c,DateTime now)
    {
        if(r.Revision!=c.Revision)throw new RequestError("نظر تغییر کرده است. صفحه را تازه کنید",409);
        var reply=c.Action.EndsWith("Reply");
        var status=reply?r.ReplyStatus:r.Status;
        var issue=reply?r.ReplyIssue:r.Issue;
        if(c.Action=="reply")
        {
            if(r.Status!="published"||r.HostReply!=null)throw new RequestError("امکان ثبت پاسخ وجود ندارد",409);
            r.HostReply=c.Text;
            r.ReplyStatus="pending";
            r.RepliedUtc=now;
        }
        else if(c.Action is "editReply" or "withdrawReply")
        {
            if(r.HostReply==null || r.ReplyIssue is "report" or "appeal" ||
                (c.Action=="withdrawReply" ? r.ReplyStatus!="pending" :
                    r.Status!="published" || r.ReplyStatus is not ("pending" or "rejected")))
                throw new RequestError("پاسخ قابل تغییر نیست. وضعیت نظر را به‌روز کنید",409);
            var withdraw=c.Action=="withdrawReply";
            if(!withdraw && r.HostReply==c.Text) throw new RequestError("متن پاسخ تغییری نکرده است");
            r.HostReply=withdraw?null:c.Text;
            r.ReplyStatus=withdraw?null:"pending";
            r.RepliedUtc=withdraw?null:now;
            r.ReplyDecision=null;
            r.ReplyIssue=null;
        }
        else if(c.Action is "report" or "appeal" or "reportReply" or "appealReply")
        {
            var report=c.Action.StartsWith("report");
            if(issue!=null || status!=(report?"published":"rejected") ||
               report&&r.Status!="published")
                throw new RequestError("امکان ثبت مجدد این درخواست وجود ندارد",409);
            if(reply)r.ReplyIssue=report?"report":"appeal";
            else r.Issue=report?"report":"appeal";
        }
        else if(c.Action!="submit")
        {
            if(c.Action=="publishReply" && r.Status!="published")
                throw new RequestError("انتشار پاسخ فقط برای نظر منتشرشده ممکن است",409);
            var target=c.Action.StartsWith("publish")?"published":"rejected";
            if(status==null||status==target&&issue is not ("report" or "appeal"))
                throw new RequestError("این تصمیم قابل ثبت نیست",409);
            var resolution=target==status?"closed":null;
            if(reply){r.ReplyStatus=target;r.ReplyDecision=c.Text;r.ReplyIssue=resolution;}
            else {r.Status=target;r.Decision=c.Text;r.Issue=resolution;}
        }
        r.Revision++;
    }
}
