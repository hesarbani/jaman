using System.Text.Json;
using System.Text.Json.Serialization;
using Jaman.Domain;

namespace Jaman.Application.Stays;

public record HouseSelection(Guid StayId,Guid Version,Guid? PlanId,int Revision,bool Draft,bool Eligible,
    Guid[] AmenityIds,HouseRules? Rules);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record HouseChange(Guid StayId,Guid Version,Guid? PlanId,int Revision,Guid[]? AmenityIds,HouseRules? Rules,bool Confirm);

public partial class ListingHandler
{
    static HouseRules Validate(HouseRules rules)
    {
        Check(ValidTime(rules.Arrival)&&ValidTime(rules.Departure),"ساعت ورود و خروج معتبر نیست");
        Check(rules.QuietStart==null&&rules.QuietEnd==null||
            ValidTime(rules.QuietStart)&&ValidTime(rules.QuietEnd)&&rules.QuietStart!=rules.QuietEnd,
            "شروع و پایان ساعت سکوت باید مشخص و متفاوت باشند");
        var text=rules.Rules?.Replace("\r\n","\n").Trim()??"";
        Check(text.Length<=1000&&!text.Any(c=>char.IsControl(c)&&c!='\n'||c is >= '\u202a' and <= '\u202e' or >= '\u2066' and <= '\u2069'),"متن قوانین معتبر نیست");
        return rules with{Rules=text};
    }
    public Task<HouseSelection> Selection(Actor a,Guid stayId,CancellationToken ct)
    {
        Owner(a);
        return store.Selection(a.Id,stayId,ct);
    }
    public async Task<object> SelectRules(Actor a,HouseChange c,CancellationToken ct)
    {
        Owner(a);
        if(!c.Confirm||c.Rules==null||c.AmenityIds==null)throw new RequestError("انتخاب امکانات و تأیید قوانین لازم است");
        var rules=Validate(c.Rules);
        Check(c.AmenityIds.Length<=200&&c.AmenityIds.Distinct().Count()==c.AmenityIds.Length,"فهرست امکانات معتبر نیست");
        var state=await store.Selection(a.Id,c.StayId,ct);
        if(c.Version!=state.Version||state.PlanId!=c.PlanId||state.Revision!=c.Revision)
            throw new RequestError("اطلاعات تغییر کرده است. آخرین نسخه را دریافت کنید",409);
        if(!state.Eligible&&!state.Draft)throw new RequestError("حساب میزبانی فعال نیست",403);
        if(state.Rules==rules&&state.AmenityIds.ToHashSet().SetEquals(c.AmenityIds))
            throw new RequestError("تغییری در امکانات یا قوانین ثبت نشده است");
        var stay=(await stays.FindStay(c.StayId,ct))!;
        var plan=await store.GalleryPlan(a.Id,c.StayId,ct);
        if(plan!=null)
        {
            var fields=JsonSerializer.Deserialize<ListingFields>(plan.Content)!;
            plan.Content=JsonSerializer.Serialize(fields with{AmenityIds=c.AmenityIds,Arrival=rules.Arrival,Departure=rules.Departure,
                Pets=rules.Pets,Smoking=rules.Smoking,Parties=rules.Parties,Rules=rules.Rules,Visitors=rules.Visitors,
                ShoesOff=rules.ShoesOff,QuietStart=rules.QuietStart,QuietEnd=rules.QuietEnd});
            plan.Revision++;plan.UpdatedUtc=clock.GetUtcNow().UtcDateTime;
        }
        if(!state.Draft)
        {
            await stays.SetAmenities(c.StayId,c.AmenityIds,ct);
            stay.HouseRules=rules;stay.Status="pending";stay.Reason="";stay.Version=Guid.NewGuid();
        }
        var audit=new AuditEntry(Guid.NewGuid(),a.Id,state.Draft?"house.draft":"house.submit",stay.Id,
            clock.GetUtcNow().UtcDateTime,"امکانات و قوانین اقامتگاه"){Revision=plan?.Revision,Target=stay.Id.ToString()};
        await store.SaveSelection(plan,audit,ct);
        return new{stay.Version,state.Draft,revision=plan?.Revision??0};
    }
}
