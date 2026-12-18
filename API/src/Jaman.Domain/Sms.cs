namespace Jaman.Domain;

public sealed class SmsSettings
{
    public int Id { get; set; } = 1;
    public int Revision { get; set; }
    public string? ProtectedKey { get; set; }
    public string Names { get; set; } = "{}";
    public string Enabled { get; set; } = "[]";
    public string? OperatorId { get; set; }
    public string UpdatedBy { get; set; } = "";
    public DateTime UpdatedUtc { get; set; }
}

public sealed class SmsJob
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string Code { get; set; }
    public required string Recipient { get; set; }
    public Guid Reference { get; set; }
    public required string Token { get; set; }
    public string? Second { get; set; }
    public string? Third { get; set; }
    public DateTime DueUtc { get; set; } = DateTime.UtcNow;
    public string Status { get; set; } = "pending";
}
