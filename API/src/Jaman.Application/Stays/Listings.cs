using System.Text.Json;
using System.Text.Json.Serialization;
using Jaman.Domain;

namespace Jaman.Application.Stays;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record ListingFields(string? Title,string? Kind,string? Subtype,int Stars,string? Description,string? City,
    Guid? CityId,Guid? DistrictId,string? Address,decimal? Latitude,decimal? Longitude,
    int Capacity,int BaseCapacity,int Bedrooms,int Beds,int Baths,Guid[]? AmenityIds,
    string? Arrival,string? Departure,bool Pets,bool Smoking,bool Parties,string? Rules,long RateIrr,int Picture,string[]? Captions=null,
    bool? Visitors=null,bool? ShoesOff=null,string? QuietStart=null,string? QuietEnd=null)
{
    public HouseRules ToHouseRules()=>new(Arrival??"",Departure??"",Pets,Smoking,Parties,Rules,Visitors,ShoesOff,QuietStart,QuietEnd);
    public ListingDetails Details(int count,bool panorama,bool full)=>new(Subtype,Stars,BaseCapacity,Bedrooms,Beds,Baths,
        Arrival,Departure,Pets,Smoking,Parties,Rules,count,panorama,full?Address:null,full?Latitude:null,full?Longitude:null,Captions,
        !full && Latitude is decimal lat && Longitude is decimal lng && lat is >= -85 and <= 85 && lng is >= -180 and <= 180
            ? new ApproximatePoint(decimal.Round(lat,2),decimal.Round(lng,2)) : null);
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record ListingChange(Guid Id,int Revision,Guid? StayId,Guid? Version,int Step,string Action,
    ListingFields? Fields,Guid? BankId,byte[][]? Images,bool Panorama,bool Confirm,string[]? Captions=null);
public interface IListingStore
{
    Task<object> Plans(string owner,Guid? id,Guid? stayId,CancellationToken ct);
    Task<ListingPlan?> GalleryPlan(string owner,Guid stayId,CancellationToken ct);
    Task<ListingPlan?> Plan(string owner,Guid id,CancellationToken ct);
    Task<bool> BankValid(string owner,Guid id,CancellationToken ct);
    Task WritePlan(ListingPlan plan,bool remove,CancellationToken ct,bool gallery=false);
    Task<HouseSelection> Selection(string owner,Guid stayId,CancellationToken ct);
    Task SaveSelection(ListingPlan? plan,AuditEntry audit,CancellationToken ct);
    Task<object> Photo(Actor a,Guid stayId,int index,CancellationToken ct);
}
public partial class ListingHandler(IListingStore store,IStayStore stays,StayCommands commands,TimeProvider clock)
{
    static void Owner(Actor a)
    {
        if(a.Role!="host")throw new RequestError("فقط برای مالکان",403);
    }
    public Task<object> Read(Actor a,Guid? id,Guid? stayId,CancellationToken ct)
    {
        Owner(a);
        return store.Plans(a.Id,id,stayId,ct);
    }
    static bool ValidTime(string? s)=>TimeOnly.TryParseExact(s,"HH:mm",System.Globalization.CultureInfo.InvariantCulture,
        System.Globalization.DateTimeStyles.None,out _);
    static void Check(bool valid,string message)
    {
        if(!valid)throw new RequestError(message);
    }
    static string[] Captions(string[]? values,int count)
    {
        if(values==null)return Enumerable.Repeat("",count).ToArray();
        Check(values.Length==count&&values.All(s=>s!=null&&s.Length<=120&&!s.Any(char.IsControl)),
            "برای هر عکس حداکثر ۱۲۰ نویسه وارد کنید");
        return values.Select(s=>s.Trim()).ToArray();
    }
    static void SetPhotos(ListingPlan plan,byte[][] images,bool panorama)
    {
        var count=images.Length-(panorama?1:0);
        Check(count is >=0 and <=4&&(!panorama||count>0),"حداکثر چهار تصویر و یک پانوراما مجاز است");
        for(int i=0;i<images.Length;i++)
        {
            var raw=images[i];
            Check(raw!=null&&raw.Length==(i==count?720*360*3:480*320*3)&&!raw.All(x=>x==raw[0]),"تصویر معتبر نیست");
            for(int j=0;j<i;j++)Check(!images[j].AsSpan().SequenceEqual(raw),"عکس تکراری است");
        }
        plan.PhotoCount=count;plan.Panorama=panorama;
        plan.Gallery=JsonSerializer.Serialize(images);
    }
    async Task<object> Gallery(Actor a,ListingChange c,CancellationToken ct)
    {
        if(c.StayId is not Guid sid||c.Images==null||c.Fields!=null||c.BankId!=null||!c.Confirm)
            throw new RequestError("انتخاب اقامتگاه، تصاویر و تأیید تغییرات لازم است");
        var stay=await stays.FindStay(sid,ct);
        if(stay?.Owner!=a.Id)throw new RequestError("اقامتگاه پیدا نشد",404);
        var plan=await store.GalleryPlan(a.Id,sid,ct);
        if(c.Version!=stay.Version||c.Revision!=(plan?.Revision??0)||c.Id!=(plan?.Id??Guid.Empty)||
            plan is {Submitted:false}&&plan.OriginalVersion!=stay.Version)
            throw new RequestError("گالری یا آگهی تغییر کرده است. صفحه را تازه کنید",409);
        var draft=plan is {Submitted:false};
        if(!draft&&!await stays.AcceptingBookings(a.Id,ct))throw new RequestError("حساب میزبانی فعال نیست",403);
        var fields=plan==null?new ListingFields(stay.Title,stay.Kind,"",0,stay.Description,stay.City,
            stay.CityId,stay.DistrictId,"",null,null,stay.Capacity,0,0,0,0,[],"","",false,false,false,"",stay.RateIrr,stay.Picture)
            :JsonSerializer.Deserialize<ListingFields>(plan.Content)!;
        plan??=new ListingPlan{Id=Guid.NewGuid(),OwnerId=a.Id,StayId=sid,Step=9,Submitted=true,Title=stay.Title};
        var old=plan.Gallery;
        SetPhotos(plan,c.Images,c.Panorama);
        Check(plan.PhotoCount>0,"حداقل یک تصویر برای گالری لازم است");
        var labels=Captions(c.Captions,plan.PhotoCount);
        Check(old!=plan.Gallery||!labels.SequenceEqual(fields.Captions??Enumerable.Repeat("",plan.PhotoCount)),
            "تغییری در گالری ایجاد نشده است");
        plan.Content=JsonSerializer.Serialize(fields with{Captions=labels});
        plan.Revision++;plan.UpdatedUtc=clock.GetUtcNow().UtcDateTime;
        if(!draft)
        {
            stay.Status="pending";stay.Reason="";stay.Version=Guid.NewGuid();
        }
        await store.WritePlan(plan,false,ct,true);
        return new{plan.Id,plan.Revision,plan.Submitted,plan.StayId,stay.Version};
    }
    public async Task<object> Change(Actor a,ListingChange c,CancellationToken ct)
    {
        Owner(a);
        if(c.Action=="gallery")return await Gallery(a,c,ct);
        Check(c.Id!=Guid.Empty&&c.Action is "save" or "submit" or "delete"&&c.Step is >=1 and <=9,"درخواست ثبت معتبر نیست");
        var plan=await store.Plan(a.Id,c.Id,ct);
        if(plan==null)
        {
            if(c.Revision!=0||c.Action=="delete")throw new RequestError("پیش‌نویس پیدا نشد",404);
            if(c.StayId is Guid sid)
            {
                var old=await stays.FindStay(sid,ct);
                if(old?.Owner!=a.Id)throw new RequestError("اقامتگاه پیدا نشد",404);
                if(old.Version!=c.Version)throw new RequestError("نسخه اقامتگاه تغییر کرده است",409);
            }
            plan=new(){Id=c.Id,OwnerId=a.Id,StayId=c.StayId,OriginalVersion=c.Version};
        }
        if(plan.Submitted||plan.Revision!=c.Revision||plan.StayId!=c.StayId||plan.OriginalVersion!=c.Version)
            throw new RequestError("نسخه پیش‌نویس تغییر کرده است. صفحه را تازه کنید",409);
        if(c.Action=="delete")
        {
            Check(c.Confirm,"حذف پیش‌نویس را تأیید کنید");
            await store.WritePlan(plan,true,ct);
            return new{deleted=true};
        }
        var f=c.Fields??throw new RequestError("مشخصات اقامتگاه را وارد کنید");
        Check((f.Title?.Length??0)<=90&&(f.Kind?.Length??0)<=40&&(f.Subtype?.Length??0)<=60&&(f.Description?.Length??0)<=1500&&
            (f.City?.Length??0)<=60&&(f.Address?.Length??0)<=400&&(f.Rules?.Length??0)<=1000&&(f.AmenityIds?.Length??0)<=200&&
            (f.Arrival?.Length??0)<=5&&(f.Departure?.Length??0)<=5,"طول اطلاعات واردشده مجاز نیست");
        Check(f.Stars is >=0 and <=5&&f.Latitude is not (<-90 or >90)&&f.Longitude is not (<-180 or >180),"درجه یا مختصات نامعتبر است");
        if(c.BankId is Guid bank&&!await store.BankValid(a.Id,bank,ct))throw new RequestError("حساب تسویه معتبر نیست");
        if(c.Images is {} images)SetPhotos(plan,images,c.Panorama);
        f=f with{Captions=Captions(f.Captions,plan.PhotoCount)};
        plan.Step=c.Step;plan.Title=f.Title?.Trim()??"";plan.Content=JsonSerializer.Serialize(f);
        plan.Revision++;plan.UpdatedUtc=clock.GetUtcNow().UtcDateTime;plan.BankId=c.BankId;
        if(c.Action=="submit")
        {
            Check(c.Step==9&&c.Confirm,"پیش‌نمایش را تأیید کنید");
            Check(!string.IsNullOrWhiteSpace(f.Address)&&(f.Latitude==null)==(f.Longitude==null),"نشانی و مختصات را بررسی کنید");
            Check(f.BaseCapacity>=1&&f.BaseCapacity<=f.Capacity&&f.Bedrooms is >=0 and <=100&&f.Beds is >=0 and <=100&&f.Baths is >=1 and <=100,"ظرفیت و اتاق‌ها را بررسی کنید");
            var rules=Validate(f.ToHouseRules());
            Check(plan.PhotoCount>0,"یک تصویر واقعی اقامتگاه لازم است");
            var input=new StayCommand(plan.Title,f.City??"",f.Kind??"",f.Description??"",f.Capacity,f.RateIrr,
                f.Picture,c.Version,f.CityId,f.DistrictId,f.AmenityIds??[]);
            plan.StayId=await commands.Save(a,c.StayId,input,ct);
            (await stays.FindStay(plan.StayId.Value,ct))!.HouseRules=rules;
            plan.Submitted=true;
        }
        await store.WritePlan(plan,false,ct);
        return new{plan.Id,plan.Revision,plan.Step,plan.StayId,plan.Submitted};
    }
}
