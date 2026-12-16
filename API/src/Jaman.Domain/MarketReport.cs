namespace Jaman.Domain;

public sealed class MarketReport
{
    public Guid Id {get;set;}=Guid.NewGuid();
    public required string OwnerId {get;set;}
    public Guid StayId {get;set;}
    public DateTime CreatedUtc {get;set;}
    public DateOnly Start {get;set;}
    public int Nights {get;set;}
    public int Guests {get;set;}
    public required string Area {get;set;}
    public bool SameKind {get;set;}
    public bool SimilarCapacity {get;set;}
    public int SampleSize {get;set;}
    public long OwnIrr {get;set;}
    public long MedianIrr {get;set;}
    public required string Fingerprint {get;set;}
}
