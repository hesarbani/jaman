namespace Jaman.Domain;

public sealed class BookingVisit
{
    public Guid BookingId { get; set; }
    public Guid StayId { get; set; }
    public int Headcount { get; set; }
    public DateTime EnteredUtc { get; set; }
    public required string EnteredBy { get; set; }
    public string? EntryNote { get; set; }
    public DateTime? ExitedUtc { get; set; }
    public string? ExitedBy { get; set; }
    public string? ExitNote { get; set; }
}
