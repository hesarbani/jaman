namespace Jaman.Domain;

public sealed class BackupJob
{
    public Guid Id {get;set;}=Guid.NewGuid();
    public Guid? SourceId {get;set;}
    public string Kind {get;set;}="full";
    public string State {get;set;}="prepared";
    public int? Active {get;set;}
    public string? ActorId {get;set;}
    public Guid? SessionId {get;set;}
    public required string Reason {get;set;}
    public DateTime CreatedUtc {get;set;}
    public DateTime? StartedUtc {get;set;}
    public DateTime? FinishedUtc {get;set;}
    public bool Encrypted {get;set;}
    public Guid? SetId {get;set;}
    public long? Bytes {get;set;}
    public string? Failure {get;set;}
    public string? Target {get;set;}
}
