namespace Jaman.Domain.Platform;

public sealed class Users
{
    public required string Id { get; set; }
    public required string DisplayName { get; set; }
    public string? PhoneNormalized { get; set; }
    public string? Email { get; set; }
    public bool Enabled { get; set; }
    public DateTime? SuspendedUntilUtc { get; set; }
    public DateTime? TokensInvalidThroughUtc { get; set; }
    public int AccessRevision { get; set; }
    public string StatusAt(DateTime now) => !Enabled ? "blocked" : SuspendedUntilUtc > now ? "suspended" : "active";
    public DateTime CreatedUtc { get; set; }
}

public sealed class AccountDecision
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string UserId { get; set; }
    public required string ActorId { get; set; }
    public required string Reason { get; set; }
    public required string PreviousStatus { get; set; }
    public required string Status { get; set; }
    public DateTime AtUtc { get; set; }
    public DateTime? UntilUtc { get; set; }
    public int Revision { get; set; }
}

public sealed class RoleChange
{
    public int Revision { get; set; }
    public required string ActorId { get; set; }
    public required string Operation { get; set; }
    public required string RoleId { get; set; }
    public required string Name { get; set; }
    public required string Reason { get; set; }
    public required string Changes { get; set; }
    public DateTime AtUtc { get; set; }
}

public sealed class Roles
{
    public required string Id { get; set; }
    public required string Name { get; set; }
}

public sealed class Permissions
{
    public required string Id { get; set; }
    public required string Name { get; set; }
}

public sealed class UserRoles
{
    public required string UserId { get; set; }
    public required string RoleId { get; set; }
}

public sealed class RolePermissions
{
    public required string RoleId { get; set; }
    public required string PermissionId { get; set; }
}

public sealed class Identities
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string UserId { get; set; }
    public required string Issuer { get; set; }
    public required string Subject { get; set; }
    public DateTime? VerifiedUtc { get; set; }
}

public sealed class Sessions
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string UserId { get; set; }
    public required string TokenHash { get; set; }
    public string? DeviceKey { get; set; }
    public string? Platform { get; set; }
    public string? ClientName { get; set; }
    public DateTime? StartedUtc { get; set; }
    public DateTime? LastSeenUtc { get; set; }
    public string? EndedBy { get; set; }
    public string? EndReason { get; set; }
    public string? EndKind { get; set; }
    public DateTime ExpiresUtc { get; set; }
    public DateTime? RevokedUtc { get; set; }
}

public sealed class HostDecision
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string HostId { get; set; }
    public required string ActorId { get; set; }
    public required string Reason { get; set; }
    public int Revision { get; set; }
    public bool Suspended { get; set; }
    public DateTime AtUtc { get; set; }
}

public sealed class HostProfiles
{
    public required string UserId { get; set; }
    public string? Bio { get; set; }
    public string? BusinessName { get; set; }
    public Guid? HomeCityId { get; set; }
    public string? Languages { get; set; }
    public int? HostingSince { get; set; }
    public byte[]? Avatar { get; set; }
    public int ProfileRevision { get; set; }
    public DateTime? ProfileUpdatedUtc { get; set; }
    public DateTime? VerifiedUtc { get; set; }
}

public sealed class GuestProfiles
{
    public DateTime? VerifiedUtc { get; set; }
    public string? VerifiedNationalHash { get; set; }
    public string? FirstName { get; set; }
    public string? LastName { get; set; }
    public string? Gender { get; set; }
    public Guid? HomeCityId { get; set; }
    public byte[]? Avatar { get; set; }
    public int ProfileRevision { get; set; }
    public DateTime? ProfileUpdatedUtc { get; set; }
    public required string UserId { get; set; }
    public DateOnly? BirthDate { get; set; }
    public int? DefaultGuests { get; set; }
    public string? TripStyle { get; set; }
    public string? TripPace { get; set; }
    public bool IgnoreFavorites { get; set; }
    public int SettingsRevision { get; set; }
    public string? Preferences { get; set; }
}

