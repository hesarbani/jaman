namespace Jaman.Domain;

public sealed class ListingPlan
{
    public Guid Id {get;set;}
    public required string OwnerId {get;set;}
    public Guid? StayId {get;set;}
    public Guid? OriginalVersion {get;set;}
    public Guid? BankId {get;set;}
    public int Revision {get;set;}
    public int Step {get;set;}
    public bool Submitted {get;set;}
    public DateTime UpdatedUtc {get;set;}
    public string Title {get;set;}="";
    public string Content {get;set;}="{}";
    public string Gallery {get;set;}="[]";
    public int PhotoCount {get;set;}
    public bool Panorama {get;set;}
}

public record ApproximatePoint(decimal Lat,decimal Lng);
public record ListingDetails(string? Subtype,int Stars,int BaseCapacity,int Bedrooms,int Beds,int Baths,
    string? Arrival,string? Departure,bool Pets,bool Smoking,bool Parties,string? Rules,
    int PhotoCount,bool Panorama,string? Address,decimal? Latitude,decimal? Longitude,string[]? Captions,ApproximatePoint? MapPoint=null);
