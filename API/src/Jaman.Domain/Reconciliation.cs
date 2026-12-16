namespace Jaman.Domain.Platform;

public sealed class ReconciliationRun
{
    public Guid Id {get;set;}
    public DateOnly Day {get;set;}
    public required string Source {get;set;}
    public required string Provider {get;set;}
    public required string Fingerprint {get;set;}
    public required string CreatedBy {get;set;}
    public DateTime CreatedUtc {get;set;}
    public int Version {get;set;}
    public int Revision {get;set;}
    public string State {get;set;}="open";
}
public sealed class ReconciliationLine
{
    public Guid Id {get;set;}=Guid.NewGuid();
    public Guid RunId {get;set;}
    public int Position {get;set;}
    public required string Reference {get;set;}
    public string? ReportKind {get;set;}
    public string? SystemKind {get;set;}
    public long? ReportIrr {get;set;}
    public long? SystemIrr {get;set;}
    public Guid? TransactionId {get;set;}
    public Guid? SettlementId {get;set;}
    public required string Issue {get;set;}
    public required string State {get;set;}
}
public sealed class ReconciliationEvent
{
    public Guid Id {get;set;}
    public Guid RunId {get;set;}
    public Guid? LineId {get;set;}
    public int Revision {get;set;}
    public required string ActorId {get;set;}
    public required string Action {get;set;}
    public required string Reason {get;set;}
    public DateTime AtUtc {get;set;}
}
