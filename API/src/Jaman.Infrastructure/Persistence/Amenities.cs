using System.Data;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IAmenityStore
{
    public async Task<AmenityCatalog> ReadAmenities(Actor actor,Guid? id,CancellationToken ct)
    {
        await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
        var rows=await Set<Amenities>().OrderBy(x=>x.SortOrder).ThenBy(x=>x.Name)
            .Select(x=>new AmenityRow(x.Id,x.Name,x.Category,x.Icon,x.SortOrder,x.Published,x.Revision,
                Set<StayAmenities>().Count(link=>link.AmenityId==x.Id))).ToArrayAsync(ct);
        AmenityLog[] history=[];
        Area[] listings=[];
        if(id is Guid key)
        {
            if(!rows.Any(x=>x.Id==key))throw new RequestError("امکان پیدا نشد",404);
            var manage=actor.Can("amenities.manage");
            history=await Set<AuditEntry>().Where(x=>x.ResourceId==key&&x.Action.StartsWith("amenity.")&&x.Revision!=null)
                .OrderByDescending(x=>x.Revision).Take(50)
                .Select(x=>new AmenityLog(x.ActorName??x.ActorId,x.Action,x.AtUtc,x.Target,manage?x.Reason:null,x.Revision)).ToArrayAsync(ct);
            if(actor.Can("stays.review"))listings=await LinkedStays(key).OrderBy(s=>s.Title).Take(50)
                .Select(s=>new Area(s.Id,s.Title)).ToArrayAsync(ct);
        }
        await tx.CommitAsync(ct);
        return new(rows,history,listings);
    }

    IQueryable<Stay> LinkedStays(Guid id)=>Stays.Where(s=>Set<StayAmenities>().Any(x=>x.StayId==s.Id&&x.AmenityId==id));

    public async Task SaveAmenity(Actor actor,AmenityCommand c,CancellationToken ct)
    {
        try
        {
            await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            var create=c.Action=="create";
            var row=await Set<Amenities>().FindAsync([c.Id],ct);
            if(create&&row!=null||!create&&row?.Revision!=c.Revision)
                throw new RequestError("نسخه تغییر کرده است. صفحه را تازه کنید",409);
            var names=await Set<Amenities>().Where(x=>x.Id!=c.Id).Select(x=>x.Name).ToListAsync(ct);
            if(names.Any(n=>LocationHandler.Normalize(n).Equals(c.Name,StringComparison.OrdinalIgnoreCase)))
                throw new RequestError("این نام قبلاً ثبت شده است",409);
            if(row==null)
            {
                row=new Amenities{Id=c.Id,Name=c.Name};
                Add(row);
            }
            if(!create&&(row.Published!=c.Published||row.Name!=c.Name))
                foreach(var stay in await LinkedStays(c.Id).ToListAsync(ct))stay.Version=Guid.NewGuid();
            var action=create?"created":row.Published==c.Published?"edited":c.Published?"published":"hidden";
            var target=row.Name==c.Name?c.Name:row.Name+" ← "+c.Name;
            row.Name=c.Name;
            row.Published=c.Published;
            row.Category=c.Category;
            row.Icon=c.Icon;
            row.SortOrder=c.SortOrder;
            row.Revision++;
            Add(new AuditEntry(Guid.NewGuid(),actor.Id,"amenity."+action,c.Id,DateTime.UtcNow,c.Reason)
                {Target=target[..Math.Min(160,target.Length)],Revision=row.Revision});
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch(Exception e) when(e is DbUpdateConcurrencyException ||
            e.GetBaseException() is SqlException{Number:2601 or 2627 or 1205}||
            Database.ProviderName=="Microsoft.EntityFrameworkCore.Sqlite"&&
            (e.GetBaseException().Message.Contains("UNIQUE constraint")||e.GetBaseException().Message.Contains("database is locked")))
        {throw new RequestError("امکان تکراری است یا تغییر کرده است. صفحه را تازه کنید",409);}
    }

    async Task<HashSet<Guid>> ValidateAmenities(Guid[] ids,CancellationToken ct)
    {
        var selected=ids.ToHashSet();
        if(selected.Count!=ids.Length||selected.Contains(Guid.Empty))throw new RequestError("انتخاب امکانات معتبر نیست");
        var active=(await Set<Amenities>().Where(x=>x.Published).Select(x=>x.Id).ToListAsync(ct)).ToHashSet();
        if(!selected.IsSubsetOf(active))throw new RequestError("یک یا چند امکان غیرفعال یا نامعتبر است");
        return active;
    }

    public async Task SetAmenities(Guid stayId,Guid[] ids,CancellationToken ct)
    {
        var active=await ValidateAmenities(ids,ct);
        var selected=ids.ToHashSet();
        var links=await Set<StayAmenities>().Where(x=>x.StayId==stayId).ToListAsync(ct);
        foreach(var link in links)
            if(active.Contains(link.AmenityId)&&!selected.Remove(link.AmenityId))Remove(link);
        foreach(var id in selected)Add(new StayAmenities{StayId=stayId,AmenityId=id});
    }

    async Task<AmenityOption[]> LoadAmenities(IQueryable<Stay> scope,Stay[] listings,CancellationToken ct)
    {
        var active=Set<Amenities>().Where(x=>x.Published);
        var options=await active.OrderBy(x=>x.SortOrder).ThenBy(x=>x.Name)
            .Select(x=>new AmenityOption(x.Id,x.Name,x.Category,x.Icon)).ToArrayAsync(ct);
        var links=(await Set<StayAmenities>().AsNoTracking().Where(x=>scope.Any(s=>s.Id==x.StayId)&&
            active.Any(a=>a.Id==x.AmenityId)).ToArrayAsync(ct)).ToLookup(x=>x.StayId,x=>x.AmenityId);
        foreach(var stay in listings)stay.AmenityIds=links[stay.Id].ToArray();
        return options;
    }
}
