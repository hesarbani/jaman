using Microsoft.EntityFrameworkCore;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Infrastructure.Persistence;
public sealed partial class JamanDbContext:IOwnershipStore
{
    static void ConfigureOwnership(ModelBuilder model)
    {
        model.Entity<OwnershipDocument>(b=>{
            b.ToTable("OwnershipDocuments",t=>t.HasCheckConstraint("CK_Ownership","[Page] BETWEEN 1 AND 10 AND [Kind] IN ('deed','lease','agency','permit') AND (([Status]='pending' AND [ReviewerId] IS NULL AND [ReviewedUtc] IS NULL AND [Reason] IS NULL) OR ([Status] IN ('approved','rejected') AND [ReviewerId] IS NOT NULL AND [ReviewerId]<>[OwnerId] AND [ReviewedUtc] IS NOT NULL AND [Reason] IS NOT NULL))"));
            b.HasOne<Stay>().WithMany().HasForeignKey(x=>x.StayId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<HostProfiles>().WithMany().HasForeignKey(x=>x.OwnerId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.ReviewerId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.Kind).HasMaxLength(16);
            b.Property(x=>x.Status).HasMaxLength(16).IsConcurrencyToken();
            b.Property(x=>x.Reason).HasMaxLength(500);
            b.HasIndex(x=>new{x.StayId,x.OwnerId,x.Kind,x.Page}).IsUnique().HasFilter("[Status]<>'rejected'");
            b.HasIndex(x=>new{x.Status,x.SubmittedUtc});
        });
    }
    public Task<bool> Owns(string owner,Guid stay,CancellationToken ct)=>
        Set<Stay>().AnyAsync(s=>s.Id==stay&&s.Owner==owner,ct);
    public async Task<object> Documents(string owner,Guid stay,CancellationToken ct)=>
        await Set<OwnershipDocument>().Where(x=>x.OwnerId==owner&&x.StayId==stay)
            .OrderByDescending(x=>x.SubmittedUtc).ThenBy(x=>x.Id)
            .Select(x=>new{x.Id,x.Kind,x.Page,x.Status,x.SubmittedUtc,x.ReviewedUtc,reason=x.Status=="rejected"?x.Reason:null}).ToArrayAsync(ct);
    public async Task<object> DocumentQueue(string status,int page,CancellationToken ct,string term)
    {
        var query=from d in Set<OwnershipDocument>() join u in Set<Users>() on d.OwnerId equals u.Id
                  join s in Set<Stay>() on d.StayId equals s.Id
                  where d.Status==status&&s.Owner==d.OwnerId&&(term==""||d.Id.ToString().Contains(term)||d.OwnerId.Contains(term)||
                    u.DisplayName.Replace("ي","ی").Replace("ك","ک").Contains(term)||s.Title.Replace("ي","ی").Replace("ك","ک").Contains(term)||s.City.Contains(term))
                  orderby d.SubmittedUtc,d.Id
                  select new{d.Id,userId=d.OwnerId,u.DisplayName,d.StayId,s.Title,s.City,d.Kind,d.Page,d.SubmittedUtc,d.ReviewedUtc,d.ReviewerId};
        return new{total=await query.CountAsync(ct),items=await query.Skip((page-1)*15).Take(15).ToArrayAsync(ct)};
    }
    public async Task<OwnershipDocument> Document(Guid id,CancellationToken ct)=>
        await Set<OwnershipDocument>().SingleOrDefaultAsync(d=>d.Id==id,ct)??throw new RequestError("مدرک پیدا نشد",404);
    public async Task RecordDocument(OwnershipDocument doc,AuditEntry audit,CancellationToken ct)
    {
        if(audit.Action=="ownership.submit")Add(doc);
        if(doc.Status!="pending")
        {
            var title=await Set<Stay>().Where(s=>s.Id==doc.StayId).Select(s=>s.Title).SingleAsync(ct);
            Add(new Notifications{UserId=doc.OwnerId,CreatedUtc=audit.AtUtc,Kind="ownership."+doc.Status,
                Title="نتیجه بررسی مدرک مالکیت",Body=title+(doc.Status=="approved"?" · مدرک تأیید شد.":" · دلیل رد را در بخش مدارک مالکیت ببینید.")});
        }
        Add(audit);
        await CommitEnrollment(ct);
    }
}
