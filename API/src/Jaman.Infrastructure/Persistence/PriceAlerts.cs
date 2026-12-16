using System.Data;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IPriceAlertStore
{
    public async Task<object> Alerts(string guest,Guid? history,DateOnly today,CancellationToken ct){
        var rows=Set<PriceAlert>().AsNoTracking().Where(a=>a.GuestId==guest);
        if(history.HasValue){
            if(!await rows.AnyAsync(a=>a.Id==history,ct))throw new RequestError("هشدار پیدا نشد",404);
            return await Set<PriceAlertEvent>().Where(e=>e.AlertId==history)
                .OrderByDescending(e=>e.Revision).Take(50).Select(e=>new{e.Kind,e.AmountIrr,e.AtUtc,e.Revision}).ToArrayAsync(ct);
        }
        return await rows.OrderByDescending(a=>a.Arrival>=today).ThenByDescending(a=>a.CreatedUtc)
            .Select(a=>new{a.Id,a.StayId,a.Title,a.Arrival,a.Departure,a.Guests,a.TargetIrr,a.DiscountCode,
                a.InitialIrr,a.CurrentIrr,a.LowestNotifiedIrr,a.CheckedUtc,a.CreatedUtc,a.Revision,
                Status=a.Arrival<today?"expired":a.Status}).ToArrayAsync(ct);
    }
    public Task<Guid[]> DueAlerts(DateTime cutoff,DateOnly today,CancellationToken ct)=>
        Set<PriceAlert>().Where(a=>a.Status!="expired"&&(a.Arrival<today||a.Status=="active"&&a.CheckedUtc<=cutoff))
          .OrderBy(a=>a.CheckedUtc).ThenBy(a=>a.Id).Select(a=>a.Id).Take(250).ToArrayAsync(ct);

    public async Task<Guid> ChangeAlert(string? guest,Guid? id,Func<PriceAlert?,Task<PriceAlert?>> change,CancellationToken ct){
        try{
            await using var tx=await Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            PriceAlert? row=null;
            if(id.HasValue){
                row=await Set<PriceAlert>().SingleOrDefaultAsync(a=>a.Id==id&&(guest==null||a.GuestId==guest),ct);
                if(row==null)throw new RequestError("هشدار پیدا نشد",404);
            }else if(guest==null||await Set<PriceAlert>().CountAsync(a=>a.GuestId==guest,ct)>=100)
                throw new RequestError("برای افزودن هشدار جدید یکی از ۱۰۰ هشدار قبلی را حذف کنید.",409);
            var result=await change(row);
            if(result==null)Remove(row!);
            else if(row==null)Add(result);
            if(guest!=null)Add(new AuditEntry(Guid.NewGuid(),guest,result==null?"priceAlert.delete":row==null?"priceAlert.create":"priceAlert.update",
                (result??row!).Id,DateTime.UtcNow,""){ActorRole="guest"});
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return (result??row!).Id;
        }catch(Exception e)when(WalletRace(e)){
            throw new RequestError("این هشدار قبلاً ثبت شده یا هم‌زمان تغییر کرده است. فهرست را تازه کنید.",409);
        }
    }
}