public sealed class VerificationRequests
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string UserId { get; set; }
    public required string Status { get; set; }
    public string? ReviewerId { get; set; }
    public DateTime SubmittedUtc { get; set; }
    public DateTime? ReviewedUtc { get; set; }
    public string? Reason { get; set; }
}

public sealed class IdentityDocuments
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RequestId { get; set; }
    public required string Kind { get; set; }
    public required string PrivateObjectKey { get; set; }
    public required string Sha256 { get; set; }
    public DateOnly? ExpiresOn { get; set; }
}

public interface ILocation
{
    Guid Id {get;set;}
    string Name {get;set;}
    string? Slug {get;set;}
    decimal? Latitude {get;set;}
    decimal? Longitude {get;set;}
    int SortOrder {get;set;}
    bool Published {get;set;}
    int Revision {get;set;}
}

public sealed class Provinces : ILocation
{
    public string? Slug {get;set;}
    public decimal? Latitude {get;set;}
    public decimal? Longitude {get;set;}
    public int SortOrder {get;set;}
    public bool Published {get;set;}=true;
    public int Revision {get;set;}

    public Guid Id { get; set; } = Guid.NewGuid();
    public required string Name { get; set; }
}

public sealed class Cities : ILocation
{
    public string? Slug {get;set;}
    public decimal? Latitude {get;set;}
    public decimal? Longitude {get;set;}
    public int SortOrder {get;set;}
    public bool Published {get;set;}=true;
    public int Revision {get;set;}

    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ProvinceId { get; set; }
    public required string Name { get; set; }
}

public sealed class Districts : ILocation
{
    public string? Slug {get;set;}
    public decimal? Latitude {get;set;}
    public decimal? Longitude {get;set;}
    public int SortOrder {get;set;}
    public bool Published {get;set;}=true;
    public int Revision {get;set;}

    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CityId { get; set; }
    public required string Name { get; set; }
}

public sealed class StayImages
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid StayId { get; set; }
    public required string ObjectKey { get; set; }
    public string? Caption { get; set; }
    public int Position { get; set; }
}

public sealed class Amenities
{
    public string Category {get;set;}="general";
    public bool Published {get;set;}=true;
    public int SortOrder {get;set;}
    public int Revision {get;set;}
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string Name { get; set; }
    public string? Icon { get; set; }
}

public sealed class StayAmenities
{
    public Guid StayId { get; set; }
    public Guid AmenityId { get; set; }
}

public sealed class Favorites
{
    public required string UserId { get; set; }
    public Guid StayId { get; set; }
    public DateTime CreatedUtc { get; set; }
}

public sealed class SeasonRates
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid StayId { get; set; }
    public required string Occasion { get; set; }
    public DateOnly StartsOn { get; set; }
    public DateOnly EndsOn { get; set; }
    public long RateIrr { get; set; }
    public int Priority { get; set; }
}

public sealed class DailyRates
{
    public Guid StayId { get; set; }
    public DateOnly Night { get; set; }
    public long RateIrr { get; set; }
}

public sealed class BookingCharges
{
    public Guid BookingId { get; set; }
    public DateOnly Night { get; set; }
    public long RateIrr { get; set; }
    public required string Source { get; set; }
}

public sealed class CancellationPolicies
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string Name { get; set; }
    public int Revision { get; set; }
    public required string Terms { get; set; }
    public DateTime CreatedUtc { get; set; }
}

public sealed class CancellationRules
{
    public Guid PolicyId { get; set; }
    public int HoursBefore { get; set; }
    public int RefundBps { get; set; }
}

public sealed class Cancellations
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BookingId { get; set; }
    public string? ActorId { get; set; }
    public required string Reason { get; set; }
    public long RefundIrr { get; set; }
    public DateTime CreatedUtc { get; set; }
}

public sealed class PaymentReview
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid PaymentId { get; set; }
    public int Revision { get; set; }
    public required string ActorId { get; set; }
    public required string State { get; set; }
    public required string Reason { get; set; }
    public DateTime CreatedUtc { get; set; }
}

public sealed class Payments
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BookingId { get; set; }
    public long AmountIrr { get; set; }
    public required string Provider { get; set; }
    public required string RequestKey { get; set; }
    public required string Status { get; set; }
    public DateTime CreatedUtc { get; set; }
}

