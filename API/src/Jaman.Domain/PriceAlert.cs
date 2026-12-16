namespace Jaman.Domain;

public sealed class PriceAlert
{
    public Guid Id {get;set;}=Guid.NewGuid();
    public required string GuestId {get;set;}
    public Guid StayId {get;set;}
    public required string Title {get;set;}
    public DateOnly Arrival {get;set;}
    public DateOnly Departure {get;set;}
    public int Guests {get;set;}
    public string? DiscountCode {get;set;}
    public long InitialIrr {get;set;}
    public long? CurrentIrr {get;set;}
    public long LowestNotifiedIrr {get;set;}
    public long? TargetIrr {get;set;}
    public string Status {get;set;}="active";
    public DateTime CheckedUtc {get;set;}
    public DateTime CreatedUtc {get;set;}
    public int Revision {get;set;}=1;
}
public sealed class PriceAlertEvent
{
    public Guid Id {get;set;}=Guid.NewGuid();
    public Guid AlertId {get;set;}
    public required string Kind {get;set;}
    public long? AmountIrr {get;set;}
    public DateTime AtUtc {get;set;}
    public int Revision {get;set;}
}
