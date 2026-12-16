namespace Jaman.Domain;

// Immutable snapshots. Publication and withdrawal are themselves revisions.
public sealed class ContentVersion
{
    public Guid ContentId { get; set; }
    public int Revision { get; set; }
    public required string Action { get; set; }
    public required string ActorId { get; set; }
    public required string Reason { get; set; }
    public DateTime AtUtc { get; set; }
    public required string Kind { get; set; }
    public required string Slot { get; set; }
    public required string Title { get; set; }
    public required string Body { get; set; }
    public string? Alt { get; set; }
    public byte[]? Image { get; set; }
    public string? Label { get; set; }
    public string? Link { get; set; }
    public int Position { get; set; }
    public DateTime? StartUtc { get; set; }
    public DateTime? EndUtc { get; set; }
}
