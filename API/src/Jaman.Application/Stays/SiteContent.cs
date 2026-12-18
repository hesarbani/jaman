using Jaman.Domain;

namespace Jaman.Application.Stays;

public record ContentInput(string Kind,string Slot,string Title,string Body,int Position,string? Label=null,string? Link=null,
    string? Alt=null,byte[]? Image=null,DateTimeOffset? StartUtc=null,DateTimeOffset? EndUtc=null);
public record ContentChange(Guid Id,int Revision,string Action,string Reason,ContentInput? Value=null,int? Source=null);
public record ContentSummary(Guid Id,int Revision,string Kind,string Slot,string Title,int Position,string Action,
    DateTime AtUtc,string ActorId,string Reason,DateTime? StartUtc,DateTime? EndUtc);
public record ContentPage(ContentSummary[] Rows,ContentVersion? Selected,Dictionary<Guid,int> Live,DateTime Now);
public record SiteBlock(Guid Id,string Kind,string Title,string Body,int Position,string? Label,string? Link,string? Alt,byte[]? Image,string? Slot=null);
public interface IContentStore
{
    Task<ContentPage> ContentPage(Guid? id,int? version,DateTime now,CancellationToken ct);
    Task<SiteBlock[]> Published(string? slot,Guid? id,DateTime now,CancellationToken ct);
    Task<ContentVersion?> Version(Guid id,int? version,CancellationToken ct);
    Task AppendVersion(ContentVersion version,CancellationToken ct);
}

