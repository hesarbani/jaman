using System.Text.Json.Serialization;
using Jaman.Domain;

namespace Jaman.Application.Stays;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record TripPreferences(string? City,DateOnly Arrival,DateOnly Departure,int Guests,long? BudgetIrr,
    string Style,string Pace,Guid[] Amenities,string? Kind=null,int Variation=0);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record TripCommand(string Action,TripPreferences? Input=null,Guid? Id=null,Guid? StayId=null,long? ExpectedIrr=null,Guid? Version=null);
public record TripCandidate(Stay Stay,long Price,bool Favorite);
public record TripDay(DateOnly Day,string[] Activities);
public record TripOption(Guid StayId,Guid Version,string Title,string City,string Kind,int Capacity,long PriceIrr,
    double? Rating,bool Favorite,string[] Reasons,TripDay[] Days);
public record TripSnapshot(TripPreferences Input,TripOption Option);
public interface ITripStore
{
    Task<TripCandidate[]> Candidates(string user,TripPreferences input,Guid? stayId,CancellationToken ct);
    Task<object> SavedTrips(string guest,CancellationToken ct);
    Task StoreTrip(TripItinerary trip,CancellationToken ct);
    Task DeleteTrip(string guest,Guid id,CancellationToken ct);
}

public sealed class TripPlanner(ITripStore store,StayCommands prices,WorkspaceHandler clock,TimeProvider time)
{
    static string Guest(Actor a)=>a.Role=="guest"?a.Id:throw new RequestError("فقط مسافر به برنامه سفر دسترسی دارد",403);
    public Task<object> Read(Actor a,CancellationToken ct)=>store.SavedTrips(Guest(a),ct);
    public async Task<object> Run(Actor a,TripCommand cmd,CancellationToken ct){
        var guest=Guest(a);
        if(cmd.Action=="delete"&&cmd.Id is Guid id&&id!=Guid.Empty){
            await store.DeleteTrip(guest,id,ct);
            return new{id};
        }
        var save=cmd.Action=="save";
        if(cmd.Action is not ("plan" or "save")||cmd.Input is not {} p||
            save&&(cmd.Id==null||cmd.Id==Guid.Empty||cmd.StayId==null||cmd.Version==null||cmd.ExpectedIrr==null))
            throw new RequestError("اطلاعات برنامه سفر کامل نیست");
        int nights=p.Departure.DayNumber-p.Arrival.DayNumber;
        if(nights is <1 or >14||p.Arrival<clock.Today||p.Departure>clock.Today.AddYears(2)||p.Guests is <1 or >100)
            throw new RequestError("تاریخ سفر باید از امروز، برای ۱ تا ۱۴ شب و با تعداد مسافر معتبر باشد.");
        if(p.Style is not ("nature" or "culture" or "family")||p.Pace is not ("slow" or "full")||
            p.Variation is <0 or >20||p.City?.Length>120||p.Kind?.Length>80||
            p.Amenities is not {Length:<=12}||p.Amenities.Distinct().Count()!=p.Amenities.Length||
            p.BudgetIrr is <=0 or >9000000000000||p.BudgetIrr is long amount&&amount%10!=0)
            throw new RequestError("بودجه، سبک سفر یا امکانات انتخابی معتبر نیست.");
        var choices=await store.Candidates(guest,p,save?cmd.StayId:null,ct);
        var lower=choices.Select(x=>(long?)x.Price).Min();
        var ranked=choices.Where(x=>p.BudgetIrr==null||x.Price<=p.BudgetIrr)
            .Select(x=>new{Item=x,Score=(x.Favorite?15:0)+
                (x.Stay.Rating??0)*4+30.0*lower.GetValueOrDefault()/x.Price+
                (p.Style=="nature"&&x.Stay.Kind is "کلبه" or "بوم‌گردی" or "خانه روستایی"?12:0)+
                (p.Style=="family"&&x.Stay.Capacity>p.Guests?10:0)})
            .OrderByDescending(x=>x.Score).ThenBy(x=>x.Item.Price).ThenBy(x=>x.Item.Stay.Id);
        var options=new List<TripOption>();
        foreach(var x in ranked.Take(6)){
            var s=x.Item.Stay;
            BookingQuote bill;
            try{bill=await prices.Quote(a,new(s.Id,p.Arrival,p.Departure,p.Guests,s.Version),ct);}
            catch(RequestError e)when(e.Code is 400 or 404 or 409){continue;}
            if(bill.TotalIrr!=x.Item.Price)continue;
            var why=new List<string>();
            if(!save&&bill.TotalIrr==lower)why.Add("کمترین هزینه بین گزینه‌های مطابق");
            if(x.Item.Favorite)why.Add("در علاقه‌مندی‌های شما");
            if(p.Amenities.Length>0)why.Add("دارای همه امکانات انتخابی");
            if(p.Style=="family"&&s.Capacity>p.Guests)why.Add("ظرفیت بیشتر برای خانواده");
            if(p.Style=="nature"&&s.Kind is "کلبه" or "بوم‌گردی" or "خانه روستایی")why.Add("متناسب با طبیعت‌گردی");
            if(s.Rating>=4)why.Add("امتیاز بالای مسافران");
            if(why.Count==0)why.Add("ظرفیت کافی در تاریخ سفر");
            options.Add(new(s.Id,s.Version,s.Title,s.City,s.Kind,s.Capacity,bill.TotalIrr,s.Rating,x.Item.Favorite,
                why.ToArray(),Schedule(p,s,nights)));
            if(options.Count==3)break;
        }
        if(!save)return new{options,minimumIrr=lower};
        if(options.FirstOrDefault() is not {} best||best.PriceIrr!=cmd.ExpectedIrr||best.Version!=cmd.Version)
            throw new RequestError("قیمت، ظرفیت یا مشخصات اقامتگاه تغییر کرده است. دوباره برنامه بسازید.",409);
        var trip=new TripItinerary{Id=cmd.Id!.Value,StayId=best.StayId,GuestId=guest,Arrival=p.Arrival,
            Departure=p.Departure,Guests=p.Guests,PriceIrr=best.PriceIrr,CreatedUtc=time.GetUtcNow().UtcDateTime,
            Snapshot=System.Text.Json.JsonSerializer.Serialize(new TripSnapshot(p,best))};
        await store.StoreTrip(trip,ct);
        return new{trip.Id};
    }

