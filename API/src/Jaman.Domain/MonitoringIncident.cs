namespace Jaman.Domain;

public sealed class MonitoringIncident
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string Code { get; set; }
    public DateTime OpenedUtc { get; set; }
    public DateTime? ResolvedUtc { get; set; }
    public DateTime? AcknowledgedUtc { get; set; }
    public string? ActorId { get; set; }
    public string? Note { get; set; }
    public int Revision { get; set; } = 1;
}
