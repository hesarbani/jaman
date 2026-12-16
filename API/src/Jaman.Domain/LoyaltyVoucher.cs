namespace Jaman.Domain;

public sealed class LoyaltyVoucher
{
    public Guid Id {get;set;}=Guid.NewGuid();
    public required string GuestId {get;set;}
    public Guid RequestId {get;set;}
    public Guid DiscountId {get;set;}
    public int Points {get;set;}
    public DateTime IssuedUtc {get;set;}
    public DateTime? ReleasedUtc {get;set;}
}