public sealed class PaymentTransactions
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid PaymentId { get; set; }
    public required string Provider { get; set; }
    public required string ExternalId { get; set; }
    public required string Kind { get; set; }
    public long AmountIrr { get; set; }
    public required string Status { get; set; }
    public DateTime CreatedUtc { get; set; }
}

public sealed class RefundDecision
{
    public Guid Id {get;set;}
    public Guid RefundId {get;set;}
    public int Revision {get;set;}
    public required string ActorId {get;set;}
    public required string Action {get;set;}
    public required string Reason {get;set;}
    public required string Fingerprint {get;set;}
    public long AmountIrr {get;set;}
    public DateTime AtUtc {get;set;}
}

public sealed class Refunds
{
    public string Stage {get;set;}="waiting";
    public int Revision {get;set;}
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid PaymentId { get; set; }
    public Guid BookingId { get; set; }
    public Guid? CancellationId { get; set; }
    public Guid? TransactionId { get; set; }
    public required string RequestKey { get; set; }
    public long AmountIrr { get; set; }
    public required string Status { get; set; }
    public DateTime CreatedUtc { get; set; }
}

public sealed class WalletRequest
{
    public Guid Id { get; set; }
    public Guid WalletId { get; set; }
    public Guid? PlatformId { get; set; }
    public Guid? OriginalId { get; set; }
    public Guid? TransferId { get; set; }
    public int Revision { get; set; }
    public required string Operation { get; set; }
    public long AmountIrr { get; set; }
    public required string RequestedBy { get; set; }
    public required string Reason { get; set; }
    public DateTime CreatedUtc { get; set; }
    public string Status { get; set; } = "pending";
    public string? DecidedBy { get; set; }
    public string? DecisionReason { get; set; }
    public DateTime? DecidedUtc { get; set; }
}

public sealed class Wallets
{
    public bool Frozen { get; set; }
    public int Revision { get; set; }
    public Guid Id { get; set; } = Guid.NewGuid();
    public string? UserId { get; set; }
    public required string Code { get; set; }
    public required string Kind { get; set; }
    public DateTime CreatedUtc { get; set; }
}

public sealed class BankAccounts
{
    public string? BankName { get; set; }
    public bool IsDefault { get; set; }
    public DateTime? ArchivedUtc { get; set; }
    public int Revision { get; set; }
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string UserId { get; set; }
    public required string ProviderToken { get; set; }
    public required string LastFour { get; set; }
    public DateTime? VerifiedUtc { get; set; }
}

public sealed class CommissionRule
{
    public Guid Id { get; set; }
    public required string ScopeKey { get; set; }
    public string? HostId { get; set; }
    public Guid? StayId { get; set; }
    public required string Contract { get; set; }
    public int Revision { get; set; }
    public int? RateBps { get; set; }
    public long MinIrr { get; set; }
    public long? MaxIrr { get; set; }
    public DateOnly StartsOn { get; set; }
    public DateOnly? EndsOn { get; set; }
    public required string RequestedBy { get; set; }
    public DateTime CreatedUtc { get; set; }
    public required string Reason { get; set; }
    public string Status { get; set; } = "pending";
    public string? DecidedBy { get; set; }
    public DateTime? DecidedUtc { get; set; }
    public string? DecisionReason { get; set; }

    public long Calculate(long gross)
    {
        if(gross<0 || RateBps is null)throw new InvalidOperationException();
        var fee=(long)decimal.Round((decimal)gross*RateBps.Value/10000m,0,MidpointRounding.AwayFromZero);
        return Math.Min(gross,Math.Clamp(fee,MinIrr,MaxIrr??long.MaxValue));
    }
}

public sealed class Commissions
{
    public Guid? RuleId { get; set; }
    public long? BaseIrr { get; set; }
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BookingId { get; set; }
    public int RateBps { get; set; }
    public long AmountIrr { get; set; }
    public DateTime CreatedUtc { get; set; }
}

