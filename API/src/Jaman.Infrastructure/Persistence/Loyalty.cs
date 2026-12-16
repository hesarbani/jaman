using System.Data;
using System.Security.Cryptography;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : ILoyaltyStore
{
    public async Task<ClubBalance> BalanceFor(string guest,DateTime now,CancellationToken ct)
    {
        // Recompute entitlement from the financial records so a refund or review cannot leave spendable points.
        var settled=MoneyRows(false).Where(x=>x.Guest==guest&&x.Status=="paid"&&!x.Mismatch&&
            x.Review!="open"&&x.Review!="escalated"&&x.AmountIrr>0&&
            Set<PaymentTransactions>().Count(t=>t.PaymentId==x.PaymentId&&t.Kind=="capture"&&t.Status=="success")==1&&
            !Set<Payments>().Any(p=>p.BookingId==x.BookingId&&p.Id!=x.PaymentId&&
                (p.Status=="pending"||p.Status=="refunded")));
        var paid=await settled.Select(x=>x.BookingId).ToArrayAsync(ct);
        var completed=await (from b in Bookings join v in Set<BookingVisit>() on b.Id equals v.BookingId
            join s in Stays on b.StayId equals s.Id
            where b.Guest==guest&&s.Owner!=guest&&b.Status=="confirmed"&&v.ExitedUtc!=null&&v.ExitedUtc<=now
            orderby v.ExitedUtc descending,b.Id
            select new {b.Id,b.Title,b.Departure,b.TotalIrr}).ToArrayAsync(ct);
        var ids=paid.ToHashSet();
        var trips=completed.Select(x=>new LoyaltyTrip(x.Id,x.Title,x.Departure,x.TotalIrr,ids.Contains(x.Id))).ToArray();
        var activeUses=from r in Set<Redemptions>() join b in Bookings on r.BookingId equals b.Id
                       where b.Status!="cancelled" select new {r.DiscountId,r.BookingId};
        var rows=await (from v in Set<LoyaltyVoucher>() join d in Set<Discounts>() on v.DiscountId equals d.Id
            join c in Set<Campaigns>() on d.CampaignId equals c.Id
            where v.GuestId==guest orderby v.IssuedUtc descending,v.Id
            select new {v.Id,v.Points,v.IssuedUtc,v.ReleasedUtc,d.Code,d.FixedIrr,d.MinIrr,c.EndsUtc,
                Used=activeUses.Where(u=>u.DiscountId==v.DiscountId).Select(u=>(Guid?)u.BookingId).FirstOrDefault()}).ToArrayAsync(ct);
        var vouchers=rows.Select(x=>{
            var state=x.Used!=null?"used":x.ReleasedUtc!=null?"released":x.EndsUtc<=now?"expired":"ready";
            return new ClubVoucher(x.Id,x.Points,x.FixedIrr!.Value,x.MinIrr,state=="ready"?x.Code:null,state,
                x.IssuedUtc,x.EndsUtc,x.ReleasedUtc,x.Used);
        }).ToArray();
        return new(trips,vouchers);
    }

    async Task<CouponMatch> ClubCoupon(string code,string guest,int nights,long gross,DateTime now,CancellationToken ct){
        var match=await (from v in Set<LoyaltyVoucher>() join d in Set<Discounts>() on v.DiscountId equals d.Id
            join c in Set<Campaigns>() on d.CampaignId equals c.Id
            where v.GuestId==guest&&v.ReleasedUtc==null&&d.Enabled&&d.Code==code&&c.StartsUtc<=now&&now<c.EndsUtc
            select new {v.Id,d}).AsNoTracking().SingleOrDefaultAsync(ct)
            ??throw new RequestError("کد باشگاه برای این حساب معتبر نیست.",409);
        var balance=await BalanceFor(guest,now,ct);
        if(balance.Balance<0||!balance.Vouchers.Any(v=>v.Id==match.Id&&v.Status=="ready"))
            throw new RequestError("کد قبلاً استفاده شده یا امتیاز کافی نیست.",409);
        var coupon=match.d;
        return new(coupon.Id,CampaignHandler.Calculate(coupon,gross,nights),new(coupon.Code,null,coupon.FixedIrr,null,coupon.MinNights,coupon.MinIrr));
    }

    public async Task<Guid> Exchange(string guest,LoyaltyCommand command,LoyaltyOffer? offer,DateTime now,CancellationToken ct){
        try{
            await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            var own=Set<LoyaltyVoucher>().Where(v=>v.GuestId==guest);
            var balance=await BalanceFor(guest,now,ct);
            Guid id;
            if(offer!=null){
                var previous=await own.SingleOrDefaultAsync(v=>v.RequestId==command.Id,ct);
                if(previous!=null){
                    if(previous.Points!=offer.Points)throw new RequestError("درخواست تکراری با پاداش متفاوت",409);
                    return previous.Id;
                }
                if(balance.Held>0||balance.Balance<offer.Points)
                    throw new RequestError("کد فعال دارید یا امتیاز کافی نیست. باشگاه را تازه کنید.",409);
                // Private codes never enter the public campaign catalogue or its stay allowlist.
                var campaign=new Campaigns{Name="پاداش باشگاه جامان",StartsUtc=now,EndsUtc=now.AddDays(LoyaltyHandler.Days),Enabled=false};
                var discount=new Discounts{CampaignId=campaign.Id,Code="JC."+Convert.ToHexString(RandomNumberGenerator.GetBytes(10)),
                    FixedIrr=offer.ValueIrr,MinIrr=offer.MinimumIrr,MaxUses=1,PerGuest=1};
                var voucher=new LoyaltyVoucher{Id=campaign.Id,GuestId=guest,DiscountId=discount.Id,Points=offer.Points,IssuedUtc=now,RequestId=command.Id};
                Add(campaign);Add(discount);Add(voucher);
                id=voucher.Id;
            }else{
                var voucher=await own.SingleOrDefaultAsync(v=>v.Id==command.Id,ct)??throw new RequestError("پاداش پیدا نشد",404);
                if(voucher.ReleasedUtc!=null)return voucher.Id;
                if(!balance.Vouchers.Any(x=>x.Id==voucher.Id&&x.Status=="ready"))
                    throw new RequestError("کد استفاده‌شده یا منقضی قابل بازگردانی نیست.",409);
                voucher.ReleasedUtc=now;
                id=voucher.Id;
            }
            Add(new Notifications{UserId=guest,Kind="club.reward",Title="باشگاه مسافران جامان",
                Body=offer==null?"امتیازهای کد استفاده‌نشده آزاد شد.":"کد تخفیف شخصی شما در باشگاه آماده است.",CreatedUtc=now});
            Add(new AuditEntry(Guid.NewGuid(),guest,"loyalty."+command.Action,id,now,""){ActorRole="guest"});
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return id;
        }catch(Exception e)when(WalletRace(e)){throw new RequestError("موجودی تغییر کرده است. باشگاه را تازه کنید.",409);}
    }
}
