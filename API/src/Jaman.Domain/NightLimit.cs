namespace Jaman.Domain;

public sealed class NightLimit
{
    public Guid StayId { get; set; }
    public DateOnly Night { get; set; }
    public int? Capacity { get; set; }
    public string? BlockReason { get; set; }
    public Guid Revision { get; set; }
}