    static TripDay[] Schedule(TripPreferences p,Stay s,int nights)
    {
        // Use the same closed set of preference profiles as the local trip model.
        var model=AiExamples.Build(new("trip","run",0,null,true,Category:p.Style,Value:3));
        string[][] ideas=[
            ["گردش در یک فضای سبز نزدیک","تماشای چشم‌انداز و عکاسی از طبیعت","پیک‌نیک کوتاه در فضای مجاز"],
            ["بازدید از موزه یا نمایشگاه محلی","آشنایی با هنرهای بومی در یک کارگاه","دیدن آثار هنرمندان محلی"],
            ["گشت در بازار محلی","خرید محصولات فصلی از بازار","انتخاب سوغاتی از فروشگاه‌های محلی"],
            ["گردش خانوادگی در پارک","وقت آزاد برای بازی در فضای باز","پیک‌نیک خانوادگی نزدیک محل اقامت"],
            ["امتحان کردن یک غذای محلی","چشیدن خوراکی‌های بومی","صرف غذا در یک رستوران محلی"],
            ["پیاده‌روی در محله‌های قدیمی","آشنایی با معماری بومی","بازدید از یک بنای فرهنگی"],
            ["قدم‌زدن در اطراف محل اقامت","پیاده‌روی و عکاسی از شهر","کشف محله‌ای تازه با پای پیاده"],
            ["بازی گروهی و سرگرمی خانوادگی","عکاسی یادگاری با همراهان","انتخاب یک تفریح خانوادگی"],
            ["استراحت و مرور برنامه فردا","وقت آزاد برای مطالعه یا استراحت","مرور عکس‌های سفر و استراحت"]
        ];
        var order=model.Defaults.Where(i=>i!=8&&(i!=7||p.Style=="family")).ToArray();
        int index=p.Variation%3;
        string Pick(){
            var k=index++;
            return ideas[order[k%order.Length]][(k/order.Length+p.Variation)%3];
        }
        var checkin=s.HouseRules?.Arrival??s.Details?.Arrival;
        var checkout=s.HouseRules?.Departure??s.Details?.Departure;
        var days=new List<TripDay>();
        for(int i=0;i<=nights;i++){
            string[] activities=i==0?
                ["حرکت به مقصد "+s.City+" و هماهنگی با میزبان","تحویل اقامتگاه"+(string.IsNullOrWhiteSpace(checkin)?" طبق هماهنگی":" از ساعت "+checkin),Pick()]:
                i==nights?["جمع‌کردن وسایل و بررسی اقامتگاه","تحویل کلید"+(string.IsNullOrWhiteSpace(checkout)?" طبق هماهنگی":" تا ساعت "+checkout),"بازگشت از "+s.City]:
                [Pick(),p.Pace=="slow"?"استراحت و وقت آزاد":Pick(),i==nights-1?"آماده‌سازی برای بازگشت":Pick()];
            days.Add(new(p.Arrival.AddDays(i),activities));
        }
        return days.ToArray();
    }
}
