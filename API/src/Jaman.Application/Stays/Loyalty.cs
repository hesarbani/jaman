using System.Text.Json.Serialization;

namespace Jaman.Application.Stays;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record LoyaltyCommand(string Action,Guid Id,int? Points=null);
public record LoyaltyOffer(int Points,long ValueIrr,long MinimumIrr);
public record LoyaltyTrip(Guid BookingId,string Title,DateOnly Departure,long TotalIrr,bool Eligible)
{
    public long Points=>Eligible?TotalIrr/LoyaltyHandler.UnitIrr:0;
}
public record ClubVoucher(Guid Id,int Points,long ValueIrr,long MinimumIrr,string? Code,string Status,DateTime IssuedUtc,
    DateTime ExpiresUtc,DateTime? ReleasedUtc,Guid? BookingId);
public record ClubBalance(LoyaltyTrip[] Trips,ClubVoucher[] Vouchers)
{
    public long Earned=>Trips.Sum(t=>t.Points);
    public long Held=>Vouchers.Where(v=>v.Status=="ready").Sum(v=>(long)v.Points);
    public long Spent=>Vouchers.Where(v=>v.Status=="used").Sum(v=>(long)v.Points);
    public long Balance=>Earned-Held-Spent;
}
public interface ILoyaltyStore
{
    Task<ClubBalance> BalanceFor(string guest,DateTime now,CancellationToken ct);
    Task<Guid> Exchange(string guest,LoyaltyCommand command,LoyaltyOffer? offer,DateTime now,CancellationToken ct);
}
public sealed class LoyaltyHandler(ILoyaltyStore db,CampaignPolicy policy,TimeProvider time)
{
    public const long UnitIrr=1000000;
    public const int Days=90;
    static readonly LoyaltyOffer[] Offers=[new(100,1000000,10000000),new(250,3000000,30000000)];
    static string Guest(Actor actor)=>actor.Role=="guest"?actor.Id:throw new RequestError("دسترسی ندارید",403);
    public async Task<object> Read(Actor a,CancellationToken ct){
        var guest=Guest(a);
        if(!policy.Loyalty)return new{enabled=false};
        var balance=await db.BalanceFor(guest,time.GetUtcNow().UtcDateTime,ct);
        return new{enabled=true,unitIrr=UnitIrr,days=Days,offers=Offers,balance};
    }
    public Task<Guid> Save(Actor a,LoyaltyCommand command,CancellationToken ct){
        var guest=Guest(a);
        if(!policy.Loyalty)throw new RequestError("باشگاه فعال نیست",409);
        var offer=Offers.FirstOrDefault(x=>x.Points==command.Points);
        if(command.Id==Guid.Empty||command.Action is not ("issue" or "release")||
          (command.Action=="issue"?offer==null:command.Points!=null))
            throw new RequestError("درخواست پاداش معتبر نیست");
        return db.Exchange(guest,command,offer,time.GetUtcNow().UtcDateTime,ct);
    }
}
