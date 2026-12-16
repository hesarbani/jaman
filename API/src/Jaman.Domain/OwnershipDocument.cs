namespace Jaman.Domain;

public sealed class OwnershipDocument
{
    public Guid Id {get;set;}=Guid.NewGuid();
    public Guid StayId {get;set;}
    public required string OwnerId {get;set;}
    public required string Kind {get;set;}
    public int Page {get;set;}
    public required byte[] Ciphertext {get;set;}
    public DateTime SubmittedUtc {get;set;}
    public string Status {get;set;}="pending";
    public string? ReviewerId {get;set;}
    public DateTime? ReviewedUtc {get;set;}
    public string? Reason {get;set;}
}
