namespace Jaman.Domain;

public sealed class AiPolicy
{
    public required string Feature {get;set;}
    public string Model {get;set;}="local";
    public bool Enabled {get;set;}
    public int DailyLimit {get;set;}=100;
    public long Budget {get;set;}
    public int TimeoutMs {get;set;}=5000;
    public int Revision {get;set;}
    public Guid Version {get;set;}=Guid.NewGuid();
    public string? Stamp {get;set;}
}
public sealed class AiRun
{
    public Guid Id {get;set;}=Guid.NewGuid();
    public required string Feature {get;set;}
    public required string Model {get;set;}
    public required string ActorId {get;set;}
    public DateTime AtUtc {get;set;}
    public int Revision {get;set;}
    public long Cost {get;set;}
    public int? LatencyMs {get;set;}
    public string Status {get;set;}="pending";
    public required string Scenario {get;set;}
    public string? Result {get;set;}
    public string? Decision {get;set;}
    public int? Score {get;set;}
    public string? ReviewerId {get;set;}
    public DateTime? ReviewedUtc {get;set;}
    public string? Note {get;set;}
}
