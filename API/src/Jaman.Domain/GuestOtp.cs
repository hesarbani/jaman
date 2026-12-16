namespace Jaman.Domain;

public sealed class GuestOtp
{
    public required string PhoneKey { get; set; }
    public Guid Challenge { get; set; }
    public required string Proof { get; set; }
    public DateTime SentUtc { get; set; }
    public DateTime WindowUtc { get; set; }
    public int Sends { get; set; }
    public int Failures { get; set; }
    public bool Consumed { get; set; }
}
