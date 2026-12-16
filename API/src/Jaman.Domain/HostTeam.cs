namespace Jaman.Domain;

public sealed class HostTeam
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string OwnerId { get; set; }
    public required string MemberId { get; set; }
    public required string Role { get; set; }
    public string State { get; set; } = "invited";
    public DateTime ExpiresUtc { get; set; }
    public DateTime UpdatedUtc { get; set; }
    public int Revision { get; set; }
}
public sealed record TeamStay(Guid TeamId, Guid StayId);
