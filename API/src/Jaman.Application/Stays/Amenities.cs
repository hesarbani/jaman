using System.Text.RegularExpressions;

namespace Jaman.Application.Stays;

public record AmenityOption(Guid Id,string Name,string Category,string? Icon);
public record AmenityRow(Guid Id,string Name,string Category,string? Icon,int SortOrder,bool Published,int Revision,int Stays);
public record AmenityLog(string Actor,string Action,DateTime AtUtc,string? Target,string? Reason,int? Revision);
public record AmenityCatalog(AmenityRow[] Rows,AmenityLog[] History,Area[] Listings);
public record AmenityCommand(Guid Id,string Name,string Category,string? Icon,int SortOrder,bool Published,int Revision,string Reason,string Action);

public interface IAmenityStore
{
    Task<AmenityCatalog> ReadAmenities(Actor actor,Guid? id,CancellationToken ct);
    Task SaveAmenity(Actor actor,AmenityCommand command,CancellationToken ct);
}

public class AmenityHandler(IAmenityStore store)
{
    public Task<AmenityCatalog> Read(Actor a,Guid? id,CancellationToken ct)
    {
        if(!a.Can("amenities.read"))throw new RequestError("دسترسی ندارید",403);
        return store.ReadAmenities(a,id,ct);
    }

    public Task Save(Actor a,AmenityCommand c,CancellationToken ct)
    {
        if(!a.Can("amenities.read")||!a.Can("amenities.manage"))throw new RequestError("دسترسی ندارید",403);
        if(c.Id==Guid.Empty||c.Action is not ("create" or "edit")||c.Revision<0||
           c.Action=="create"&&c.Revision!=0||c.SortOrder is <0 or >9999)
            throw new RequestError("شناسه، نسخه یا ترتیب نمایش معتبر نیست");
        var name=LocationHandler.Normalize(c.Name??"");
        if(name.Length is <2 or >100 || !name.Any(char.IsLetter) ||
           !Regex.IsMatch(name,@"^[\p{L}\p{Nd} ()+/-]+$"))throw new RequestError("نام امکان معتبر نیست");
        if(c.Category is not ("general" or "kitchen" or "climate" or "outdoor" or "entertainment" or "safety" or "access" or "bath"))
            throw new RequestError("دسته‌بندی معتبر نیست");
        if(c.Icon is not (null or "check" or "wifi" or "car" or "kitchen" or "tree" or "pool" or "tv" or "fridge" or
            "snow" or "heat" or "washer" or "shower" or "access" or "fire" or "medical" or "bed" or "game" or "coffee" or "lift"))
            throw new RequestError("نماد معتبر نیست");
        var reason=(c.Reason??"").Trim();
        if(reason.Length is <5 or >500)throw new RequestError("دلیل را در ۵ تا ۵۰۰ نویسه بنویسید");
        return store.SaveAmenity(a,c with{Name=name,Reason=reason},ct);
    }
}
