using Microsoft.EntityFrameworkCore;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Jaman.Application.Stays;

namespace Jaman.Infrastructure.Persistence;
public sealed partial class JamanDbContext
{
    public async Task<HouseSelection> Selection(string owner,Guid stayId,CancellationToken ct)
    {
        var stay=await Stays.Where(s=>s.Id==stayId&&s.Owner==owner).Select(s=>new{s.Version,s.HouseRules}).SingleOrDefaultAsync(ct)
            ??throw new RequestError("اقامتگاه پیدا نشد",404);
        var plan=await Set<ListingPlan>().Where(p=>p.OwnerId==owner&&p.StayId==stayId).OrderBy(p=>p.Submitted)
            .Select(p=>new{p.Id,p.Submitted,p.OriginalVersion,p.Revision,p.Content}).FirstOrDefaultAsync(ct);
        bool draft=plan is {Submitted:false};
        if(draft&&plan!.OriginalVersion!=stay.Version)
            throw new RequestError("پیش‌نویس به نسخه قدیمی تعلق دارد. آن را در اقامتگاه‌های من بررسی کنید",409);
        var fields=plan==null?null:Fields(plan.Content);
        var ids=draft?fields!.AmenityIds??[]:await (from link in Set<StayAmenities>()
            join item in Set<Amenities>() on link.AmenityId equals item.Id
            where link.StayId==stayId&&item.Published select item.Id).ToArrayAsync(ct);
        var rules=draft?fields!.ToHouseRules():stay.HouseRules??(string.IsNullOrEmpty(fields?.Arrival)?null:fields.ToHouseRules());
        return new(stayId,stay.Version,plan?.Id,plan?.Revision??0,draft,await AcceptingBookings(owner,ct),ids,rules);
    }
    public async Task SaveSelection(ListingPlan? plan,AuditEntry audit,CancellationToken ct)
    {
        if(plan!=null)
        {
            if(!plan.Submitted)await ValidateAmenities(Fields(plan.Content).AmenityIds??[],ct);
            Attach(plan);
            var entry=Entry(plan);
            entry.Property(p=>p.Revision).OriginalValue=plan.Revision-1;
            entry.Property(p=>p.Revision).IsModified=true;
            entry.Property(p=>p.Content).IsModified=true;
            entry.Property(p=>p.UpdatedUtc).IsModified=true;
        }
        Add(audit);
        await Commit(ct);
    }
}
