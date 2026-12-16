namespace Jaman.Application.Stays;

public record TravelDefaults(int Guests,string Style,string Pace,bool Personalize,int Revision);
public record GuestSettingsCommand(string Action,TravelDefaults? Travel=null,Guid? SessionId=null);

public interface IGuestSettingsStore
{
    Task<object> Settings(string guest,Guid current,DateTime now,CancellationToken ct);
    Task SaveDefaults(string guest,TravelDefaults travel,DateTime now,CancellationToken ct);
}

public class GuestSettingsHandler(IGuestSettingsStore store,ISecurityStore security,TimeProvider clock)
{
    static void Check(Actor a)
    {
        if(a.Role!="guest")throw new RequestError("فقط مسافر به تنظیمات حساب خود دسترسی دارد.",403);
    }
    public Task<object> Read(Actor a,Guid current,CancellationToken ct)
    {
        Check(a);
        return store.Settings(a.Id,current,clock.GetUtcNow().UtcDateTime,ct);
    }
    public async Task<object> Update(Actor a,Guid current,GuestSettingsCommand c,CancellationToken ct)
    {
        Check(a);
        var now=clock.GetUtcNow().UtcDateTime;
        if(c is {Action:"travel",Travel:{Guests:>=1 and <=100,Style:"nature" or "culture" or "family",
            Pace:"slow" or "full",Revision:>=0} travel,SessionId:null})
            await store.SaveDefaults(a.Id,travel,now,ct);
        else if(c is {Action:"revoke" or "others", SessionId:Guid id,Travel:null})
        {
            var target=await security.FindSession(id,ct);
            if(target==null||target.UserId!=a.Id||id==current)throw new RequestError("نشست دیگری با این مشخصات پیدا نشد.",404);
            await security.EndSessions(target,current,c.Action=="others"?"account":"session",a,
                "خروج از تنظیمات حساب مسافر",now,ct);
        }
        else throw new RequestError("تنظیمات ارسالی معتبر نیست.");
        return await Read(a,current,ct);
    }
}
