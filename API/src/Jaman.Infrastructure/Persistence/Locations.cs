using System.Data;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : ILocationStore
{
    IQueryable<Stay> LocatedStays => Stays.Where(s=>s.CityId==null ||
        Set<Cities>().Any(c=>c.Id==s.CityId&&c.Published&&Set<Provinces>().Any(p=>p.Id==c.ProvinceId&&p.Published)) &&
        (s.DistrictId==null||Set<Districts>().Any(d=>d.Id==s.DistrictId&&d.CityId==s.CityId&&d.Published)));
    public Task<bool> LocationVisible(Guid id,CancellationToken ct)=>LocatedStays.AnyAsync(x=>x.Id==id,ct);

    async Task<Destination[]> Choices(bool active,CancellationToken ct)
    {
        var areas=(await Set<Districts>().Where(x=>!active||x.Published).OrderBy(x=>x.SortOrder).ThenBy(x=>x.Name)
            .Select(x=>new{x.Id,x.CityId,x.Name}).ToArrayAsync(ct)).ToLookup(x=>x.CityId,x=>new Area(x.Id,x.Name));
        var cities=await (from c in Set<Cities>() join p in Set<Provinces>() on c.ProvinceId equals p.Id
            where !active||c.Published&&p.Published orderby p.SortOrder,p.Name,c.SortOrder,c.Name
            select new {c.Id,c.Name,c.ProvinceId,Province=p.Name}).ToArrayAsync(ct);
        return cities.Select(x=>new Destination(x.Id,x.Name,x.ProvinceId,x.Province,areas[x.Id].ToArray())).ToArray();
    }

    public async Task SetDestination(Stay stay,Guid? city,Guid? district,string name,CancellationToken ct)
    {
        name=LocationHandler.Normalize(name);
        if(city==null&&district==null&&stay.CityId!=null&&stay.City==name)
        {
            city=stay.CityId;
            district=stay.DistrictId;
        }
        if(city==null)
        {
            if(district!=null)throw new RequestError("شهر منطقه را انتخاب کنید");
            if(!await Set<Cities>().AnyAsync(ct)){stay.City=name;return;}
            var ids=await Set<Cities>().Where(x=>x.Name==name).Select(x=>x.Id).Take(2).ToListAsync(ct);
            if(ids.Count!=1)throw new RequestError("استان و شهر را از فهرست انتخاب کنید");
            city=ids[0];
        }
        var canonical=await Set<Cities>().Where(c=>c.Id==city&&c.Published&&
            Set<Provinces>().Any(p=>p.Id==c.ProvinceId&&p.Published)).Select(c=>c.Name).SingleOrDefaultAsync(ct);
        if(canonical==null||LocationHandler.Normalize(canonical)!=name||district!=null&&
           !await Set<Districts>().AnyAsync(d=>d.Id==district&&d.CityId==city&&d.Published,ct))
            throw new RequestError("شهر یا منطقه معتبر و فعال نیست");
        stay.CityId=city;
        stay.DistrictId=district;
        stay.City=canonical;
    }

    IQueryable<Stay> Branch(string level,Guid id)=>level switch{
        "province"=>Stays.Where(s=>Set<Cities>().Any(c=>c.ProvinceId==id&&c.Id==s.CityId)),
        "city"=>Stays.Where(s=>s.CityId==id),
        _=>Stays.Where(s=>s.DistrictId==id)
    };

    public async Task<LocationCatalog> Catalog(Actor actor,Guid? id,string? level,CancellationToken ct)
    {
        await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
        var provinces=await Set<Provinces>().AsNoTracking().ToDictionaryAsync(p=>p.Id,ct);
        var cities=await Set<Cities>().AsNoTracking().ToDictionaryAsync(c=>c.Id,ct);
        var districts=await Set<Districts>().AsNoTracking().ToListAsync(ct);
        var byProvince=cities.Values.ToLookup(c=>c.ProvinceId);
        var byCity=districts.ToLookup(d=>d.CityId);
        var counts=await Stays.Where(s=>s.CityId!=null).GroupBy(x=>new{x.CityId,x.DistrictId})
            .Select(g=>new{g.Key.CityId,g.Key.DistrictId,Count=g.Count()}).ToArrayAsync(ct);
        var cityCounts=counts.GroupBy(x=>x.CityId!.Value).ToDictionary(g=>g.Key,g=>g.Sum(x=>x.Count));
        var districtCounts=counts.Where(x=>x.DistrictId!=null).ToDictionary(x=>x.DistrictId!.Value,x=>x.Count);
        var rows=new List<LocationRow>();
        void Row(ILocation x,string kind,Guid? parent,bool visible,int children,int stays)=>
            rows.Add(new(x.Id,kind,parent,x.Name,x.Slug,x.Latitude,x.Longitude,x.SortOrder,x.Published,
                x.Revision,x.Published&&visible,children,stays));
        foreach(var p in provinces.Values)
        {
            var children=byProvince[p.Id];
            Row(p,"province",null,true,children.Count(),children.Sum(c=>cityCounts.GetValueOrDefault(c.Id)));
            foreach(var c in children)
            {
                Row(c,"city",p.Id,p.Published,byCity[c.Id].Count(),cityCounts.GetValueOrDefault(c.Id));
                foreach(var d in byCity[c.Id])
                    Row(d,"district",c.Id,p.Published&&c.Published,0,districtCounts.GetValueOrDefault(d.Id));
            }
        }
        LocationEvent[] history=[];
        Area[] listings=[];
        if(id is Guid key)
        {
            if(!rows.Any(x=>x.Id==key&&x.Level==level))throw new RequestError("مقصد پیدا نشد",404);
            var prefix="location."+level+".";
            var manage=actor.Can("locations.manage");
            history=await Set<AuditEntry>().Where(x=>x.ResourceId==key&&x.Action.StartsWith(prefix))
                .OrderByDescending(x=>x.Revision).Take(50)
                .Select(x=>new LocationEvent(x.ActorName??x.ActorId,x.Action,x.AtUtc,x.Target,manage?x.Reason:null,x.Revision)).ToArrayAsync(ct);
            if(actor.Can("stays.review"))listings=await Branch(level!,key).OrderBy(s=>s.Title).Take(50)
                .Select(s=>new Area(s.Id,s.Title)).ToArrayAsync(ct);
        }
        await tx.CommitAsync(ct);
        return new(rows.OrderBy(x=>x.SortOrder).ThenBy(x=>x.Name).ToArray(),history,listings);
    }

    public async Task SaveLocation(Actor actor,LocationCommand c,CancellationToken ct)
    {
        try
        {
            await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            var create=c.Action=="create";
            ILocation? row=c.Level switch{
                "province"=>await Set<Provinces>().FindAsync([c.Id],ct),
                "city"=>await Set<Cities>().FindAsync([c.Id],ct),
                _=>await Set<Districts>().FindAsync([c.Id],ct)
            };
            if(create&&row!=null||!create&&row?.Revision!=c.Revision)
                throw new RequestError("نسخه مقصد تغییر کرده است. صفحه را تازه کنید",409);
            if(c.Level=="city"&&!await Set<Provinces>().AnyAsync(p=>p.Id==c.ParentId,ct)||
                c.Level=="district"&&!await Set<Cities>().AnyAsync(x=>x.Id==c.ParentId,ct))
                throw new RequestError("استان یا شهر بالادست پیدا نشد");
            var siblings=c.Level switch{
                "province"=>Set<Provinces>().Where(x=>x.Id!=c.Id).Select(x=>new{x.Name,x.Slug}),
                "city"=>Set<Cities>().Where(x=>x.Id!=c.Id&&x.ProvinceId==c.ParentId).Select(x=>new{x.Name,x.Slug}),
                _=>Set<Districts>().Where(x=>x.Id!=c.Id&&x.CityId==c.ParentId).Select(x=>new{x.Name,x.Slug})
            };
            if((await siblings.ToListAsync(ct)).Any(x=>LocationHandler.Normalize(x.Name)==c.Name||c.Slug!=null&&x.Slug==c.Slug))
                throw new RequestError("نام یا نامک تکراری است",409);
            if(row==null)
            {
                row=c.Level switch{
                    "province"=>new Provinces{Name=c.Name},
                    "city"=>new Cities{Name=c.Name},
                    _=>new Districts{Name=c.Name}
                };
                row.Id=c.Id;
                Add((object)row);
            }
            var moved=!create&&(row is Cities city&&city.ProvinceId!=c.ParentId||row is Districts district&&district.CityId!=c.ParentId);
            if(moved&&await Branch(c.Level,c.Id).AnyAsync(ct))
                throw new RequestError("امکان جابه‌جایی مقصد دارای اقامتگاه وجود ندارد",409);
            if(!create&&(row.Name!=c.Name||row.Published!=c.Published))
                foreach(var stay in await Branch(c.Level,c.Id).ToListAsync(ct))
                {
                    if(c.Level=="city")stay.City=c.Name;
                    stay.Version=Guid.NewGuid();
                }
            var action=create?"created":row.Published!=c.Published?(c.Published?"published":"hidden"):moved?"moved":"edited";
            var target=row.Name==c.Name?c.Name:row.Name+" ← "+c.Name;
            if(row is Cities town)town.ProvinceId=c.ParentId!.Value;
            if(row is Districts area)area.CityId=c.ParentId!.Value;
            row.Name=c.Name;
            row.Slug=c.Slug;
            row.Latitude=c.Latitude;
            row.Longitude=c.Longitude;
            row.SortOrder=c.SortOrder;
            row.Published=c.Published;
            row.Revision++;
            Add(new AuditEntry(Guid.NewGuid(),actor.Id,$"location.{c.Level}.{action}",c.Id,DateTime.UtcNow,c.Reason)
                {Target=target[..Math.Min(160,target.Length)],Revision=row.Revision});
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch(Exception e) when(e is DbUpdateConcurrencyException ||
            e.GetBaseException() is SqlException{Number:2601 or 2627 or 1205}||
            Database.ProviderName=="Microsoft.EntityFrameworkCore.Sqlite"&&
            (e.GetBaseException().Message.Contains("UNIQUE constraint")||e.GetBaseException().Message.Contains("database is locked")))
        {throw new RequestError("مقصد تکراری است یا تغییر کرده است. صفحه را تازه کنید",409);}
    }
}