public sealed class PayoutDecision
{
    public Guid Id { get; set; }
    public Guid SettlementId { get; set; }
    public int Revision { get; set; }
    public required string ActorId { get; set; }
    public required string Action { get; set; }
    public required string Reason { get; set; }
    public required string Fingerprint { get; set; }
    public long AmountIrr { get; set; }
    public required string LastFour { get; set; }
    public DateTime AtUtc { get; set; }
}

public sealed class Settlements
{
    public int Revision { get; set; }
    public string Stage { get; set; } = "waiting";
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string UserId { get; set; }
    public Guid WalletId { get; set; }
    public Guid BankAccountId { get; set; }
    public long AmountIrr { get; set; }
    public required string RequestKey { get; set; }
    public required string Status { get; set; }
    public DateTime CreatedUtc { get; set; }
    public DateTime? PaidUtc { get; set; }
}

public sealed class SettlementItems
{
    public bool Released { get; set; }
    public Guid SettlementId { get; set; }
    public Guid BookingId { get; set; }
    public long AmountIrr { get; set; }
}

public sealed class LedgerTransfers
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid DebitId { get; set; }
    public Guid CreditId { get; set; }
    public long AmountIrr { get; set; }
    public Guid? TransactionId { get; set; }
    public Guid? SettlementId { get; set; }
    public Guid? CommissionId { get; set; }
    public required string RequestKey { get; set; }
    public DateTime PostedUtc { get; set; }
}

public sealed class Campaigns
{
    public string? OwnerId {get;set;}
    public long? BudgetIrr {get;set;}
    public int Revision {get;set;}
    public bool Suspended {get;set;}
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string Name { get; set; }
    public DateTime StartsUtc { get; set; }
    public DateTime EndsUtc { get; set; }
    public bool Enabled { get; set; }
}

public sealed class CampaignStays
{
    public Guid CampaignId { get; set; }
    public Guid StayId { get; set; }
}

public sealed class Discounts
{
    public bool Enabled {get;set;}=true;
    public long MinIrr {get;set;}
    public long? CapIrr {get;set;}
    public int MinNights {get;set;}=1;
    public int? PerGuest {get;set;}
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CampaignId { get; set; }
    public required string Code { get; set; }
    public int? PercentBps { get; set; }
    public long? FixedIrr { get; set; }
    public int MaxUses { get; set; }
}

public sealed class Redemptions
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid DiscountId { get; set; }
    public Guid BookingId { get; set; }
    public long AmountIrr { get; set; }
    public DateTime CreatedUtc { get; set; }
}

public sealed class Reviews
{
    public int Revision {get;set;}
    public string? ReplyStatus {get;set;}
    public string? Issue {get;set;}
    public string? ReplyIssue {get;set;}
    public string? Decision {get;set;}
    public string? ReplyDecision {get;set;}
    public DateTime? RepliedUtc {get;set;}
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BookingId { get; set; }
    public int Rating { get; set; }
    public required string Body { get; set; }
    public required string Status { get; set; }
    public string? HostReply { get; set; }
    public DateTime CreatedUtc { get; set; }
}

public sealed class Conversations
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid? BookingId { get; set; }
    public Guid? StayId { get; set; }
    public DateTime CreatedUtc { get; set; }
}

public sealed class Participants
{
    public Guid ConversationId { get; set; }
    public required string UserId { get; set; }
    public DateTime? LastReadUtc { get; set; }
}

public sealed class Messages
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ConversationId { get; set; }
    public required string SenderId { get; set; }
    public required string Body { get; set; }
    public DateTime SentUtc { get; set; }
}

public sealed class Notifications
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string UserId { get; set; }
    public required string Kind { get; set; }
    public required string Title { get; set; }
    public required string Body { get; set; }
    public DateTime CreatedUtc { get; set; }
    public DateTime? ReadUtc { get; set; }
}

public sealed class TicketMessages
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Action { get; set; } = "reply";
    public string? Detail { get; set; }
    public int? Revision { get; set; }
    public byte[]? Attachment { get; set; }
    public Guid TicketId { get; set; }
    public required string SenderId { get; set; }
    public required string Body { get; set; }
    public DateTime SentUtc { get; set; }
}
