namespace Jaman.Domain.Platform;

public sealed class FraudCase
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string UserId { get; set; }
    public required string Rule { get; set; }
    public required string Fingerprint { get; set; }
    public required string Evidence { get; set; }
    public int Priority { get; set; }
    public string Status { get; set; } = "new";
    public string? ReviewerId { get; set; }
    public string? DecisionBy { get; set; }
    public string? PublicReason { get; set; }
    public int Revision { get; set; }
    public DateTime CreatedUtc { get; set; }
    public DateTime UpdatedUtc { get; set; }
}

public sealed class FraudEvent
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CaseId { get; set; }
    public int Revision { get; set; }
    public string? ActorId { get; set; }
    public required string Action { get; set; }
    public required string Reason { get; set; }
    public string? PublicReason { get; set; }
    public DateTime AtUtc { get; set; }
}
