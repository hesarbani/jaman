namespace Jaman.Domain;

public sealed class Broadcast
{
    public Guid Id { get; set; }
    public string ActorId { get; set; } = "";
    public string State { get; set; } = "draft";
    public string Audience { get; set; } = "";
    public string Template { get; set; } = "";
    public string Title { get; set; } = "";
    public string Body { get; set; } = "";
    public DateTime? ScheduledUtc { get; set; }
    public DateTime UpdatedUtc { get; set; }
    public DateTime? SentUtc { get; set; }
    public int Revision { get; set; }
}

public sealed class BroadcastRecipient
{
    public Guid BroadcastId { get; set; }
    public string UserId { get; set; } = "";
    public Guid? NotificationId { get; set; }
}

public sealed class NotificationPreference
{
    public string UserId { get; set; } = "";
    public bool Offers { get; set; }
    public DateTime UpdatedUtc { get; set; }
}
