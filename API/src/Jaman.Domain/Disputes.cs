namespace Jaman.Domain;

public sealed class Dispute
{
    public Guid Id {get;set;}=Guid.NewGuid();
    public Guid BookingId {get;set;}
    public required string GuestId {get;set;}
    public required string HostId {get;set;}
    public required string OpenedBy {get;set;}
    public required string Category {get;set;}
    public required string Subject {get;set;}
    public string? AssigneeId {get;set;}
    public string State {get;set;}="open";
    public string Priority {get;set;}="normal";
    public string? Outcome {get;set;}
    public long? AmountIrr {get;set;}
    public int Revision {get;set;}
    public DateTime CreatedUtc {get;set;}
    public DateTime UpdatedUtc {get;set;}
    public DateTime DueUtc {get;set;}
    public DateTime? ClosedUtc {get;set;}
}

public sealed class DisputeEvent
{
    public Guid Id {get;set;}=Guid.NewGuid();
    public Guid DisputeId {get;set;}
    public int Revision {get;set;}
    public required string ActorId {get;set;}
    public required string Role {get;set;}
    public required string Action {get;set;}
    public required string Body {get;set;}
    public required string State {get;set;}
    public string? Outcome {get;set;}
    public string? Reference {get;set;}
    public long? AmountIrr {get;set;}
    public DateTime AtUtc {get;set;}
    public byte[]? Evidence {get;set;}
    public string? Digest {get;set;}
}
