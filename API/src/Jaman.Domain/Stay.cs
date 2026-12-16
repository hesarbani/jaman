namespace Jaman.Domain;

[System.Text.Json.Serialization.JsonUnmappedMemberHandling(System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow)]
public sealed record HouseRules(string Arrival,string Departure,bool Pets,bool Smoking,bool Parties,string? Rules,
    bool? Visitors=null,bool? ShoesOff=null,string? QuietStart=null,string? QuietEnd=null);

public sealed class Stay
{
    public Guid Id { get; set; } = Guid.NewGuid();
    [System.ComponentModel.DataAnnotations.Schema.NotMapped] public ListingDetails? Details {get;set;}
    [System.ComponentModel.DataAnnotations.Schema.NotMapped] public string? Province {get;set;}
    [System.ComponentModel.DataAnnotations.Schema.NotMapped] public string? District {get;set;}
    [System.ComponentModel.DataAnnotations.Schema.NotMapped] public Guid[] AmenityIds {get;set;}=[];
    [System.ComponentModel.DataAnnotations.Schema.NotMapped] public double? Rating {get;set;}
    [System.ComponentModel.DataAnnotations.Schema.NotMapped] public int ReviewCount {get;set;}
    public HouseRules? HouseRules {get;set;}
    public Guid? CityId { get; set; }
    public Guid? DistrictId { get; set; }
    public Guid? PolicyId { get; set; }
    public required string Owner { get; set; }
    public required string Title { get; set; }
    public required string City { get; set; }
    public required string Kind { get; set; }
    public required string Description { get; set; }
    public int Capacity { get; set; }
    public long RateIrr { get; set; }
    public int Picture { get; set; }
    public string Status { get; set; } = "pending";
    public string Reason { get; set; } = "";
    public Guid Version { get; set; } = Guid.NewGuid();
}

public sealed class Reservation
{
    [System.ComponentModel.DataAnnotations.Schema.NotMapped] public DateTime? EnteredUtc {get;set;}
    [System.ComponentModel.DataAnnotations.Schema.NotMapped] public DateTime? ExitedUtc {get;set;}
    [System.ComponentModel.DataAnnotations.Schema.NotMapped] public long DiscountIrr {get;set;}
    public Guid Id { get; set; } = Guid.NewGuid();
    public string? RequestKey { get; set; }
    public Guid? PolicyId { get; set; }
    public Guid? ListingVersion { get; set; }
    public required string Guest { get; set; }
    public Guid StayId { get; set; }
    public required string Title { get; set; }
    public DateOnly Arrival { get; set; }
    public DateOnly Departure { get; set; }
    public int Guests { get; set; }
    public long TotalIrr { get; set; }
    public DateTime CreatedUtc { get; set; } = DateTime.UtcNow;
    public string Status { get; set; } = "requested";
    public string Reason { get; set; } = "";
}

public sealed record OccupiedNight(Guid StayId, DateOnly Night, Guid ReservationId);

public sealed record AuditEntry(Guid Id, string ActorId, string Action, Guid ResourceId, DateTime AtUtc, string Reason)
{
    public string? ActorRole { get; set; }
    public string? ActorName { get; set; }
    public string? Target { get; set; }
    public string? RequestId { get; set; }
    public int? Revision { get; set; }
    public int? StatusCode { get; set; }
    public Guid? SessionId { get; set; }
}

public sealed class Ticket
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string Sender { get; set; }
    public required string Message { get; set; }
    public string Subject { get; set; } = "";
    public string Department { get; set; } = "support";
    public string Priority { get; set; } = "normal";
    public string State { get; set; } = "open";
    public string? AssigneeId { get; set; }
    public int Revision { get; set; }
    public DateTime? UpdatedUtc { get; set; }
    public DateTime? ResponseStartUtc { get; set; }
    public DateTime? ClosedUtc { get; set; }
    public DateTime? DueUtc => State is "waiting" or "closed" ? null :
        (ResponseStartUtc ?? CreatedUtc).AddHours(Priority=="urgent"?2:Priority=="high"?8:24);
    public string Reply { get; set; } = "";
    public DateTime CreatedUtc { get; set; } = DateTime.UtcNow;
}
