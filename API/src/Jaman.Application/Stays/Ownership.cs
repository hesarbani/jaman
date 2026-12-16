using System.Text.Json.Serialization;
using Jaman.Domain;

namespace Jaman.Application.Stays;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record OwnershipUpload(Guid StayId,string? Kind,int Page,byte[]? Pixels,bool Consent);
public interface IOwnershipStore
{
    Task<bool> Owns(string owner,Guid stay,CancellationToken ct);
    Task<object> Documents(string owner,Guid stay,CancellationToken ct);
    Task<object> DocumentQueue(string status,int page,CancellationToken ct,string term);
    Task<OwnershipDocument> Document(Guid id,CancellationToken ct);
    Task RecordDocument(OwnershipDocument doc,AuditEntry audit,CancellationToken ct);
}

public class OwnershipHandler(IOwnershipStore store,IHostVault vault,TimeProvider clock)
{
    DateTime Now=>clock.GetUtcNow().UtcDateTime;
    async Task Check(Actor a,Guid stay,CancellationToken ct)
    {
        if(a.Role!="host")throw new RequestError("فقط برای مالکان",403);
        if(!await store.Owns(a.Id,stay,ct))throw new RequestError("اقامتگاه پیدا نشد",404);
    }
    public async Task<object> List(Actor a,Guid stay,CancellationToken ct)
    {
        await Check(a,stay,ct);
        return new{items=await store.Documents(a.Id,stay,ct),vault.Ready};
    }
    public async Task<object> Submit(Actor a,OwnershipUpload c,CancellationToken ct)
    {
        await Check(a,c.StayId,ct);
        if(!vault.Ready)throw new RequestError("حفاظت از مدارک تنظیم نشده است",503);
        if(!c.Consent||c.Kind is not ("deed" or "lease" or "agency" or "permit")||c.Page is <1 or >10||
            c.Pixels is not {Length:1200000} pixels||pixels.All(x=>x==pixels[0]))
            throw new RequestError("نوع، شماره صفحه، تصویر خوانا و تأیید مالک الزامی است");
        var doc=new OwnershipDocument{StayId=c.StayId,OwnerId=a.Id,Kind=c.Kind,Page=c.Page,SubmittedUtc=Now,Ciphertext=[]};
        doc.Ciphertext=vault.ProtectPage(doc,pixels);
        await store.RecordDocument(doc,new AuditEntry(Guid.NewGuid(),a.Id,"ownership.submit",doc.Id,doc.SubmittedUtc,c.Kind){Target=c.StayId.ToString()},ct);
        return new{doc.Id,doc.Status};
    }
    public Task<object> Queue(Actor a,string status,int page,CancellationToken ct,string? q=null)
    {
        if(a.Role!="admin"||!a.Can("verification.read"))throw new RequestError("دسترسی ندارید",403);
        if(status is not ("pending" or "approved" or "rejected")||page is <1 or >100000)throw new RequestError("فیلتر معتبر نیست");
        return store.DocumentQueue(status,page,ct,ListQuery.Term(q));
    }
    public async Task<object> Review(Actor a,Guid session,HostReview c,CancellationToken ct)
    {
        if(a.Role!="admin"||!a.Can("verification.read")||!a.Can("ownership.inspect")||c.Action!="view"&&!a.Can("ownership.decide"))
            throw new RequestError("دسترسی ندارید",403);
        if(!c.Confirm||c.Action is not ("view" or "approve" or "reject")||c.Reason?.Trim() is not {Length:>=5 and <=500} reason)
            throw new RequestError("تأیید و دلیل ۵ تا ۵۰۰ حرفی لازم است");
        var doc=await store.Document(c.Id,ct);
        if(doc.Status!="pending"||doc.OwnerId==a.Id||!await store.Owns(doc.OwnerId,doc.StayId,ct))
            throw new RequestError("پرونده قابل بررسی نیست",409);
        var audit=new AuditEntry(Guid.NewGuid(),a.Id,"ownership."+c.Action,c.Id,Now,reason){Target=doc.StayId.ToString()};
        if(c.Action=="view")
        {
            var pixels=vault.OpenPage(doc);
            await store.RecordDocument(doc,audit,ct);
            return new{details=new{pixels},proof=vault.Grant(doc.Id,session)};
        }
        if(!vault.Valid(c.Proof,c.Id,session))throw new RequestError("مدرک را دوباره بررسی کنید",403);
        doc.Status=c.Action=="approve"?"approved":"rejected";
        doc.ReviewerId=a.Id;doc.ReviewedUtc=Now;doc.Reason=reason;
        await store.RecordDocument(doc,audit,ct);
        return new{doc.Status};
    }
}
