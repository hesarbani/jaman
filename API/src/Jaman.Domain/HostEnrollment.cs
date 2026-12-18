namespace Jaman.Domain;

public sealed class HostEnrollment
{
    public required string UserId {get;set;}
    public bool SelfService {get;set;}
    public int Revision {get;set;}
    public DateTime CreatedUtc {get;set;}
    public string? VerifiedNationalHash {get;set;}
    [System.Text.Json.Serialization.JsonIgnore]
    public string? PanelPasswordHash {get;set;}
}

public sealed class HostEvidence
{
    public Guid DocumentId {get;set;}
    public required byte[] Ciphertext {get;set;}
    public required string TermsVersion {get;set;}
}