public class ContentHandler(IContentStore store,TimeProvider clock)
{
    static bool Footer(string? slot)=>slot is "footerIntro" or "footerTravel" or "footerHelp" or "footerAbout" or "footerCity" or "footerSocial" or "footerApp" or "footerContact";
    static bool Slot(string? slot)=>slot is "home" or "search" or "support" || Footer(slot);
    static bool FooterLink(string slot,string link)
    {
        if(link.Length>200 || link.Any(c=>char.IsWhiteSpace(c)||char.IsControl(c)||c=='\\'))return false;
        if(slot=="footerContact")
            return System.Text.RegularExpressions.Regex.IsMatch(link,@"^(tel:\+?[0-9]{5,15}|mailto:[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})$");
        if(slot is "footerSocial" or "footerApp")
            return link.StartsWith("https://",StringComparison.Ordinal) && Uri.TryCreate(link,UriKind.Absolute,out var uri)
                && uri.UserInfo.Length==0 && uri.HostNameType==UriHostNameType.Dns && uri.Host.Contains('.');
        return Link(link) || link is "/blog" or "/compare" or "/trip-planner" or "/account/messages" or "/account/loyalty" or "/account/price-alerts" ||
            System.Text.RegularExpressions.Regex.IsMatch(link,@"^/(search\?(q=[^&#?]+|category=[0-7])|(pages|blog)/[\p{L}\p{N}_%-]+)$");
    }
    static void Require(Actor a,string permission)
    {
        if(!a.Can(permission))throw new RequestError("دسترسی ندارید",403);
    }
    public Task<ContentPage> Admin(Actor a,Guid? id,int? version,CancellationToken ct)
    {
        Require(a,"content.read");
        return store.ContentPage(id,version,clock.GetUtcNow().UtcDateTime,ct);
    }
    public Task<SiteBlock[]> Public(string? slot,Guid? id,CancellationToken ct)
    {
        if(id==null?slot!="footer"&&!Slot(slot):slot!=null)throw new RequestError("جایگاه معتبر نیست");
        return store.Published(slot,id,clock.GetUtcNow().UtcDateTime,ct);
    }
    static string? Clean(string? v)=>string.IsNullOrWhiteSpace(v)?null:v.Trim();
    static bool Link(string v)=>v is "/" or "/search" or "/support" or "/account/bookings" or "/account/favorites" ||
        v.StartsWith("/properties/",StringComparison.Ordinal)&&Guid.TryParseExact(v[12..],"D",out _)||
        v.StartsWith("/pages?id=",StringComparison.Ordinal)&&Guid.TryParseExact(v[10..],"D",out _);
    public async Task<Guid> Change(Actor a,ContentChange c,CancellationToken ct)
    {
        Require(a,"content.read");
        Require(a,c.Action is "publish" or "archive"?"content.publish":"content.manage");
        var now=clock.GetUtcNow().UtcDateTime;
        var reason=Clean(c.Reason);
        if(c.Id==Guid.Empty||reason==null||reason.Length is <3 or >500||c.Action is not ("draft" or "publish" or "restore" or "archive"))
            throw new RequestError("شناسه، نوع اقدام یا دلیل معتبر نیست");
        var prev=await store.Version(c.Id,null,ct);
        if((prev?.Revision??0)!=c.Revision)throw new RequestError("محتوا تغییر کرده است. صفحه را تازه کنید",409);
        ContentVersion next;
        if(c.Action=="draft")
        {
            var v=c.Value??throw new RequestError("محتوا را کامل کنید");
            var title=Clean(v.Title);var body=Clean(v.Body)??"";
            var alt=Clean(v.Alt);var link=Clean(v.Link);var label=Clean(v.Label);
            if(!Slot(v.Slot)||v.Kind is not ("hero" or "banner" or "article" or "notice" or "faq")||
                v.Kind=="hero"&&v.Slot!="home"||v.Position is <0 or >999)
                throw new RequestError("نوع، جایگاه یا ترتیب نمایش معتبر نیست");
            if(title==null||title.Length is <3 or >120||body.Length>(v.Kind=="article"?6000:v.Kind=="faq"?1500:240)||
                v.Kind is "article" or "faq"&&body.Length<3)
                throw new RequestError("عنوان یا متن متناسب با نوع محتوا وارد کنید");
            if(Footer(v.Slot))
            {
                if(v.Kind!="notice" || v.Image!=null || label!=null ||
                   (v.Slot=="footerIntro" ? body.Length<3 || link!=null : body.Length!=0 || link==null || !FooterLink(v.Slot,link)))
                    throw new RequestError("محتوای فوتر یا نشانی مقصد معتبر نیست");
            }
            else if((link==null)!=(label==null)||label?.Length>40||link!=null&&!Link(link))
                throw new RequestError("متن دکمه و نشانی داخلی معتبر وارد کنید");
            if(v.Kind=="banner"&&v.Image==null||v.Image!=null&&(!DisputeHandler.ValidImage(v.Image)||alt==null||alt.Length>160))
                throw new RequestError("تصویر JPEG تا ۳۶ کیلوبایت همراه با متن جایگزین لازم است");
            if(v.EndUtc<=v.StartUtc)throw new RequestError("پایان نمایش باید بعد از شروع باشد");
            next=new ContentVersion{ContentId=c.Id,Kind=v.Kind,Slot=v.Slot,Title=title,Body=body,Position=v.Position,
                StartUtc=v.StartUtc?.UtcDateTime,EndUtc=v.EndUtc?.UtcDateTime,Alt=v.Image==null?null:alt,Image=v.Image,
                Link=link,Label=label,ActorId=a.Id,Reason=reason,Action=c.Action};
        }
        else
        {
            next=prev??throw new RequestError("محتوا پیدا نشد",404);
            if(c.Action=="restore")
            {
                if(c.Source is not >0||c.Source>=c.Revision)throw new RequestError("نسخه قبلی را انتخاب کنید");
                next=await store.Version(c.Id,c.Source,ct)??throw new RequestError("نسخه پیدا نشد",404);
            }
            if(c.Action=="publish"&&(next.Action is not ("draft" or "restore")||next.EndUtc<=now))
                throw new RequestError("برای انتشار، پیش‌نویس با تاریخ معتبر لازم است");
            if(c.Action=="archive"&&next.Action=="archive")throw new RequestError("محتوا قبلاً بایگانی شده است");
        }
        next.ActorId=a.Id;next.AtUtc=now;next.Action=c.Action;next.Reason=reason;next.Revision=c.Revision+1;
        await store.AppendVersion(next,ct);
        return c.Id;
    }
}
