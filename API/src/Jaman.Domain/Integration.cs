namespace Jaman.Domain;

public sealed class Integration
{
    public required string Service { get; set; }
    public required string Mode { get; set; }
    public bool Enabled { get; set; }
    public string Slot { get; set; } = "A";
    public int TimeoutSeconds { get; set; } = 5;
    public int IntervalMinutes { get; set; } = 15;
    public int Revision { get; set; }
    public DateTime? CheckedUtc { get; set; }
    public DateTime? RetryUtc { get; set; }
    public DateTime? RotatedUtc { get; set; }
    public string Result { get; set; } = "unknown";
    public int? LatencyMs { get; set; }
    public int Failures { get; set; }
    public string? ConfigStamp { get; set; }
}

public sealed class IntegrationEvent
{
    public Guid Id { get; set; }=Guid.NewGuid();
    public required string Service { get; set; }
    public required string Mode { get; set; }
    public int Revision { get; set; }
    public string? ActorId { get; set; }
    public required string Action { get; set; }
    public required string Reason { get; set; }
    public required string Result { get; set; }
    public required string Slot { get; set; }
    public int? LatencyMs { get; set; }
    public DateTime AtUtc { get; set; }
}
