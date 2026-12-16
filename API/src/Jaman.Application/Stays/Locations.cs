using System.Text.RegularExpressions;

namespace Jaman.Application.Stays;

public record Area(Guid Id,string Name);
public record Destination(Guid Id,string City,Guid ProvinceId,string Province,Area[] Districts);
public record LocationRow(Guid Id,string Level,Guid? ParentId,string Name,string? Slug,decimal? Latitude,
    decimal? Longitude,int SortOrder,bool Published,int Revision,bool Visible,int Children,int Stays);
public record LocationEvent(string Actor,string Action,DateTime AtUtc,string? Target,string? Reason,int? Revision);
public record LocationCatalog(LocationRow[] Rows,LocationEvent[] History,Area[] Listings);
public record LocationCommand(Guid Id,string Level,Guid? ParentId,string Name,string? Slug,decimal? Latitude,
    decimal? Longitude,int SortOrder,bool Published,int Revision,string Reason,string Action);

public interface ILocationStore
{
    Task<LocationCatalog> Catalog(Actor actor,Guid? id,string? level,CancellationToken ct);
    Task SaveLocation(Actor actor,LocationCommand command,CancellationToken ct);
}

public class LocationHandler(ILocationStore store)
{
    public static string Normalize(string name)=>Regex.Replace(name.Trim().Replace('ي','ی').Replace('ك','ک')
        .Replace('‌',' '),@"\s+"," ");
    static bool Valid(string? level)=>level is "province" or "city" or "district";

    public Task<LocationCatalog> Read(Actor a,Guid? id,string? level,CancellationToken ct)
    {
        if(!a.Can("locations.read"))throw new RequestError("دسترسی ندارید",403);
        if(id.HasValue?!Valid(level):level!=null)throw new RequestError("مسیر مقصد معتبر نیست");
        return store.Catalog(a,id,level,ct);
    }

    public Task Save(Actor a,LocationCommand c,CancellationToken ct)
    {
        if(!a.Can("locations.read")||!a.Can("locations.manage"))throw new RequestError("دسترسی ندارید",403);
        if(c.Id==Guid.Empty||!Valid(c.Level)||(c.Level=="province")!=(!c.ParentId.HasValue)||
            c.Action is not ("create" or "edit")||c.Revision<0||c.Action=="create"&&c.Revision!=0)
            throw new RequestError("مشخصات مقصد معتبر نیست");
        var name=Normalize(c.Name??"");
        var slug=string.IsNullOrWhiteSpace(c.Slug)?null:c.Slug.Trim().ToLowerInvariant();
        if(name.Length<2||name.Length>(c.Level=="city"?60:100)||!Regex.IsMatch(name,@"^[آ-یءئؤأإۀ][آ-یءئؤأإۀ۰-۹0-9 -]*$")||
            name.Any(x=>!char.IsLetterOrDigit(x)&&x!=' '&&x!='-'))
            throw new RequestError("نام فارسی مقصد را وارد کنید");
        if(slug!=null&&(slug.Length>120||!Regex.IsMatch(slug,@"^[a-z0-9]+(-[a-z0-9]+)*$")))
            throw new RequestError("نامک باید از حروف انگلیسی، عدد و خط تیره تشکیل شود");
        if(c.SortOrder is <0 or >9999 || c.Latitude.HasValue!=c.Longitude.HasValue ||
           c.Latitude is <-90 or >90 || c.Longitude is <-180 or >180 ||
           new[]{c.Latitude,c.Longitude}.Any(x=>x.HasValue&&decimal.Round(x.Value,6)!=x))
            throw new RequestError("ترتیب یا مختصات جغرافیایی معتبر نیست");
        if((c.Reason??"").Trim().Length is <5 or >500)throw new RequestError("دلیل را در ۵ تا ۵۰۰ نویسه بنویسید");
        return store.SaveLocation(a,c with{Name=name,Slug=slug,Reason=c.Reason!.Trim()},ct);
    }
}
