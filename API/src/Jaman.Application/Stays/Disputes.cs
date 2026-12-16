using System.Security.Cryptography;
using Jaman.Domain;

namespace Jaman.Application.Stays;

public record DisputeQuery(Guid? Id,string? State,string? Category,string? Priority,string? Scope,string? Q,int Page,Guid? StayId=null);
public record DisputeCommand(Guid Id,string Action,int Revision,string Body,Guid? BookingId=null,string? Category=null,
    string? Subject=null,string? Priority=null,string? Outcome=null,long? AmountIrr=null,string? Reference=null,byte[]? Evidence=null,string? EvidenceText=null);
public record DisputeRow(Guid Id,Guid BookingId,string Title,string BookingStatus,long TotalIrr,DateOnly Arrival,DateOnly Departure,
    string Subject,string Category,string State,string Priority,string OpenedRole,string? Guest,string? Host,string? Assignee,
    DateTime CreatedUtc,DateTime UpdatedUtc,DateTime DueUtc,DateTime? ClosedUtc,bool Overdue,string? Outcome,long? AmountIrr,int Revision);
public record DisputeEntry(Guid Id,string Role,string? Actor,string Action,string Body,string State,string? Outcome,long? AmountIrr,
    string? Reference,DateTime AtUtc,string? Digest,int Revision);
public record DisputePage(DisputeRow[] Rows,DisputeEntry[] Events,string[] Actions,int Page,int Total,int Pending,int Overdue,int Finance,int Appeals,int Waiting);
public interface IDisputeStore
{
    Task<DisputePage> Disputes(Actor actor,DisputeQuery query,DateTime now,CancellationToken ct);
    Task<byte[]> DisputeImage(Actor actor,Guid eventId,CancellationToken ct);
    Task<Guid> SaveDispute(Actor actor,DisputeCommand c,DateTime now,CancellationToken ct);
}

public class DisputeHandler(IDisputeStore store,TimeProvider time)
{
    static bool Category(string? c)=>c is "listing" or "damage" or "access" or "payment" or "cancellation" or "conduct" or "other";
    static bool Priority(string? p)=>p is "normal" or "high" or "urgent";
    static void Check(Actor a,bool admin)
    {
        if(admin?!a.Can("disputes.read"):a.Role is not ("host" or "guest"))throw new RequestError("دسترسی ندارید",403);
    }
    public Task<DisputePage> Read(Actor a,bool admin,DisputeQuery q,CancellationToken ct)
    {
        Check(a,admin);
        if(q.Page is <1 or >1000000||q.Q?.Length>140||q.Category!=null&&!Category(q.Category)||
           q.Priority!=null&&!Priority(q.Priority)||q.Scope is not (null or "mine" or "late" or "unassigned" or "received" or "active")||
           (q.Scope=="received"&&admin)||(q.Scope=="unassigned"&&!admin)||
           q.State is not (null or "open" or "review" or "guest" or "host" or "finance" or "resolved" or "appeal"))
            throw new RequestError("فیلتر معتبر نیست");
        return store.Disputes(a,q,time.GetUtcNow().UtcDateTime,ct);
    }
    public Task<byte[]> Image(Actor a,bool admin,Guid eventId,CancellationToken ct)
    {
        Check(a,admin);
        return store.DisputeImage(a,eventId,ct);
    }
    public Task<Guid> Save(Actor a,bool admin,DisputeCommand c,CancellationToken ct)
    {
        Check(a,admin);
        var body=(c.Body??"").Trim();
        var subject=c.Subject?.Trim();
        if(c.Id==Guid.Empty||c.Revision<0||body.Length<5||body.Length>(c.Action is "open" or "message" or "evidence" or "note"?2000:500))
            throw new RequestError("شرح اقدام معتبر با حداقل ۵ نویسه وارد کنید");
        if(c.Action=="open"&&(admin||c.Revision!=0||c.BookingId==null||!Category(c.Category)||subject==null||subject.Length is <3 or >140))
            throw new RequestError("موضوع، دسته‌بندی یا رزرو معتبر نیست");
        if(c.Action=="priority"&&!Priority(c.Priority))throw new RequestError("اولویت معتبر نیست");
        if(c.Action=="resolve"&&c.Outcome is not ("host" or "guest" or "agreement" or "insufficient"))
            throw new RequestError("نتیجه رسیدگی را انتخاب کنید");
        if(c.Action=="financialResult"&&(c.Reference?.Trim().Length is not (>=3 and <=100)||
            c.Outcome is not ("processed" or "declined")))throw new RequestError("نتیجه و مرجع پیگیری مالی لازم است");
        var evidenceText=c.EvidenceText?.Trim();
        if(c.EvidenceText!=null && (c.Action!="open" || evidenceText?.Length is not (>=5 and <=1000)))
            throw new RequestError("توضیح خصوصی مدرک باید بین ۵ تا ۱۰۰۰ نویسه باشد.");
        if(c.Action=="open" && c.Evidence!=null && evidenceText==null)
            throw new RequestError("برای تصویر، توضیح خصوصی وارد کنید.");
        if(c.Action is ("evidence" or "open")&&c.Evidence is byte[] bytes)
        {
            if(!ValidImage(bytes))
                throw new RequestError("تصویر JPEG با حجم حداکثر ۳۶ کیلوبایت ارسال کنید");
        }
        else if(c.Evidence!=null)throw new RequestError("تصویر را در بخش شواهد ثبت کنید");
        return store.SaveDispute(a,c with{Body=body,Subject=subject,EvidenceText=evidenceText},time.GetUtcNow().UtcDateTime,ct);
    }
    // Only bounded JPEG frames from the evidence form, never arbitrary file types.
    public static bool ValidImage(byte[] bytes)
    {
        if(bytes.Length is <16 or >36864||bytes[0]!=255||bytes[1]!=216||bytes[^2]!=255||bytes[^1]!=217)return false;
        int Word(int i)=>bytes[i]*256+bytes[i+1];
        var frame=false;
        for(var i=2;i+4<bytes.Length;)
        {
            if(bytes[i]!=255)return false;
            var marker=bytes[i+1];
            var length=Word(i+2);
            if(length<2||i+2+length>=bytes.Length)return false;
            if(marker is 192 or 194)
            {
                if(frame||length<8||Word(i+5) is <1 or >1600||Word(i+7) is <1 or >1600)return false;
                frame=true;
            }
            if(marker==218)return frame;
            i+=length+2;
        }
        return false;
    }

