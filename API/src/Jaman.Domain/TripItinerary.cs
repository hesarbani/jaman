namespace Jaman.Domain;

public sealed class TripItinerary
{
    public Guid Id {get;set;}
    public required string GuestId {get;set;}
    public Guid StayId {get;set;}
    public DateOnly Arrival {get;set;}
    public DateOnly Departure {get;set;}
    public int Guests {get;set;}
    public long PriceIrr {get;set;}
    public DateTime CreatedUtc {get;set;}
    public required string Snapshot {get;set;}
}
