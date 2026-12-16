using System.Text.Json.Serialization;

namespace Jaman.Application.Stays;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record MarketQuery(Guid StayId,DateOnly Start,int Nights,int Guests,string Area,bool SameKind,bool SimilarCapacity);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record SaveMarketReport(MarketQuery Query,string Fingerprint);
public interface IMarketStore
{
    Task<object> Compare(string owner,MarketQuery q,DateOnly today,DateTime now,string? save,CancellationToken ct);
}
public sealed class MarketHandler(IMarketStore store,WorkspaceHandler clock,TimeProvider time)
{
    public Task<object> Read(Actor a,MarketQuery q,CancellationToken ct)=>Run(a,q,null,ct);
    public Task<object> Save(Actor a,SaveMarketReport c,CancellationToken ct)
    {
        if(c.Fingerprint is not {Length:64})throw new RequestError("ابتدا گزارش را دریافت کنید.");
        return Run(a,c.Query,c.Fingerprint,ct);
    }
    Task<object> Run(Actor a,MarketQuery q,string? fingerprint,CancellationToken ct)
    {
        if(a.Role!="host")throw new RequestError("فقط مالک مجاز است.",403);
        var today=clock.Today;
        if(q==null || q.StayId==Guid.Empty || q.Nights is <1 or >30 || q.Guests is <1 or >100 ||
            q.Start<today || q.Start>today.AddYears(2).AddDays(-q.Nights) || q.Area is not ("city" or "district" or "country"))
            throw new RequestError("اقامتگاه، محدوده، تاریخ، تعداد شب و مسافران را بررسی کنید.");
        return store.Compare(a.Id,q,today,time.GetUtcNow().UtcDateTime,fingerprint,ct);
    }

    public static long Median(IEnumerable<long> values)
    {
        var sorted=values.Order().ToArray();
        return (sorted[(sorted.Length-1)/2]+sorted[sorted.Length/2])/2;
    }
}
