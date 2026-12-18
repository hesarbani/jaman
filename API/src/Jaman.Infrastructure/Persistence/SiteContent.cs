using Microsoft.EntityFrameworkCore;
using Microsoft.Data.SqlClient;
using Jaman.Domain;
using Jaman.Application.Stays;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext:IContentStore
{
    IQueryable<ContentVersion> Versions=>Set<ContentVersion>().AsNoTracking();

    // A withdrawn or expired publication must never bring back an older one.
    IQueryable<ContentVersion> Live(DateTime now)
    {
        var effective=Versions.Where(v=>v.Action=="archive"||
            v.Action=="publish"&&(v.StartUtc==null||v.StartUtc<=now));
        return effective.Where(v=>v.Action=="publish"&&(v.EndUtc==null||v.EndUtc>now)&&
            !effective.Any(x=>x.ContentId==v.ContentId&&x.Revision>v.Revision));
    }
    public Task<ContentVersion?> Version(Guid id,int? version,CancellationToken ct)=>
        Versions.Where(v=>v.ContentId==id&&(version==null||v.Revision==version))
            .OrderByDescending(v=>v.Revision).FirstOrDefaultAsync(ct);

    public async Task<ContentPage> ContentPage(Guid? id,int? version,DateTime now,CancellationToken ct)
    {
        var q=id.HasValue?Versions.Where(v=>v.ContentId==id):
            Versions.Where(v=>!Versions.Any(x=>x.ContentId==v.ContentId&&x.Revision>v.Revision));
        var rows=await q.OrderByDescending(x=>x.AtUtc).ThenByDescending(x=>x.Revision)
            .Select(v=>new ContentSummary(v.ContentId,v.Revision,v.Kind,v.Slot,v.Title,v.Position,v.Action,
                v.AtUtc,v.ActorId,v.Reason,v.StartUtc,v.EndUtc)).ToArrayAsync(ct);
        var selected=id is Guid key?await Version(key,version??rows.FirstOrDefault()?.Revision,ct)
            ??throw new RequestError("محتوا پیدا نشد",404):null;
        var live=await Live(now).Where(x=>id==null||x.ContentId==id).Select(x=>new{x.ContentId,x.Revision})
            .ToDictionaryAsync(x=>x.ContentId,x=>x.Revision,ct);
        return new(rows,selected,live,now);
    }
    public Task<SiteBlock[]> Published(string? slot,Guid? id,DateTime now,CancellationToken ct)
    {
        var q=Live(now);
        q=id.HasValue?q.Where(x=>x.Kind=="article"&&x.ContentId==id):
            slot=="footer"?q.Where(x=>x.Slot.StartsWith("footer")):q.Where(x=>x.Slot==slot);
        return q.OrderBy(x=>x.Position).ThenByDescending(x=>x.AtUtc).ThenBy(x=>x.ContentId)
            .Select(x=>new SiteBlock(x.ContentId,x.Kind,x.Title,
                slot!=null&&x.Kind=="article"&&x.Body.Length>200?x.Body.Substring(0,200):x.Body,
                x.Position,x.Label,x.Link,x.Alt,x.Image,x.Slot)).ToArrayAsync(ct);
    }
    public async Task AppendVersion(ContentVersion version,CancellationToken ct)
    {
        Add(version);
        Add(new AuditEntry(Guid.NewGuid(),version.ActorId,"content."+version.Action,version.ContentId,
            version.AtUtc,version.Reason){Revision=version.Revision,Target=version.Title});
        try{await SaveChangesAsync(ct);}
        catch(DbUpdateException e) when(e.GetBaseException() is SqlException{Number:2601 or 2627}||
            Database.ProviderName=="Microsoft.EntityFrameworkCore.Sqlite"&&e.GetBaseException().Message.Contains("UNIQUE constraint"))
        {throw new RequestError("نسخه تغییر کرده است. صفحه را تازه کنید",409);}
    }
}
