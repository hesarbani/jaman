using System.Text.Json.Serialization;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record PriceAlertCommand(string Action,Guid? Id=null,int? Revision=null,BookingCommand? Trip=null,long? TargetIrr=null);

public interface IPriceAlertStore
{
    Task<object> Alerts(string guest,Guid? history,DateOnly today,CancellationToken ct);
    Task<Guid[]> DueAlerts(DateTime cutoff,DateOnly today,CancellationToken ct);
    Task<Guid> ChangeAlert(string? guest,Guid? id,Func<PriceAlert?,Task<PriceAlert?>> change,CancellationToken ct);
}

public sealed class PriceAlertHandler(IPriceAlertStore store,IStayStore db,StayCommands prices,WorkspaceHandler clock,TimeProvider time)
{
    static string Guest(Actor actor)=>actor.Role=="guest"?actor.Id:throw new RequestError("فقط مسافر به هشدارهای خود دسترسی دارد",403);
    DateTime Now=>time.GetUtcNow().UtcDateTime;
    public Task<object> Read(Actor a,Guid? history,CancellationToken ct)=>store.Alerts(Guest(a),history,clock.Today,ct);
    public Task<Guid[]> Due(CancellationToken ct)=>store.DueAlerts(Now.AddMinutes(-5),clock.Today,ct);
    public Task CheckDue(Guid id,CancellationToken ct)=>store.ChangeAlert(null,id,async alert=>{
        if(alert==null||alert.Status=="expired"||alert.Arrival>=clock.Today&&
            (alert.Status!="active"||alert.CheckedUtc>Now.AddMinutes(-5)))return alert;
        return await Check(alert,ct);
    },ct);
    static void Validate(long? target,long initial){
        if(target!=null&&(target<=0||target>=initial||target%10!=0))
            throw new RequestError("مبلغ هدف باید مثبت و کمتر از قیمت اولیه سفر باشد.");
    }
    void Record(PriceAlert alert,string kind){
        db.Insert(new PriceAlertEvent{AlertId=alert.Id,Kind=kind,AmountIrr=alert.CurrentIrr,AtUtc=Now,Revision=alert.Revision});
    }
    public Task<Guid> Save(Actor a,PriceAlertCommand cmd,CancellationToken ct)
    {
        var guest=Guest(a);
        if(cmd.Action=="create"){
            if(cmd.Trip is not {} trip||cmd.Id!=null||cmd.Revision!=null)
                throw new RequestError("مشخصات سفر لازم است");
            return store.ChangeAlert(guest,null,async _=>{
                var stay=await db.GuestListing(trip.StayId,ct)??throw new RequestError("اقامتگاه در دسترس نیست",404);
                var bill=await prices.Quote(a,trip,ct);
                if(trip.ExpectedIrr!=bill.TotalIrr)throw new RequestError("قیمت تغییر کرده است. دوباره بررسی کنید.",409);
                Validate(cmd.TargetIrr,bill.TotalIrr);
                var alert=new PriceAlert{GuestId=guest,StayId=stay.Id,Title=stay.Title,Arrival=trip.Arrival,Departure=trip.Departure,
                    Guests=trip.Guests,DiscountCode=CampaignHandler.Normalize(trip.DiscountCode),TargetIrr=cmd.TargetIrr,
                    InitialIrr=bill.TotalIrr,CurrentIrr=bill.TotalIrr,LowestNotifiedIrr=bill.TotalIrr,CreatedUtc=Now,CheckedUtc=Now};
                Record(alert,"created");
                return alert;
            },ct);
        }
        if(cmd.Id==null||cmd.Revision==null||cmd.Trip!=null)throw new RequestError("شناسه و نسخه هشدار لازم است");
        return store.ChangeAlert(guest,cmd.Id,async row=>{
            var alert=row??throw new RequestError("هشدار پیدا نشد",404);
            if(cmd.Revision!=alert.Revision)throw new RequestError("وضعیت هشدار تغییر کرده است. فهرست را تازه کنید.",409);
            if(cmd.Action=="delete")return null;
            if(alert.Arrival<clock.Today||alert.Status=="expired")throw new RequestError("تاریخ سفر گذشته است",409);
            if(cmd.Action=="check"&&alert.Status=="active")return await Check(alert,ct);
            switch(cmd.Action){
                case "pause" when alert.Status=="active":alert.Status="paused";break;
                case "resume" when alert.Status=="paused":alert.Status="active";break;
                case "target":
                    Validate(cmd.TargetIrr,alert.InitialIrr);
                    alert.TargetIrr=cmd.TargetIrr;
                    break;
                default:throw new RequestError("عملیات هشدار مجاز نیست",409);
            }
            alert.Revision++;
            Record(alert,cmd.Action);
            if(alert.Status=="active")await Check(alert,ct);
            return alert;
        },ct);
    }
    async Task<PriceAlert> Check(PriceAlert alert,CancellationToken ct){
        alert.CheckedUtc=Now;
        if(alert.Arrival<clock.Today){
            alert.Status="expired";
            alert.Revision++;
            Record(alert,"expired");
            return alert;
        }
        long? total=null;
        var stay=await db.GuestListing(alert.StayId,ct);
        if(stay!=null){
            try{
                var quote=await prices.Quote(new Actor(alert.GuestId,"","guest"),
                    new(alert.StayId,alert.Arrival,alert.Departure,alert.Guests,stay.Version,DiscountCode:alert.DiscountCode),ct);
                total=quote.TotalIrr;
                alert.Title=stay.Title;
            }catch(RequestError e) when(e.Code is 400 or 404 or 409){
                // An unavailable date or invalid coupon is not a zero-price quote.
            }
        }
        var previous=alert.CurrentIrr;
        alert.CurrentIrr=total;
        var send=total is long amount&&amount<alert.LowestNotifiedIrr&&amount<=(alert.TargetIrr??alert.InitialIrr);
        if(!send&&previous==total)return alert;
        alert.Revision++;
        Record(alert,send?"notified":total==null?"unavailable":"price");
        if(send){
            var value=total!.Value;
            alert.LowestNotifiedIrr=value;
            var fa=System.Globalization.CultureInfo.GetCultureInfo("fa-IR");
            db.Insert(new Notifications{UserId=alert.GuestId,Kind="price.drop",Title="کاهش قیمت سفر",
                Body=$"{alert.Title} · {alert.Arrival.ToDateTime(TimeOnly.MinValue).ToString("yyyy/MM/dd",fa)} تا {alert.Departure.ToDateTime(TimeOnly.MinValue).ToString("yyyy/MM/dd",fa)} · {alert.Guests} نفر · قیمت کل به {(value/10).ToString("N0",fa)} تومان رسید.",
                CreatedUtc=Now});
        }
        return alert;
    }
}
