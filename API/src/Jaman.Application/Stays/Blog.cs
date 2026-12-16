using System.Text.RegularExpressions;
using Jaman.Domain;

namespace Jaman.Application.Stays;

public record BlogText(string Body,string? SeoTitle=null,string? Description=null,string? Canonical=null,
    string? Focus=null,string? Alt=null,string? SocialTitle=null,string? SocialDescription=null,bool NoFollow=false);
public record BlogChange(Guid Id,int Revision,string Action,string Reason,string? Kind=null,string? Slug=null,
    string? Title=null,Guid? ParentId=null,Guid? CategoryId=null,string? Excerpt=null,string? Author=null,
    string? Tags=null,BlogText? Content=null,byte[]? Cover=null,bool NoIndex=false,DateTimeOffset? PublishUtc=null,int? Source=null);

public interface IBlogStore
{
    Task<object> BlogMap(DateTime now,CancellationToken ct);
    Task<object> BlogAudit(DateTime now,CancellationToken ct);
    Task<object> BlogAdmin(Guid? id,int? version,DateTime now,CancellationToken ct);
    Task<object> BlogPublic(string? kind,string? slug,DateTime now,CancellationToken ct);
    Task<byte[]?> BlogImage(Guid id,DateTime now,CancellationToken ct);
    Task SaveBlog(BlogChange c,Actor actor,DateTime now,CancellationToken ct);
}

public class BlogHandler(IBlogStore store,TimeProvider clock)
{
    static void Check(Actor a,string p)
    {
        if(!a.Can(p))throw new RequestError("مجوز این عملیات را ندارید.",403);
    }
    static string Clean(string? v)=>v?.Trim()??"";
    public static bool Slug(string? s)=>s is {Length:>0 and <=120} && !s.Contains("--") &&
        Regex.IsMatch(s,@"\A[a-z0-9آ-غف-يپچژکگی۰-۹]+(?:-[a-z0-9آ-غف-يپچژکگی۰-۹]+)*\z");
    public Task<object> Map(CancellationToken ct)=>store.BlogMap(clock.GetUtcNow().UtcDateTime,ct);
    public Task<object> Audit(Actor a,CancellationToken ct)
    {
        Check(a,"content.read");
        return store.BlogAudit(clock.GetUtcNow().UtcDateTime,ct);
    }
    public Task<object> Admin(Actor a,Guid? id,int? version,CancellationToken ct)
    {
        Check(a,"content.read");
        return store.BlogAdmin(id,version,clock.GetUtcNow().UtcDateTime,ct);
    }
    public Task<object> Public(string? kind,string? slug,CancellationToken ct)
    {
        if(kind==null?slug!=null:kind is not ("page" or "post")||!Slug(slug))throw new RequestError("نشانی معتبر نیست.",404);
        return store.BlogPublic(kind,slug,clock.GetUtcNow().UtcDateTime,ct);
    }
    public Task<byte[]?> Image(Guid id,CancellationToken ct)=>store.BlogImage(id,clock.GetUtcNow().UtcDateTime,ct);
    public async Task<Guid> Change(Actor a,BlogChange c,CancellationToken ct)
    {
        Check(a,"content.read");
        if(c.Action is "category" or "remove" or "publish" or "trash")Check(a,"content.publish");
        if(c.Action is not ("trash" or "publish")||c.Content!=null)Check(a,"content.manage");
        var now=clock.GetUtcNow().UtcDateTime;
        c=c with {Title=Clean(c.Title),Slug=Clean(c.Slug).ToLowerInvariant(),Reason=Clean(c.Reason),
            Excerpt=Clean(c.Excerpt),Tags=Clean(c.Tags),Author=Clean(c.Author)};
        if(c.Id==Guid.Empty||c.Revision<0||c.Reason.Length is <3 or >500||
           c.Action is not ("category" or "remove" or "draft" or "publish" or "trash" or "restore"))
            throw new RequestError("نوع تغییر، شناسه و دلیل تغییر را بررسی کنید.");
        if(c.Action=="category"||c.Action=="draft"||c.Action=="publish"&&c.Content!=null)
        {
            if(!Slug(c.Slug)||c.Slug is "category" or "tag" or "image" || c.Title.Length is <1 or >180||c.Excerpt.Length>500)
                throw new RequestError("عنوان، خلاصه یا نامک معتبر نیست. از حروف فارسی، لاتین، عدد و خط تیره استفاده کنید.");
            if(c.Action=="category")
            {
                if(c.Title.Length>100)throw new RequestError("نام دسته حداکثر ۱۰۰ نویسه است.");
            }
            else
            {
                var t=c.Content??throw new RequestError("متن را وارد کنید.");
                if(c.Kind is not ("post" or "page")||c.Kind=="page"&&c.CategoryId!=null||
                    c.Author.Length>100||c.Tags.Length>500||t.Body==null||t.Body.Length>60000||
                    t.SeoTitle?.Length>150||t.Description?.Length>350||t.Focus?.Length>100||
                    t.SocialTitle?.Length>150||t.SocialDescription?.Length>350||t.Alt?.Length>200)
                    throw new RequestError("نوع، متن یا طول فیلدهای نوشته معتبر نیست.");
                if(c.Cover!=null&&(!DisputeHandler.ValidImage(c.Cover)||string.IsNullOrWhiteSpace(t.Alt)))
                    throw new RequestError("تصویر شاخص و متن جایگزین آن را بررسی کنید.");
                if(!string.IsNullOrWhiteSpace(t.Canonical)&&(t.Canonical.Length>500||
                   !Uri.TryCreate(t.Canonical,UriKind.Absolute,out var uri)||uri.Scheme!="https"||uri.UserInfo!=""||uri.Fragment!=""))
                    throw new RequestError("نشانی اصلی باید یک URL کامل HTTPS بدون بخش # باشد.");
            }
        }
        await store.SaveBlog(c,a,now,ct);
        return c.Id;
    }
}
