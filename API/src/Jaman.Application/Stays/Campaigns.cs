using System.Text.RegularExpressions;
using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public record CampaignPolicy(bool Enabled,bool Loyalty=false);
public record CouponInput(string Code,int? PercentBps,long? FixedIrr,long? CapIrr,long MinIrr,int MinNights,int MaxUses,int? PerGuest,bool Enabled);
public record CampaignInput(Guid Id,string Action,int Revision,string Name,DateTimeOffset StartsUtc,DateTimeOffset EndsUtc,
    long BudgetIrr,bool Enabled,bool Suspended,Guid[] StayIds,CouponInput[] Codes,string Reason);
public record CampaignCode(CouponInput Terms,int Uses,long SpentIrr);
public record CampaignRow(Guid Id,string Name,string? OwnerId,DateTime StartsUtc,DateTime EndsUtc,long? BudgetIrr,bool Enabled,
    bool Suspended,int Revision,Guid[] StayIds,CampaignCode[] Codes,long SpentIrr,string State);
public record CampaignListing(Guid Id,string Title,string Owner,string City);
public record CampaignLog(string Actor,string Action,DateTime AtUtc,string? Reason,int? Revision);
public record CampaignUse(string Code,string Title,long AmountIrr,string Status,DateTime CreatedUtc);
public record CampaignPage(CampaignRow[] Rows,CampaignListing[] Listings,CampaignLog[] History,CampaignUse[] Uses,bool Enabled);
public record DiscountDetails(string Code,int? PercentBps,long? FixedIrr,long? CapIrr,int MinNights,long MinIrr);
public record CouponMatch(Guid DiscountId,long AmountIrr,DiscountDetails Details);
public record BookingQuote(long GrossIrr,long DiscountIrr,long TotalIrr,Guid? PolicyId,BookingCharges[] Charges,
    string? DiscountCode=null,DiscountDetails? Discount=null)
{
    // Guest totals currently include only accommodation less the applied code.
    // The commission allocation belongs to the host settlement.
    public long GuestFeeIrr => 0;
    public long TaxIrr => 0;
}
public interface ICampaignStore
{
    Task<CampaignPage> CampaignList(Actor a,Guid? id,bool enabled,DateTime now,CancellationToken ct);
    Task SaveCampaign(Actor a,CampaignInput input,DateTime now,CancellationToken ct);
    Task<CouponMatch> MatchCoupon(string code,string guest,Guid stayId,int nights,long gross,DateTime now,CancellationToken ct);
    Task<BookingQuote?> RecordedCosts(Guid id,string guest,CancellationToken ct);
    Task<string?> PreviousCoupon(Guid bookingId,CancellationToken ct);
}
public class CampaignHandler(ICampaignStore db,CampaignPolicy policy,TimeProvider time)
{
    public static string? Normalize(string? code)=>string.IsNullOrWhiteSpace(code)?null:code.Trim().ToUpperInvariant();
    static void Check(Actor a,bool admin,bool write)
    {
        if(admin?(!a.Can("campaigns.read")||write&&!a.Can("campaigns.manage")):a.Role!="host")
            throw new RequestError("دسترسی ندارید",403);
    }
    public Task<CampaignPage> Read(Actor a,bool admin,Guid? id,CancellationToken ct)
    {
        Check(a,admin,false);
        return db.CampaignList(a,id,policy.Enabled,time.GetUtcNow().UtcDateTime,ct);
    }
    static bool Money(long value)=>value>=0&&value<=900000000000000&&value%10==0;
    public Task Save(Actor a,bool admin,CampaignInput c,CancellationToken ct)
    {
        Check(a,admin,true);
        var name=(c.Name??"").Trim();
        var reason=(c.Reason??"").Trim();
        if(c.Id==Guid.Empty||c.Action is not ("create" or "edit")||c.Revision<0||c.Action=="create"&&c.Revision!=0||
           name.Length is <2 or >160||reason.Length is <5 or >500)throw new RequestError("نام، نسخه یا دلیل تغییر معتبر نیست");
        if(c.StartsUtc>=c.EndsUtc||!Money(c.BudgetIrr)||c.BudgetIrr==0)
            throw new RequestError("بازه زمانی یا بودجه معتبر نیست");
        if(c.StayIds is not {Length:>0 and <=500}||c.StayIds.Distinct().Count()!=c.StayIds.Length)
            throw new RequestError("یک تا ۵۰۰ اقامتگاه غیرتکراری انتخاب کنید");
        if(c.Codes is not {Length:>0 and <=100}||c.Codes.Any(x=>x==null))
            throw new RequestError("یک تا ۱۰۰ کد ثبت کنید");
        var codes=c.Codes.Select(x=>x with{Code=Normalize(x.Code)??""}).ToArray();
        if(codes.Select(x=>x.Code).Distinct().Count()!=codes.Length)throw new RequestError("کد تکراری است",409);
        foreach(var x in codes)
        {
            if(!Regex.IsMatch(x.Code,"^[A-Z0-9][A-Z0-9_-]{2,59}$"))
                throw new RequestError("کد باید ۳ تا ۶۰ حرف انگلیسی، عدد، خط تیره یا زیرخط باشد و با حرف یا عدد شروع شود");
            if(x.FixedIrr.HasValue==x.PercentBps.HasValue||x.PercentBps is <1 or >10000||
               x.FixedIrr is long fixedIrr&&(!Money(fixedIrr)||fixedIrr<=0||x.CapIrr!=null)||
               x.CapIrr is long cap&&(!Money(cap)||cap<=0)||!Money(x.MinIrr)||x.MinNights is <1 or >90||
               x.MaxUses is <1 or >10000000||x.PerGuest is <1||x.PerGuest>x.MaxUses)
                throw new RequestError("مبلغ، درصد، حداقل خرید یا سقف مصرف کد معتبر نیست");
        }
        return db.SaveCampaign(a,c with{Name=name,Reason=reason,Codes=codes},time.GetUtcNow().UtcDateTime,ct);
    }
    public async Task<BookingQuote> Costs(Actor a,Guid id,CancellationToken ct)
    {
        if(a.Role!="guest")throw new RequestError("دسترسی ندارید",403);
        return await db.RecordedCosts(id,a.Id,ct)??throw new RequestError("رزرو پیدا نشد",404);
    }
    public async Task CheckReplay(Guid id,string? code,CancellationToken ct)
    {
        if(Normalize(await db.PreviousCoupon(id,ct))!=Normalize(code))throw new RequestError("کد این درخواست تغییر کرده است",409);
    }
    public Task<CouponMatch> Apply(string code,string guest,Guid stayId,int nights,long gross,DateTime now,CancellationToken ct)
    {
        if(!(code.StartsWith("JC.",StringComparison.Ordinal)?policy.Loyalty:policy.Enabled)||code.Length>60)throw new RequestError("کد تخفیف قابل استفاده نیست",409);
        return db.MatchCoupon(code,guest,stayId,nights,gross,now,ct);
    }
    public static long Calculate(Discounts d,long gross,int nights)
    {
        if(nights<d.MinNights||gross<d.MinIrr)throw new RequestError("حداقل تعداد شب یا مبلغ رزرو رعایت نشده است",409);
        var value=d.FixedIrr??(long)decimal.Floor((decimal)gross*d.PercentBps!.Value/100000)*10;
        value=Math.Min(value,d.CapIrr??long.MaxValue);
        if(value<=0||value>=gross)throw new RequestError("مبلغ نهایی رزرو باید مثبت باشد",409);
        return value;
    }
}