    public static readonly string[] ProposalEvents=["propose","acceptProposal","declineProposal","withdrawProposal","resolve","refer"];
    public static string[] Actions(Actor a,Dispute d,bool appealed,string? proposal=null)
    {
        if(a.Role!="admin")
        {
            if(d.State=="resolved")return appealed?[]:["appeal"];
            var allowed=new List<string>{"message","evidence"};
            if(d.State!="finance" && proposal!="acceptProposal")
            {
                if(a.Role=="host")allowed.Add(proposal=="propose"?"withdrawProposal":"propose");
                if(a.Role=="guest" && proposal=="propose")allowed.AddRange(["acceptProposal","declineProposal"]);
            }
            return allowed.ToArray();
        }
        var result=new List<string>();
        var manage=a.Can("disputes.manage");
        if(d.State=="finance"&&a.Can("disputes.finance"))result.Add("financialResult");
        if(!manage)return result.ToArray();
        if(d.State=="resolved")return ["reopen"];
        if(d.AssigneeId!=a.Id){result.Add("claim");return result.ToArray();}
        result.AddRange(["message","note","priority","release"]);
        if(d.State!="finance")result.AddRange(["askGuest","askHost","resolve","refer"]);
        return result.ToArray();
    }
    public static DisputeEvent Apply(Actor a,Dispute d,Reservation b,DisputeCommand c,bool appealed,DateTime now,string? proposal=null)
    {
        if(d.Revision!=c.Revision)throw new RequestError("پرونده تغییر کرده است. صفحه را تازه کنید",409);
        if(c.Action!="open"&&!Actions(a,d,appealed,proposal).Contains(c.Action))throw new RequestError("این اقدام در وضعیت فعلی مجاز نیست",403);
        var reset=false;
        switch(c.Action)
        {
            case "open":reset=true;break;
            case "claim":d.AssigneeId=a.Id;if(d.State is "open" or "appeal")d.State="review";break;
            case "release":d.AssigneeId=null;break;
            case "priority":d.Priority=c.Priority!;reset=true;break;
            case "askGuest":case "askHost":d.State=c.Action=="askGuest"?"guest":"host";reset=true;break;
            case "propose":case "acceptProposal":case "declineProposal":
            case "message":case "evidence":if(d.State==a.Role){d.State="review";reset=true;}break;
            case "refer":
                if(c.AmountIrr is not >0||c.AmountIrr>b.TotalIrr||c.AmountIrr%10!=0)
                    throw new RequestError("مبلغ ارجاع باید مثبت و حداکثر برابر مبلغ رزرو باشد");
                d.State="finance";d.AmountIrr=c.AmountIrr;reset=true;break;
            case "financialResult":d.State="review";reset=true;break;
            case "resolve":d.State="resolved";d.Outcome=c.Outcome;d.ClosedUtc=now;break;
            case "appeal":case "reopen":
                d.State=c.Action=="appeal"?"appeal":"review";d.AssigneeId=c.Action=="appeal"?null:a.Id;
                d.ClosedUtc=null;d.Outcome=null;reset=true;break;
        }
        if(reset)d.DueUtc=now.AddHours(d.Priority=="urgent"?4:d.Priority=="high"?12:24);
        d.Revision++;d.UpdatedUtc=now;
        return new DisputeEvent{DisputeId=d.Id,ActorId=a.Id,Role=a.Role,Revision=d.Revision,Action=c.Action,Body=c.Body,
            State=d.State,Outcome=c.Action is "resolve" or "financialResult"?c.Outcome:c.Action=="priority"?d.Priority:null,
            AmountIrr=c.Action is "refer" or "financialResult"?d.AmountIrr:null,Reference=c.Action=="financialResult"?c.Reference!.Trim():null,
            AtUtc=now,Evidence=c.Action=="evidence"?c.Evidence:null,Digest=c.Action!="evidence" || c.Evidence==null?null:Convert.ToHexString(SHA256.HashData(c.Evidence))};
    }
}
