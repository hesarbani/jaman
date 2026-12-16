using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public record MessageCommand(string Text,string? Action=null,int? Revision=null,string? Subject=null,
    string? Department=null,string? Priority=null,byte[]? Attachment=null);
public record TicketEntry(Guid Id,string Action,string Body,string? Sender,string? Detail,DateTime SentUtc,bool HasAttachment);
public record TicketThread(Ticket Ticket,List<TicketEntry> Entries,string[] Actions);

public partial class StayCommands
{
    static bool Department(string? d)=>d is "support" or "finance" or "booking" or "technical" or "listing";
    static string[] Available(Actor a,Ticket t)
    {
        if(t.State=="closed")return ["reopen"];
        if(!a.Can("tickets.reply"))return ["follow"];
        if(t.AssigneeId!=null&&t.AssigneeId!=a.Id)return ["claim"];
        return t.AssigneeId==null?["claim","reply","note","priority","transfer","close"]:["reply","note","priority","transfer","close"];
    }
    async Task<Ticket> Accessible(Actor a,Guid id,CancellationToken ct)
    {
        if(a.Role=="admin")Check(a.Can("tickets.reply"));
        var t=await db.FindTicket(id,ct);
        if(t==null||a.Role!="admin"&&a.Id!=t.Sender)throw new RequestError("تیکت پیدا نشد",404);
        return t;
    }

    public async Task<object> ReadTicket(Actor a,Guid id,Guid? attachment,CancellationToken ct)
    {
        var t=await Accessible(a,id,ct);
        var staff=a.Can("tickets.reply");
        if(attachment is Guid file)
            return await db.TicketFile(id,file,staff,ct)??throw new RequestError("پیوست پیدا نشد",404);
        var items=(await db.Thread(id,staff,t.Revision,ct)).ToList();
        if(!items.Any(x=>x.Action=="open"))
            items.Insert(0,new(t.Id,"open",t.Message,staff?t.Sender:null,null,t.CreatedUtc,false));
        if(t.Reply!=""&&!items.Any(x=>x.Action=="reply"))
            items.Insert(1,new(Guid.Empty,"reply",t.Reply,null,"legacy",t.CreatedUtc,false));
        if(!staff)t.AssigneeId=null;
        return new TicketThread(t,items,Available(a,t));
    }

    public async Task<Guid> Message(Actor a,Guid? id,MessageCommand c,CancellationToken ct)
    {
        var now=time.GetUtcNow().UtcDateTime;
        var action=c.Action??(id==null?"open":"reply");
        var body=Text(c.Text,action is "open" or "reply" or "follow" or "note"?2000:500);
        var staff=a.Can("tickets.reply");
        Ticket t;
        if(id==null)
        {
            Check(a.Role is "guest" or "host");
            Check(action=="open"&&Department(c.Department??"support"),"بخش پشتیبانی معتبر نیست",400);
            t=new Ticket{Sender=a.Id,Message=body,CreatedUtc=now,Department=c.Department??"support",
                Subject=c.Subject==null?body[..Math.Min(80,body.Length)]:Text(c.Subject,140)};
            db.Insert(t);
        }
        else
        {
            t=await Accessible(a,id.Value,ct);
            Check(Available(a,t).Contains(action));
            // An unversioned legacy client may only issue the first reply.
            Check(c.Revision==t.Revision||c.Action==null&&t.Revision==0&&t.Reply=="","تیکت تغییر کرده است. صفحه را تازه کنید",409);
        }
        if(c.Attachment!=null)
        {
            Check((action is "open" or "reply" or "follow" or "note")&&DisputeHandler.ValidImage(c.Attachment),
                "پیوست باید تصویر JPEG حداکثر ۳۶ کیلوبایت باشد",400);
            Check(await db.TicketFiles(t.Id,a.Id,ct)<10,"سقف ده تصویر برای هر فرستنده تکمیل شده است",400);
        }
        string? detail=null;
        switch(action)
        {
            case "claim":
                t.AssigneeId=a.Id;
                if(t.State=="open")t.State="active";
                break;
            case "priority":
                Check(c.Priority is "normal" or "high" or "urgent"&&c.Priority!=t.Priority,"اولویت دیگری انتخاب کنید",400);
                detail=t.Priority=c.Priority!;
                break;
            case "transfer":
                Check(Department(c.Department)&&c.Department!=t.Department,"بخش دیگری انتخاب کنید",400);
                detail=t.Department=c.Department!;
                t.AssigneeId=null;
                if(t.State=="waiting")t.ResponseStartUtc=now;
                t.State="open";
                break;
            case "reply":
                if(t.Reply!=""&&!(await db.Thread(t.Id,true,t.Revision,ct)).Any(m=>m.Action=="reply"))
                    db.Insert(new TicketMessages{TicketId=t.Id,Action="reply",Detail="legacy",SenderId=t.Sender,Body=t.Reply,SentUtc=t.CreatedUtc});
                t.AssigneeId=a.Id;t.Reply=body;t.State="waiting";
                break;
            case "follow":
                if(t.State=="waiting")t.ResponseStartUtc=now;
                t.State=t.AssigneeId==null?"open":"active";
                break;
            case "close":t.State="closed";t.ClosedUtc=now;t.AssigneeId=a.Id;break;
            case "reopen":
                t.State=staff?"active":"open";t.ClosedUtc=null;t.AssigneeId=staff?a.Id:null;t.ResponseStartUtc=now;
                break;
        }
        t.Revision++;
        t.UpdatedUtc=now;
        db.Insert(new TicketMessages{TicketId=t.Id,SenderId=a.Id,Action=action,Detail=detail,Body=body,
            SentUtc=now,Revision=t.Revision,Attachment=c.Attachment});
        db.Insert(new AuditEntry(Guid.NewGuid(),a.Id,"ticket."+action,t.Id,now,""){Revision=t.Revision});
        if(staff&&action is "reply" or "close" or "reopen" or "transfer")
            Notify(t.Sender,"ticket."+action,"تیکت شما به‌روزرسانی شد · "+t.Id.ToString()[..8]);
        if(!staff&&t.AssigneeId!=null)Notify(t.AssigneeId,"ticket.follow","پیام تازه در تیکت "+t.Id.ToString()[..8]);
        await db.Commit(ct);
        return t.Id;
    }
}
