using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Jaman.Application.Stays;

namespace Jaman.Infrastructure.Persistence;
public sealed partial class JamanDbContext:IListingStore
{
    static void ConfigurePlans(ModelBuilder model)
    {
        model.Entity<ListingPlan>(b=>{
            b.ToTable("ListingPlans",t=>t.HasCheckConstraint("CK_ListingPlan","[Step] BETWEEN 1 AND 9 AND [Revision]>0 AND [PhotoCount] BETWEEN 0 AND 4 AND ([Submitted]=0 OR ([StayId] IS NOT NULL AND [Step]=9 AND [PhotoCount]>0))"));
            b.HasKey(x=>x.Id);
            b.HasOne<HostProfiles>().WithMany().HasForeignKey(x=>x.OwnerId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Stay>().WithMany().HasForeignKey(x=>x.StayId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<BankAccounts>().WithMany().HasForeignKey(x=>x.BankId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.Revision).IsConcurrencyToken();
            b.Property(x=>x.Title).HasMaxLength(90);
            b.HasIndex(x=>new{x.StayId,x.Submitted}).IsUnique().HasFilter("[StayId] IS NOT NULL");
            b.HasIndex(x=>new{x.OwnerId,x.Submitted,x.UpdatedUtc});
        });
    }
    static ListingFields Fields(string json)=>JsonSerializer.Deserialize<ListingFields>(json)!;
    async Task LoadPlans(IQueryable<Stay> scope,Stay[] listings,Actor a,CancellationToken ct)
    {
        var plans=await Set<ListingPlan>().Where(p=>p.Submitted&&scope.Any(s=>s.Id==p.StayId&&s.Owner==p.OwnerId))
            .Select(p=>new{p.StayId,p.Content,p.PhotoCount,p.Panorama}).ToDictionaryAsync(p=>p.StayId!.Value,ct);
        foreach(var s in listings)
            if(plans.TryGetValue(s.Id,out var p))
            {
                var fields=Fields(p.Content);
                s.Details=fields.Details(p.PhotoCount,p.Panorama,a.Role!="guest");
                if(s.HouseRules==null&&!string.IsNullOrEmpty(fields.Arrival))s.HouseRules=fields.ToHouseRules();
            }
    }
    public async Task<object> Photo(Actor a,Guid stayId,int index,CancellationToken ct)
    {
        var review=a.Can("stays.review");
        var scope=a.Role=="guest"?AvailableStays:Stays.Where(s=>review||a.Role=="host"&&s.Owner==a.Id);
        var gallery=await Set<ListingPlan>().Where(p=>p.StayId==stayId&&p.Submitted&&
            scope.Any(s=>s.Id==p.StayId&&s.Owner==p.OwnerId)).Select(p=>p.Gallery).SingleOrDefaultAsync(ct);
        using var images=JsonDocument.Parse(gallery??"[]");
        if(index<0||index>=images.RootElement.GetArrayLength())throw new RequestError("تصویر پیدا نشد",404);
        return new{pixels=images.RootElement[index].GetString()};
    }
    IQueryable<BankAccounts> ListingBanks(string owner)=>Set<BankAccounts>().Where(b=>b.UserId==owner&&b.ArchivedUtc==null&&b.VerifiedUtc<=DateTime.UtcNow&&b.ProviderToken!="");
    public Task<bool> BankValid(string owner,Guid id,CancellationToken ct)=>ListingBanks(owner).AnyAsync(b=>b.Id==id,ct);
    public async Task<object> Plans(string owner,Guid? id,Guid? stayId,CancellationToken ct)
    {
        var rows=Set<ListingPlan>().AsNoTracking().Where(p=>p.OwnerId==owner);
        var drafts=await rows.Where(p=>!p.Submitted).OrderByDescending(p=>p.UpdatedUtc)
            .Select(p=>new{p.Id,p.StayId,p.Title,p.Step,p.Revision,p.UpdatedUtc,p.OriginalVersion}).ToArrayAsync(ct);
        var banks=await ListingBanks(owner).Where(b=>b.LastFour.Length==4).OrderByDescending(b=>b.IsDefault).Select(b=>new{b.Id,b.LastFour,b.BankName,b.IsDefault}).ToArrayAsync(ct);
        var plan=id!=null?await rows.SingleOrDefaultAsync(p=>p.Id==id&&!p.Submitted,ct):
            stayId!=null?await rows.Where(p=>p.StayId==stayId).OrderBy(p=>p.Submitted).FirstOrDefaultAsync(ct):null;
        if(id!=null&&plan==null)throw new RequestError("پیش‌نویس پیدا نشد یا قبلاً ارسال شده است",404);
        return new{drafts,banks,eligible=await AcceptingBookings(owner,ct),plan=plan==null?null:new{
            plan.Id,plan.Revision,plan.Submitted,plan.OriginalVersion,plan.StayId,plan.Step,plan.BankId,plan.Panorama,
            fields=Fields(plan.Content),images=JsonSerializer.Deserialize<byte[][]>(plan.Gallery)}};
    }
    public Task<ListingPlan?> GalleryPlan(string owner,Guid stayId,CancellationToken ct)=>
        Set<ListingPlan>().AsNoTracking().Where(p=>p.OwnerId==owner&&p.StayId==stayId)
            .OrderBy(p=>p.Submitted).FirstOrDefaultAsync(ct);
    public Task<ListingPlan?> Plan(string owner,Guid id,CancellationToken ct)=>
        Set<ListingPlan>().AsNoTracking().SingleOrDefaultAsync(p=>p.OwnerId==owner&&p.Id==id,ct);
    public async Task WritePlan(ListingPlan plan,bool remove,CancellationToken ct,bool gallery=false)
    {
        if(remove)Remove(plan);
        else
        {
            if(plan.Submitted&&!gallery)await Set<ListingPlan>().Where(p=>p.StayId==plan.StayId&&p.Submitted&&p.OwnerId==plan.OwnerId).ExecuteDeleteAsync(ct);
            if(plan.Revision==1)Add(plan);
            else
            {
                Update(plan);
                Entry(plan).Property(p=>p.Revision).OriginalValue=plan.Revision-1;
            }
        }
        Add(new AuditEntry(Guid.NewGuid(),plan.OwnerId,gallery?(plan.Submitted?"gallery.submit":"gallery.draft"):remove?"listing.discard":plan.Submitted?"listing.submit":"listing.draft",
            plan.Id,DateTime.UtcNow,""){Revision=plan.Revision,Target=plan.StayId?.ToString()??plan.Id.ToString()});
        await CommitEnrollment(ct);
    }
}
