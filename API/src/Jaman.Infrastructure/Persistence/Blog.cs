using System.Data;
using System.Text.Json;
using Jaman.Domain;
using Jaman.Application.Stays;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IBlogStore
{
    IQueryable<BlogRevision> BlogVersions=>Set<BlogRevision>().AsNoTracking();
    IQueryable<BlogRevision> PublishedBlog(DateTime now)
    {
        var effective=BlogVersions.Where(x=>x.Action=="trash"||x.Action=="publish"&&x.PublishUtc<=now);
        return effective.Where(v=>v.Action=="publish"&&!effective.Any(x=>x.EntryId==v.EntryId&&x.Revision>v.Revision));
    }
    Task<BlogCategory[]> Categories(CancellationToken ct)=>Set<BlogCategory>().AsNoTracking().OrderBy(x=>x.Name).ToArrayAsync(ct);
    static BlogText TextOf(BlogRevision v)=>JsonSerializer.Deserialize<BlogText>(v.Content)!;

    public async Task<object> BlogMap(DateTime now,CancellationToken ct)
    {
        var query=from e in Set<BlogEntry>() join v in PublishedBlog(now) on e.Id equals v.EntryId
            where !v.NoIndex orderby v.PublishUtc descending,e.Id
            select new {e.Kind,e.Slug,v.PublishUtc,v.Tags,v.CategoryId,v.Content};
        var rows=new List<object>();
        await foreach(var x in query.AsAsyncEnumerable().WithCancellation(ct))
        {
            var t=JsonSerializer.Deserialize<BlogText>(x.Content)!;
            rows.Add(new{x.Kind,x.Slug,x.PublishUtc,x.Tags,x.CategoryId,t.Canonical});
        }
        return new {rows,categories=await Categories(ct)};
    }

    public async Task<object> BlogAudit(DateTime now,CancellationToken ct)
    {
        var live=PublishedBlog(now);
        var query=from e in Set<BlogEntry>() join v in live on e.Id equals v.EntryId
            orderby v.PublishUtc descending
            select new {e.Id,e.Kind,e.Slug,v.Title,v.Excerpt,v.NoIndex,v.Content,hasCover=v.Cover!=null,v.Revision};
        var results=new List<object>();
        await foreach(var x in query.AsAsyncEnumerable().WithCancellation(ct))
        {
            var t=JsonSerializer.Deserialize<BlogText>(x.Content)!;
            results.Add(new{x.Id,x.Kind,x.Slug,x.Title,x.NoIndex,x.Revision,x.hasCover,t.SeoTitle,t.Description,
                t.Canonical,t.NoFollow,t.Focus,t.Alt,t.SocialTitle,hasHeading=t.Body.Split('\n').Any(s=>s.Trim().StartsWith("## ")),
                links=System.Text.RegularExpressions.Regex.Matches(t.Body,@"\]\((/(?:blog|pages)/[^/\s?#)]+)(?:[?#][^\s)]*)?\)")
                    .Select(m=>m.Groups[1].Value).Distinct().ToArray(),
                hasExcerpt=x.Excerpt.Length>0});
        }
        return results;
    }

    public async Task<object> BlogAdmin(Guid? id,int? version,DateTime now,CancellationToken ct)
    {
        var categories=await Categories(ct);
        var live=PublishedBlog(now);
        var rows=await (from e in Set<BlogEntry>() join v in BlogVersions on e.Id equals v.EntryId
            where id==null?e.Revision==v.Revision:e.Id==id
            orderby v.AtUtc descending,v.Revision descending
            select new {e.Id,e.Kind,e.Slug,v.Title,v.CategoryId,v.Author,v.Revision,v.Action,v.ActorId,v.AtUtc,v.PublishUtc,
                v.Reason,v.NoIndex,isLive=live.Any(x=>x.EntryId==v.EntryId&&x.Revision==v.Revision),
                hasLive=live.Any(x=>x.EntryId==e.Id),
                locked=BlogVersions.Any(x=>x.EntryId==e.Id&&x.Action=="publish")}).ToArrayAsync(ct);
        if(id==null)return new {categories,rows,now};
        var selected=await BlogVersions.SingleOrDefaultAsync(x=>x.EntryId==id&&x.Revision==(version??(rows.Length==0?0:rows[0].Revision)),ct)
            ??throw new RequestError("نسخه یافت نشد.",404);
        return new {categories,rows,now,selected=new {selected.Excerpt,selected.Tags,selected.Cover,content=TextOf(selected)}};
    }

    public async Task<object> BlogPublic(string? kind,string? slug,DateTime now,CancellationToken ct)
    {
        var live=PublishedBlog(now);
        if(kind!=null)
        {
            var v=await (from e in Set<BlogEntry>() join x in live on e.Id equals x.EntryId
                where e.Kind==kind&&e.Slug==slug select x).SingleOrDefaultAsync(ct)
                ??throw new RequestError("مطلب یافت نشد.",404);
            return new {id=v.EntryId,kind,slug,v.Title,v.CategoryId,v.Author,v.Tags,v.Excerpt,v.NoIndex,v.PublishUtc,
                hasCover=v.Cover!=null,content=TextOf(v) with {Focus=null}};
        }
        var rows=await (from e in Set<BlogEntry>() join v in live on e.Id equals v.EntryId
            orderby v.PublishUtc descending,e.Id
            select new {e.Id,e.Kind,e.Slug,v.Title,v.Author,v.Tags,v.Excerpt,v.CategoryId,v.NoIndex,v.PublishUtc,hasCover=v.Cover!=null})
            .ToArrayAsync(ct);
        return new {categories=await Categories(ct),rows};
    }
    public Task<byte[]?> BlogImage(Guid id,DateTime now,CancellationToken ct)=>
        PublishedBlog(now).Where(x=>x.EntryId==id).Select(x=>x.Cover).SingleOrDefaultAsync(ct);

    static RequestError BlogConflict()=>new("این نامک قبلاً ثبت شده یا نسخه تغییر کرده است. فهرست را تازه کنید.",409);
    public async Task SaveBlog(BlogChange c,Actor actor,DateTime now,CancellationToken ct)
    {
        await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
        if(c.Action is "category" or "remove")
        {
            var all=await Set<BlogCategory>().ToDictionaryAsync(x=>x.Id,ct);
            var cat=all.GetValueOrDefault(c.Id);
            if((cat?.Revision??0)!=c.Revision)throw BlogConflict();
            if(c.Action=="remove")
            {
                if(cat==null)throw new RequestError("دسته یافت نشد.",404);
                if(all.Values.Any(x=>x.ParentId==c.Id)||await BlogVersions.AnyAsync(x=>x.CategoryId==c.Id,ct))
                    throw new RequestError("دسته دارای زیردسته یا سابقه استفاده در نوشته است.",409);
                Remove(cat);
            }
            else
            {
                var parent=c.ParentId;
                var seen=new HashSet<Guid>{c.Id};
                while(parent is Guid key)
                {
                    if(!seen.Add(key)||!all.TryGetValue(key,out var ancestor))throw new RequestError("انتخاب این والد باعث چرخه می‌شود یا والد وجود ندارد.");
                    parent=ancestor.ParentId;
                }
                if(cat==null){cat=new BlogCategory{Id=c.Id,Slug=c.Slug!,Name=c.Title!};Add(cat);}
                cat.Revision++;cat.ParentId=c.ParentId;cat.Slug=c.Slug!;cat.Name=c.Title!;cat.Description=c.Excerpt!;
            }
        }
        else
        {
            var entry=await Set<BlogEntry>().SingleOrDefaultAsync(x=>x.Id==c.Id,ct);
            if((entry?.Revision??0)!=c.Revision)throw BlogConflict();
            BlogRevision row;
            if(c.Action=="draft"||c.Action=="publish"&&c.Content!=null)
            {
                if(c.CategoryId!=null&&!await Set<BlogCategory>().AnyAsync(x=>x.Id==c.CategoryId,ct))
                    throw new RequestError("دسته وجود ندارد.");
                if(entry==null){entry=new BlogEntry{Id=c.Id,Kind=c.Kind!,Slug=c.Slug!};Add(entry);}
                if(entry.Kind!=c.Kind||entry.Slug!=c.Slug&&await BlogVersions.AnyAsync(x=>x.EntryId==c.Id&&x.Action=="publish",ct))
                    throw new RequestError("نوع محتوا و نامک پس از انتشار قابل تغییر نیستند.");
                entry.Slug=c.Slug!;
                row=new BlogRevision{EntryId=c.Id,CategoryId=c.CategoryId,Title=c.Title!,Excerpt=c.Excerpt!,Author=c.Author!,
                    Tags=c.Tags!,Cover=c.Cover,NoIndex=c.NoIndex,Content=JsonSerializer.Serialize(c.Content),
                    Action=c.Action,Reason=c.Reason,ActorId=actor.Id};
            }
            else
            {
                if(entry==null)throw new RequestError("مطلب یافت نشد.",404);
                var source=c.Action=="restore"?c.Source:c.Revision;
                row=await BlogVersions.SingleOrDefaultAsync(x=>x.EntryId==c.Id&&x.Revision==source,ct)
                    ??throw new RequestError("نسخه یافت نشد.",404);
                if(c.Action=="publish"&&row.Action=="trash")throw new RequestError("ابتدا نوشته را بازیابی کنید.");
            }
            if(c.Action=="publish"&&(string.IsNullOrWhiteSpace(TextOf(row).Body)||entry.Kind=="post"&&row.CategoryId==null))
                throw new RequestError("انتشار به متن و برای مقاله به دسته نیاز دارد.");
            row.Revision=++entry.Revision;row.AtUtc=now;row.ActorId=actor.Id;row.Reason=c.Reason;row.Action=c.Action;
            row.PublishUtc=c.Action=="publish"?(c.PublishUtc?.UtcDateTime>now?c.PublishUtc.Value.UtcDateTime:now):null;
            Add(row);
        }
        Add(new AuditEntry(Guid.NewGuid(),actor.Id,"blog."+c.Action,c.Id,now,c.Reason){Revision=c.Revision+1});
        try {await SaveChangesAsync(ct);await tx.CommitAsync(ct);}
        catch(DbUpdateConcurrencyException){throw BlogConflict();}
        catch(DbUpdateException e) when(e.GetBaseException() is SqlException{Number:2601 or 2627}||
            e.GetBaseException().Message.Contains("UNIQUE constraint")){throw BlogConflict();}
    }
}
