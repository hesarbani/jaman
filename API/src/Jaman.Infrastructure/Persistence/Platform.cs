using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext
{
    void ConfigurePlatform(ModelBuilder model)
    {
        model.Entity<Users>(b =>
        {
            b.ToTable("Users");
            b.Property(x => x.AccessRevision).HasDefaultValue(0).IsConcurrencyToken();
            b.HasKey(x => x.Id);
            b.Property(x => x.Id).HasMaxLength(80);
            b.Property(x => x.DisplayName).HasMaxLength(160);
            b.Property(x => x.PhoneNormalized).HasMaxLength(16);
            b.HasIndex(x => x.PhoneNormalized).IsUnique().HasFilter("[PhoneNormalized] IS NOT NULL");
            b.Property(x => x.Email).HasMaxLength(254);
        });
        model.Entity<AccountDecision>(b =>
        {
            b.ToTable("AccountDecisions", t => t.HasCheckConstraint("CK_AccountDecisions",
                "[Revision]>0 AND [ActorId]<>[UserId] AND [Reason]<>'' AND [PreviousStatus]<>[Status] AND " +
                "(([Status]='suspended' AND [UntilUtc] IS NOT NULL AND [UntilUtc]>[AtUtc]) OR " +
                "([Status] IN ('blocked','active') AND [UntilUtc] IS NULL))"));
            b.Property(x => x.Reason).HasMaxLength(500);
            b.Property(x => x.PreviousStatus).HasMaxLength(16);
            b.Property(x => x.Status).HasMaxLength(16);
            b.HasIndex(x => new { x.UserId, x.Revision }).IsUnique();
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.ActorId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<FraudCase>(b =>
        {
            b.ToTable("FraudCases", t => t.HasCheckConstraint("CK_FraudCases",
                "[Priority] BETWEEN 1 AND 3 AND [Revision]>0 AND [Status] IN ('new','review','dismissed','confirmed','appealed','upheld','overturned')"));
            b.HasKey(x=>x.Id);
            b.Property(x=>x.UserId).HasMaxLength(80);
            b.Property(x=>x.ReviewerId).HasMaxLength(80);
            b.Property(x=>x.DecisionBy).HasMaxLength(80);
            b.Property(x=>x.Rule).HasMaxLength(30);
            b.Property(x=>x.Status).HasMaxLength(20);
            b.Property(x=>x.Fingerprint).HasMaxLength(160);
            b.Property(x=>x.PublicReason).HasMaxLength(500);
            b.Property(x=>x.Revision).IsConcurrencyToken();
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.UserId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.ReviewerId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.DecisionBy).OnDelete(DeleteBehavior.Restrict);
            b.HasIndex(x=>x.Fingerprint).IsUnique();
            b.HasIndex(x=>new {x.Status,x.Priority,x.UpdatedUtc});
            b.HasIndex(x=>new {x.UserId,x.Rule,x.CreatedUtc});
        });
        model.Entity<FraudEvent>(b =>
        {
            b.ToTable("FraudEvents");
            b.HasKey(x=>x.Id);
            b.Property(x=>x.Action).HasMaxLength(30);
            b.Property(x=>x.ActorId).HasMaxLength(80);
            b.Property(x=>x.Reason).HasMaxLength(500);
            b.Property(x=>x.PublicReason).HasMaxLength(500);
            b.HasOne<FraudCase>().WithMany().HasForeignKey(x=>x.CaseId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.ActorId).OnDelete(DeleteBehavior.Restrict);
            b.HasIndex(x=>new{x.CaseId,x.Revision}).IsUnique();
        });
        model.Entity<RoleChange>(b =>
        {
            b.ToTable("RoleChanges");
            b.HasKey(x => x.Revision);
            b.Property(x => x.Revision).ValueGeneratedNever();
            b.Property(x => x.ActorId).HasMaxLength(80);
            b.Property(x => x.Operation).HasMaxLength(16);
            b.Property(x => x.RoleId).HasMaxLength(40);
            b.Property(x => x.Name).HasMaxLength(100);
            b.Property(x => x.Reason).HasMaxLength(500);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.ActorId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<Roles>(b =>
        {
            b.ToTable("Roles");
            b.HasKey(x => x.Id);
            b.Property(x => x.Id).HasMaxLength(40);
            b.Property(x => x.Name).HasMaxLength(100);
        });
        model.Entity<Permissions>(b =>
        {
            b.ToTable("Permissions");
            b.HasKey(x => x.Id);
            b.Property(x => x.Id).HasMaxLength(80);
            b.Property(x => x.Name).HasMaxLength(160);
        });
        model.Entity<UserRoles>(b =>
        {
            b.ToTable("UserRoles");
            b.HasKey(x => new { x.UserId, x.RoleId });
            b.Property(x => x.UserId).HasMaxLength(80);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.RoleId).HasMaxLength(40);
            b.HasOne<Roles>().WithMany().HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<RolePermissions>(b =>
        {
            b.ToTable("RolePermissions");
            b.HasKey(x => new { x.RoleId, x.PermissionId });
            b.Property(x => x.RoleId).HasMaxLength(40);
            b.HasOne<Roles>().WithMany().HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.PermissionId).HasMaxLength(80);
            b.HasOne<Permissions>().WithMany().HasForeignKey(x => x.PermissionId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<Identities>(b =>
        {
            b.ToTable("Identities");
            b.HasKey(x => x.Id);
            b.Property(x => x.UserId).HasMaxLength(80);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Issuer).HasMaxLength(200);
            b.Property(x => x.Subject).HasMaxLength(200);
            b.HasIndex(x => new { x.Issuer, x.Subject }).IsUnique();
        });
        model.Entity<Sessions>(b =>
        {
            b.ToTable("Sessions");
            b.HasKey(x => x.Id);
            b.Property(x => x.UserId).HasMaxLength(80);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.TokenHash).HasMaxLength(64);
            b.HasIndex(x => x.TokenHash).IsUnique();
            b.Property(x => x.DeviceKey).HasMaxLength(64);
            b.Property(x => x.Platform).HasMaxLength(24);
            b.Property(x => x.ClientName).HasMaxLength(24);
            b.Property(x => x.EndedBy).HasMaxLength(80);
            b.Property(x => x.EndKind).HasMaxLength(20);
            b.Property(x => x.EndReason).HasMaxLength(500);
            b.Property(x => x.RevokedUtc).IsConcurrencyToken();
            b.HasIndex(x => new { x.UserId, x.DeviceKey, x.RevokedUtc });
            b.HasIndex(x => x.LastSeenUtc);
            b.HasIndex(x => new { x.UserId, x.ExpiresUtc });
        });
        model.Entity<HostDecision>(b =>
        {
            b.ToTable("HostDecisions", t => t.HasCheckConstraint("CK_HostDecisions", "[Revision] > 0 AND [ActorId] <> [HostId] AND [Reason] <> ''"));
            b.Property(x => x.Reason).HasMaxLength(500);
            b.HasIndex(x => new { x.HostId, x.Revision }).IsUnique();
            b.HasOne<HostProfiles>().WithMany().HasForeignKey(x => x.HostId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.ActorId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<HostProfiles>(b =>
        {
            b.ToTable("HostProfiles",t=>t.HasCheckConstraint("CK_HostProfiles_Details",
                "[ProfileRevision]>=0 AND ([HostingSince] IS NULL OR [HostingSince] BETWEEN 1300 AND 1600)"));
            b.Property(x=>x.ProfileRevision).HasDefaultValue(0).IsConcurrencyToken();
            b.Property(x=>x.Languages).HasMaxLength(100);
            b.HasOne<Cities>().WithMany().HasForeignKey(x=>x.HomeCityId).OnDelete(DeleteBehavior.Restrict);
            b.HasKey(x => x.UserId);
            b.Property(x => x.UserId).HasMaxLength(80);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Bio).HasMaxLength(1500);
            b.Property(x => x.BusinessName).HasMaxLength(160);
        });
        model.Entity<GuestProfiles>(b =>
        {
            b.ToTable("GuestProfiles",t=>t.HasCheckConstraint("CK_GuestProfile",
                "[ProfileRevision]>=0 AND ([Gender] IS NULL OR [Gender] IN ('female','male','other'))"));
            b.Property(x=>x.VerifiedNationalHash).HasMaxLength(64);
            b.HasIndex(x=>x.VerifiedNationalHash).IsUnique().HasFilter("[VerifiedNationalHash] IS NOT NULL");
            b.Property(x=>x.FirstName).HasMaxLength(60);
            b.Property(x=>x.LastName).HasMaxLength(80);
            b.Property(x=>x.Gender).HasMaxLength(10);
            b.Property(x=>x.ProfileRevision).IsConcurrencyToken().HasDefaultValue(0);
            b.HasOne<Cities>().WithMany().HasForeignKey(x=>x.HomeCityId).OnDelete(DeleteBehavior.Restrict);
            b.HasKey(x => x.UserId);
            b.Property(x => x.UserId).HasMaxLength(80);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            b.ToTable("GuestProfiles",t=>t.HasCheckConstraint("CK_GuestSettings",
                "[SettingsRevision]>=0 AND [DefaultGuests] BETWEEN 1 AND 100 AND [TripStyle] IN ('nature','culture','family') AND [TripPace] IN ('full','slow')"));
            b.Property(x=>x.TripStyle).HasMaxLength(10);
            b.Property(x=>x.TripPace).HasMaxLength(10);
            b.Property(x=>x.SettingsRevision).IsConcurrencyToken().HasDefaultValue(0);
            b.Property(x=>x.IgnoreFavorites).HasDefaultValue(false);
            b.Property(x => x.Preferences) .HasMaxLength(500);
        });
        model.Entity<VerificationRequests>(b =>
        {
            b.ToTable("VerificationRequests", t => t.HasCheckConstraint("CK_VerificationRequests", "[Status] IN ('pending','approved','rejected')"));
            b.HasKey(x => x.Id);
            b.Property(x => x.UserId).HasMaxLength(80);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Status).HasMaxLength(24);
            b.Property(x => x.ReviewerId).HasMaxLength(80);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.ReviewerId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Reason).HasMaxLength(500);
            b.HasIndex(x => new { x.Status, x.SubmittedUtc });
        });
        model.Entity<IdentityDocuments>(b =>
        {
            b.ToTable("IdentityDocuments");
            b.HasKey(x => x.Id);
            b.HasOne<VerificationRequests>().WithMany().HasForeignKey(x => x.RequestId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Kind).HasMaxLength(40);
            b.Property(x => x.PrivateObjectKey).HasMaxLength(400);
            b.Property(x => x.Sha256).HasMaxLength(64);
            b.HasIndex(x => x.PrivateObjectKey).IsUnique();
        });
        void ConfigureLocation<T>(Microsoft.EntityFrameworkCore.Metadata.Builders.EntityTypeBuilder<T> b,string table) where T:class,ILocation
        {
            b.Property(x=>x.Slug).HasMaxLength(120);
            b.Property(x=>x.Latitude).HasPrecision(9,6);
            b.Property(x=>x.Longitude).HasPrecision(9,6);
            if(!Database.IsSqlServer())
            {
                b.Property(x=>x.Latitude).HasConversion<double>();
                b.Property(x=>x.Longitude).HasConversion<double>();
            }
            b.Property(x=>x.Published).HasDefaultValue(true);
            b.Property(x=>x.Revision).HasDefaultValue(0).IsConcurrencyToken();
            b.Property(x=>x.SortOrder).HasDefaultValue(0);
            b.ToTable(table,t=>t.HasCheckConstraint("CK_"+table+"_Location",
                "[Revision]>=0 AND [SortOrder] BETWEEN 0 AND 9999 AND (([Latitude] IS NULL AND [Longitude] IS NULL) OR ([Latitude] IS NOT NULL AND [Longitude] IS NOT NULL AND [Latitude] BETWEEN -90 AND 90 AND [Longitude] BETWEEN -180 AND 180))"));
        }
        model.Entity<Provinces>(b =>
        {
            ConfigureLocation(b,"Provinces");
            b.HasIndex(x=>x.Slug).IsUnique().HasFilter("[Slug] IS NOT NULL");
            b.HasKey(x => x.Id);
            b.Property(x => x.Name).HasMaxLength(100);
            b.HasIndex(x => x.Name).IsUnique();
        });
        model.Entity<Cities>(b =>
        {
            ConfigureLocation(b,"Cities");
            b.HasIndex(x=>new{x.ProvinceId,x.Slug}).IsUnique().HasFilter("[Slug] IS NOT NULL");
            b.HasKey(x => x.Id);
            b.HasOne<Provinces>().WithMany().HasForeignKey(x => x.ProvinceId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Name).HasMaxLength(100);
            b.HasIndex(x => new { x.ProvinceId, x.Name }).IsUnique();
        });
        model.Entity<Districts>(b =>
        {
            ConfigureLocation(b,"Districts");
            b.HasIndex(x=>new{x.CityId,x.Slug}).IsUnique().HasFilter("[Slug] IS NOT NULL");
            b.HasKey(x => x.Id);
            b.HasOne<Cities>().WithMany().HasForeignKey(x => x.CityId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Name).HasMaxLength(100);
            b.HasIndex(x => new { x.CityId, x.Name }).IsUnique();
        });
        model.Entity<StayImages>(b =>
        {
            b.ToTable("StayImages", t => t.HasCheckConstraint("CK_StayImages", "[Position]>=0"));
            b.HasKey(x => x.Id);
            b.HasOne<Stay>().WithMany().HasForeignKey(x => x.StayId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.ObjectKey).HasMaxLength(400);
            b.Property(x => x.Caption).HasMaxLength(200);
            b.HasIndex(x => new { x.StayId, x.Position }).IsUnique();
        });
        model.Entity<Amenities>(b =>
        {
            b.ToTable("Amenities",t=>t.HasCheckConstraint("CK_Amenities_Order","[SortOrder] BETWEEN 0 AND 9999 AND [Revision]>=0"));
            b.Property(x=>x.Category).HasMaxLength(32).HasDefaultValue("general");
            b.Property(x=>x.Published).HasDefaultValue(true);
            b.Property(x=>x.SortOrder).HasDefaultValue(0);
            b.Property(x=>x.Revision).HasDefaultValue(0).IsConcurrencyToken();
            b.HasIndex(x=>new{x.Published,x.Category,x.SortOrder});
            b.HasKey(x => x.Id);
            b.Property(x => x.Name).HasMaxLength(100);
            b.Property(x => x.Icon).HasMaxLength(80);
            b.HasIndex(x => x.Name).IsUnique();
        });
        model.Entity<StayAmenities>(b =>
        {
            b.ToTable("StayAmenities");
            b.HasKey(x => new { x.StayId, x.AmenityId });
            b.HasOne<Stay>().WithMany().HasForeignKey(x => x.StayId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Amenities>().WithMany().HasForeignKey(x => x.AmenityId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<Favorites>(b =>
        {
            b.ToTable("Favorites");
            b.HasKey(x => new { x.UserId, x.StayId });
            b.Property(x => x.UserId).HasMaxLength(80);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Stay>().WithMany().HasForeignKey(x => x.StayId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<SeasonRates>(b =>
        {
            b.ToTable("SeasonRates", t => t.HasCheckConstraint("CK_SeasonRates", "[StartsOn]<[EndsOn] AND [RateIrr] BETWEEN 1 AND 100000000000000"));
            b.HasKey(x => x.Id);
            b.HasOne<Stay>().WithMany().HasForeignKey(x => x.StayId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Occasion).HasMaxLength(120);
            b.HasIndex(x => new { x.StayId, x.StartsOn, x.EndsOn });
        });
        model.Entity<DailyRates>(b =>
        {
            b.ToTable("DailyRates", t => t.HasCheckConstraint("CK_DailyRates", "[RateIrr] BETWEEN 1 AND 100000000000000"));
            b.HasKey(x => new { x.StayId, x.Night });
            b.HasOne<Stay>().WithMany().HasForeignKey(x => x.StayId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<BookingCharges>(b =>
        {
            b.ToTable("BookingCharges", t => t.HasCheckConstraint("CK_BookingCharges", "[RateIrr]>0"));
            b.HasKey(x => new { x.BookingId, x.Night });
            b.HasOne<Reservation>().WithMany().HasForeignKey(x => x.BookingId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Source).HasMaxLength(24);
        });
        model.Entity<CancellationPolicies>(b =>
        {
            b.ToTable("CancellationPolicies", t => t.HasCheckConstraint("CK_CancellationPolicies", "[Revision]>0"));
            b.HasKey(x => x.Id);
            b.Property(x => x.Name).HasMaxLength(120);
            b.Property(x => x.Terms).HasMaxLength(4000);
            b.HasIndex(x => new { x.Name, x.Revision }).IsUnique();
        });
        model.Entity<CancellationRules>(b =>
        {
            b.ToTable("CancellationRules", t => t.HasCheckConstraint("CK_CancellationRules", "[HoursBefore]>=0 AND [RefundBps] BETWEEN 0 AND 10000"));
            b.HasKey(x => new { x.PolicyId, x.HoursBefore });
            b.HasOne<CancellationPolicies>().WithMany().HasForeignKey(x => x.PolicyId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<Cancellations>(b =>
        {
            b.ToTable("Cancellations", t => t.HasCheckConstraint("CK_Cancellations", "[RefundIrr]>=0"));
            b.HasKey(x => x.Id);
            b.HasOne<Reservation>().WithMany().HasForeignKey(x => x.BookingId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.ActorId).HasMaxLength(80);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.ActorId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Reason).HasMaxLength(500);
            b.HasIndex(x => x.BookingId).IsUnique();
        });
        model.Entity<PaymentReview>(b =>
        {
            b.ToTable("PaymentReviews", t => t.HasCheckConstraint("CK_PaymentReview", "[Revision]>0 AND [State] IN ('open','escalated','closed')"));
            b.HasKey(x=>x.Id);
            b.HasOne<Payments>().WithMany().HasForeignKey(x=>x.PaymentId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.ActorId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.State).HasMaxLength(16);
            b.Property(x=>x.Reason).HasMaxLength(500);
            b.HasIndex(x=>new{x.PaymentId,x.Revision}).IsUnique();
        });
        model.Entity<Payments>().HasIndex(x=>new{x.CreatedUtc,x.Id});
        model.Entity<PaymentTransactions>().HasIndex(x=>new{x.CreatedUtc,x.Id});
        model.Entity<PaymentTransactions>().HasIndex(x=>new{x.PaymentId,x.Kind,x.Status});
        model.Entity<Payments>(b =>
        {
            b.ToTable("Payments", t => t.HasCheckConstraint("CK_Payments", "[AmountIrr]>0 AND [Status] IN ('pending','paid','failed','expired','refunded','partial')"));
            b.HasKey(x => x.Id);
            b.HasOne<Reservation>().WithMany().HasForeignKey(x => x.BookingId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Provider).HasMaxLength(60);
            b.Property(x => x.RequestKey).HasMaxLength(100);
            b.Property(x => x.Status).HasMaxLength(24);
            b.HasIndex(x => x.RequestKey).IsUnique();
            b.HasIndex(x => new { x.BookingId, x.Status });
        });
        model.Entity<PaymentTransactions>(b =>
        {
            b.ToTable("PaymentTransactions", t => t.HasCheckConstraint("CK_PaymentTransactions", "[AmountIrr]>0 AND [Kind] IN ('authorize','capture','void','refund') AND [Status] IN ('pending','success','failed')"));
            b.HasKey(x => x.Id);
            b.HasOne<Payments>().WithMany().HasForeignKey(x => x.PaymentId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Provider).HasMaxLength(60);
            b.Property(x => x.ExternalId).HasMaxLength(160);
            b.Property(x => x.Kind).HasMaxLength(32);
            b.Property(x => x.Status).HasMaxLength(24);
            b.HasIndex(x => new { x.Provider, x.ExternalId }).IsUnique();
            b.HasIndex(x => new { x.PaymentId, x.CreatedUtc });
        });
        model.Entity<ReconciliationRun>(b=>{
            b.ToTable("ReconciliationRuns",t=>t.HasCheckConstraint("CK_ReconciliationRuns",
                "[Version]>0 AND [Revision]>0 AND [State] IN ('open','closed','archived') AND [Source] IN ('gateway','bank','payout')"));
            b.HasKey(x=>x.Id);
            b.Property(x=>x.Source).HasMaxLength(12);
            b.Property(x=>x.Provider).HasMaxLength(60);
            b.Property(x=>x.Fingerprint).HasMaxLength(64);
            b.Property(x=>x.State).HasMaxLength(12);
            b.Property(x=>x.Revision).IsConcurrencyToken();
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.CreatedBy).OnDelete(DeleteBehavior.Restrict);
            b.HasIndex(x=>new{x.Day,x.Source,x.Provider,x.Version}).IsUnique();
            b.HasIndex(x=>new{x.Day,x.Source,x.Provider}).IsUnique().HasFilter("[State]<>'archived'");
            b.HasIndex(x=>new{x.State,x.CreatedUtc});
        });
        model.Entity<ReconciliationLine>(b=>{
            b.ToTable("ReconciliationLines",t=>t.HasCheckConstraint("CK_ReconciliationLines",
                "[Position]>0 AND [State] IN ('matched','open','reviewed','resolved') AND [Issue] IN ('matched','missing','extra','duplicate','amount','kind','ledger') AND ([ReportIrr] IS NOT NULL OR [SystemIrr] IS NOT NULL) AND ([ReportIrr] IS NULL OR [ReportIrr]>0) AND ([SystemIrr] IS NULL OR [SystemIrr]>0)"));
            b.HasKey(x=>x.Id);
            b.HasAlternateKey(x=>new{x.Id,x.RunId});
            b.Property(x=>x.Reference).HasMaxLength(160);
            b.Property(x=>x.ReportKind).HasMaxLength(12);
            b.Property(x=>x.SystemKind).HasMaxLength(12);
            b.Property(x=>x.Issue).HasMaxLength(12);
            b.Property(x=>x.State).HasMaxLength(12);
            b.HasOne<ReconciliationRun>().WithMany().HasForeignKey(x=>x.RunId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<PaymentTransactions>().WithMany().HasForeignKey(x=>x.TransactionId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Settlements>().WithMany().HasForeignKey(x=>x.SettlementId).OnDelete(DeleteBehavior.Restrict);
            b.HasIndex(x=>new{x.RunId,x.Position}).IsUnique();
            b.HasIndex(x=>new{x.RunId,x.State});
        });
        model.Entity<ReconciliationEvent>(b=>{
            b.ToTable("ReconciliationEvents",t=>t.HasCheckConstraint("CK_ReconciliationEvents",
                "[Revision]>0 AND [Action] IN ('import','archive','review','return','resolve','reopen','close')"));
            b.HasKey(x=>x.Id);
            b.HasOne<ReconciliationRun>().WithMany().HasForeignKey(x=>x.RunId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<ReconciliationLine>().WithMany().HasForeignKey(x=>new{x.LineId,x.RunId}).HasPrincipalKey(x=>new{x.Id,x.RunId}).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.ActorId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.Action).HasMaxLength(12);
            b.Property(x=>x.Reason).HasMaxLength(500);
            b.HasIndex(x=>new{x.RunId,x.Revision}).IsUnique();
        });
        model.Entity<RefundDecision>(b =>
        {
            b.ToTable("RefundDecisions",t=>t.HasCheckConstraint("CK_RefundDecisions",
                "[Revision]>0 AND [AmountIrr]>0 AND [Action] IN ('request','review','approve','hold','resume','reject','simulate')"));
            b.HasKey(x=>x.Id);
            b.HasOne<Refunds>().WithMany().HasForeignKey(x=>x.RefundId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.ActorId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.Action).HasMaxLength(16);
            b.Property(x=>x.Reason).HasMaxLength(500);
            b.Property(x=>x.Fingerprint).HasMaxLength(64);
            b.HasIndex(x=>new{x.RefundId,x.Revision}).IsUnique();
        });
        model.Entity<Refunds>(b =>
        {
            b.ToTable("Refunds",t=>t.HasCheckConstraint("CK_RefundStage",
                "[Revision]>=0 AND [Stage] IN ('waiting','reviewed','held','approved','rejected') AND ([Stage]<>'rejected' OR [Status]='failed')"));
            b.Property(x=>x.Stage).HasMaxLength(16).HasDefaultValue("waiting");
            b.Property(x=>x.Revision).HasDefaultValue(0).IsConcurrencyToken();
            b.Property(x=>x.Status).IsConcurrencyToken();
            b.HasIndex(x=>new{x.Stage,x.CreatedUtc});
            b.ToTable("Refunds", t => t.HasCheckConstraint("CK_Refunds", "[AmountIrr]>0 AND [Status] IN ('pending','paid','failed')"));
            b.HasKey(x => x.Id);
            b.HasOne<Payments>().WithMany().HasForeignKey(x => x.PaymentId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Reservation>().WithMany().HasForeignKey(x => x.BookingId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Cancellations>().WithMany().HasForeignKey(x => x.CancellationId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<PaymentTransactions>().WithMany().HasForeignKey(x => x.TransactionId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.RequestKey).HasMaxLength(100);
            b.Property(x => x.Status).HasMaxLength(24);
            b.HasIndex(x => x.RequestKey).IsUnique();
            b.HasIndex(x => x.TransactionId).IsUnique();
            b.HasIndex(x => new { x.Status, x.CreatedUtc });
        });
        model.Entity<WalletRequest>(b =>
        {
            b.ToTable("WalletRequests",t=>t.HasCheckConstraint("CK_WalletRequests",
                "[Revision]>0 AND (([Operation] IN ('freeze','unfreeze') AND [AmountIrr]=0 AND [PlatformId] IS NULL) OR "+
                "([Operation] IN ('credit','debit','reverse') AND [AmountIrr]>0 AND [PlatformId] IS NOT NULL AND [PlatformId]<>[WalletId])) "+
                "AND (([Operation]='reverse' AND [OriginalId] IS NOT NULL) OR ([Operation]<>'reverse' AND [OriginalId] IS NULL)) "+
                "AND (([Status]='pending' AND [DecidedBy] IS NULL AND [DecidedUtc] IS NULL AND [DecisionReason] IS NULL) OR "+
                "([Status] IN ('approved','rejected') AND [DecidedBy] IS NOT NULL AND [DecidedBy]<>[RequestedBy] AND [DecidedUtc] IS NOT NULL AND [DecisionReason] IS NOT NULL) OR "+
                "([Status]='cancelled' AND [DecidedBy] IS NOT NULL AND [DecidedBy]=[RequestedBy] AND [DecidedUtc] IS NOT NULL AND [DecisionReason] IS NOT NULL)) "+
                "AND (([TransferId] IS NOT NULL AND [Status]='approved' AND [AmountIrr]>0) OR ([TransferId] IS NULL AND ([Status]<>'approved' OR [AmountIrr]=0)))"));
            b.HasKey(x=>x.Id);
            b.HasOne<Wallets>().WithMany().HasForeignKey(x=>x.WalletId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Wallets>().WithMany().HasForeignKey(x=>x.PlatformId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<LedgerTransfers>().WithMany().HasForeignKey(x=>x.OriginalId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<LedgerTransfers>().WithMany().HasForeignKey(x=>x.TransferId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.RequestedBy).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.DecidedBy).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.Operation).HasMaxLength(16);
            b.Property(x=>x.Status).HasMaxLength(16).IsConcurrencyToken();
            b.Property(x=>x.Reason).HasMaxLength(500);
            b.Property(x=>x.DecisionReason).HasMaxLength(500);
            b.HasIndex(x=>new{x.WalletId,x.Revision}).IsUnique();
            b.HasIndex(x=>x.WalletId).HasFilter("[Status]='pending'").IsUnique();
            b.HasIndex(x=>x.TransferId).IsUnique().HasFilter("[TransferId] IS NOT NULL");
            b.HasIndex(x=>x.OriginalId).IsUnique().HasFilter("[OriginalId] IS NOT NULL AND [Status]='approved'");
            b.HasIndex(x=>new{x.Status,x.CreatedUtc});
        });
        model.Entity<Wallets>(b =>
        {
            b.Property(x=>x.Frozen).HasDefaultValue(false);
            b.Property(x=>x.Revision).HasDefaultValue(0).IsConcurrencyToken();
            b.ToTable("Wallets", t => t.HasCheckConstraint("CK_Wallets", "[Kind] IN ('guest','host','platform','clearing')"));
            b.HasKey(x => x.Id);
            b.Property(x => x.UserId).HasMaxLength(80);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Code).HasMaxLength(100);
            b.Property(x => x.Kind).HasMaxLength(32);
            b.HasIndex(x => x.Code).IsUnique();
            b.HasIndex(x => new { x.UserId, x.Kind }).IsUnique();
        });
        model.Entity<BankAccounts>(b =>
        {
            b.ToTable("BankAccounts", t => t.HasCheckConstraint("CK_BankAccounts_Default",
                "[IsDefault] = 0 OR ([ArchivedUtc] IS NULL AND [VerifiedUtc] IS NOT NULL)"));
            b.Property(x => x.BankName).HasMaxLength(80);
            b.Property(x => x.Revision).HasDefaultValue(0).IsConcurrencyToken();
            b.Property(x => x.IsDefault).HasDefaultValue(false);
            b.HasIndex(x => x.UserId).IsUnique().HasFilter("[IsDefault] = 1");
            b.HasKey(x => x.Id);
            b.Property(x => x.UserId).HasMaxLength(80);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.ProviderToken).HasMaxLength(200);
            b.Property(x => x.LastFour).HasMaxLength(4);
            b.HasIndex(x => x.ProviderToken).IsUnique();
        });
        model.Entity<CommissionRule>(b =>
        {
            b.ToTable("CommissionRules",t=>t.HasCheckConstraint("CK_CommissionRules",
                "[Revision]>0 AND ([EndsOn] IS NULL OR [EndsOn]>=[StartsOn]) AND [MinIrr]>=0 AND ([MaxIrr] IS NULL OR [MaxIrr]>=[MinIrr]) AND "+
                "(([RateBps] IS NULL AND [MinIrr]=0 AND [MaxIrr] IS NULL) OR ([RateBps] IS NOT NULL AND [RateBps] BETWEEN 0 AND 10000)) AND "+
                "([StayId] IS NULL OR [HostId] IS NOT NULL) AND "+
                "(([Status]='pending' AND [DecidedBy] IS NULL AND [DecidedUtc] IS NULL AND [DecisionReason] IS NULL) OR "+
                "([DecidedUtc] IS NOT NULL AND [DecisionReason] IS NOT NULL AND [DecidedBy] IS NOT NULL AND "+
                "(([Status]='cancelled' AND [DecidedBy]=[RequestedBy]) OR ([Status] IN ('approved','rejected') AND [DecidedBy]<>[RequestedBy]))))"));
            b.HasKey(x=>x.Id);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.HostId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Stay>().WithMany().HasForeignKey(x=>x.StayId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.RequestedBy).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.DecidedBy).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.Status).HasMaxLength(16).IsConcurrencyToken();
            b.Property(x=>x.ScopeKey).HasMaxLength(130);
            b.Property(x=>x.Contract).HasMaxLength(120);
            b.Property(x=>x.Reason).HasMaxLength(500);
            b.Property(x=>x.DecisionReason).HasMaxLength(500);
            b.HasIndex(x=>new{x.ScopeKey,x.Revision}).IsUnique();
            b.HasIndex(x=>x.ScopeKey).IsUnique().HasFilter("[Status]='pending'");
            b.HasIndex(x=>new{x.Status,x.CreatedUtc});
        });
        model.Entity<Commissions>().HasOne<CommissionRule>().WithMany().HasForeignKey(x=>x.RuleId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Commissions>(b =>
        {
            b.ToTable("Commissions", t => t.HasCheckConstraint("CK_Commissions", "[RateBps] BETWEEN 0 AND 10000 AND [AmountIrr]>=0"));
            b.HasKey(x => x.Id);
            b.HasOne<Reservation>().WithMany().HasForeignKey(x => x.BookingId).OnDelete(DeleteBehavior.Restrict);
            b.HasIndex(x => x.BookingId).IsUnique();
        });
        model.Entity<PayoutDecision>(b =>
        {
            b.ToTable("PayoutDecisions",t=>t.HasCheckConstraint("CK_PayoutDecisions",
                "[Revision]>0 AND [AmountIrr]>0 AND [Action] IN ('review','approve','hold','resume','reject')"));
            b.HasKey(x=>x.Id);
            b.HasOne<Settlements>().WithMany().HasForeignKey(x=>x.SettlementId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.ActorId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.Action).HasMaxLength(16);
            b.Property(x=>x.Reason).HasMaxLength(500);
            b.Property(x=>x.Fingerprint).HasMaxLength(64);
            b.Property(x=>x.LastFour).HasMaxLength(4);
            b.HasIndex(x=>new{x.SettlementId,x.Revision}).IsUnique();
        });
        model.Entity<Settlements>(b =>
        {
            b.Property(x=>x.Stage).HasMaxLength(16).HasDefaultValue("waiting");
            b.Property(x=>x.Revision).HasDefaultValue(0).IsConcurrencyToken();
            b.Property(x=>x.Status).IsConcurrencyToken();
            b.ToTable("Settlements",t=>t.HasCheckConstraint("CK_Settlements_Stage",
                "[Revision]>=0 AND [Stage] IN ('waiting','reviewed','held','approved','rejected') AND ([Stage]<>'rejected' OR [Status]='cancelled')"));
            b.HasIndex(x=>new{x.Stage,x.CreatedUtc});
            b.ToTable("Settlements", t => t.HasCheckConstraint("CK_Settlements", "[AmountIrr]>0 AND [Status] IN ('pending','paid','failed','cancelled')"));
            b.HasKey(x => x.Id);
            b.Property(x => x.UserId).HasMaxLength(80);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Wallets>().WithMany().HasForeignKey(x => x.WalletId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<BankAccounts>().WithMany().HasForeignKey(x => x.BankAccountId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.RequestKey).HasMaxLength(100);
            b.Property(x => x.Status).HasMaxLength(24);
            b.HasIndex(x => x.RequestKey).IsUnique();
            b.HasIndex(x => new { x.Status, x.CreatedUtc });
        });
        model.Entity<SettlementItems>(b =>
        {
            b.ToTable("SettlementItems", t => t.HasCheckConstraint("CK_SettlementItems", "[AmountIrr]>0"));
            b.HasKey(x => new { x.SettlementId, x.BookingId });
            b.HasOne<Settlements>().WithMany().HasForeignKey(x => x.SettlementId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Reservation>().WithMany().HasForeignKey(x => x.BookingId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.Released).HasDefaultValue(false);
            b.HasIndex(x => x.BookingId).HasFilter("[Released]=0").IsUnique();
        });
        model.Entity<LedgerTransfers>(b =>
        {
            b.ToTable("LedgerTransfers", t=>t.HasTrigger("TR_LedgerTransfers_AppendOnly"));
            b.ToTable("LedgerTransfers", t => t.HasCheckConstraint("CK_LedgerTransfers", "[DebitId]<>[CreditId] AND [AmountIrr]>0"));
            b.HasKey(x => x.Id);
            b.HasOne<Wallets>().WithMany().HasForeignKey(x => x.DebitId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Wallets>().WithMany().HasForeignKey(x => x.CreditId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<PaymentTransactions>().WithMany().HasForeignKey(x => x.TransactionId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Settlements>().WithMany().HasForeignKey(x => x.SettlementId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Commissions>().WithMany().HasForeignKey(x => x.CommissionId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.RequestKey).HasMaxLength(100);
            b.HasIndex(x => x.RequestKey).IsUnique();
            b.HasIndex(x => new { x.DebitId, x.PostedUtc });
            b.HasIndex(x => new { x.CreditId, x.PostedUtc });
        });
        model.Entity<Campaigns>(b =>
        {
            b.Property(x=>x.Revision).IsConcurrencyToken().HasDefaultValue(0);
            b.Property(x=>x.Suspended).HasDefaultValue(false);
            b.Property(x=>x.OwnerId).HasMaxLength(80);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.OwnerId).OnDelete(DeleteBehavior.Restrict);
            b.ToTable("Campaigns",t=>t.HasCheckConstraint("CK_CampaignBudget","[Revision]>=0 AND ([BudgetIrr] IS NULL OR [BudgetIrr]>0)"));
            b.ToTable("Campaigns", t => t.HasCheckConstraint("CK_Campaigns", "[StartsUtc]<[EndsUtc]"));
            b.HasKey(x => x.Id);
            b.Property(x => x.Name).HasMaxLength(160);
            b.HasIndex(x => new { x.Enabled, x.StartsUtc, x.EndsUtc });
        });
        model.Entity<CampaignStays>(b =>
        {
            b.ToTable("CampaignStays");
            b.HasKey(x => new { x.CampaignId, x.StayId });
            b.HasOne<Campaigns>().WithMany().HasForeignKey(x => x.CampaignId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Stay>().WithMany().HasForeignKey(x => x.StayId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<Discounts>(b =>
        {
            b.Property(x=>x.Enabled).HasDefaultValue(true);
            b.Property(x=>x.MinNights).HasDefaultValue(1);
            b.Property(x=>x.MinIrr).HasDefaultValue(0L);
            b.ToTable("Discounts",t=>t.HasCheckConstraint("CK_DiscountLimits","[MinNights] BETWEEN 1 AND 90 AND [MinIrr]>=0 AND ([CapIrr] IS NULL OR [CapIrr]>0) AND ([PerGuest] IS NULL OR [PerGuest] BETWEEN 1 AND [MaxUses])"));
            b.ToTable("Discounts", t => t.HasCheckConstraint("CK_Discounts", "[MaxUses]>0 AND (([PercentBps] IS NOT NULL AND [PercentBps] BETWEEN 1 AND 10000 AND [FixedIrr] IS NULL) OR ([FixedIrr] IS NOT NULL AND [FixedIrr]>0 AND [PercentBps] IS NULL))"));
            b.HasKey(x => x.Id);
            b.HasOne<Campaigns>().WithMany().HasForeignKey(x => x.CampaignId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Code).HasMaxLength(60);
            b.HasIndex(x => x.Code).IsUnique();
        });
        model.Entity<Redemptions>(b =>
        {
            b.ToTable("Redemptions", t => t.HasCheckConstraint("CK_Redemptions", "[AmountIrr]>0"));
            b.HasKey(x => x.Id);
            b.HasOne<Discounts>().WithMany().HasForeignKey(x => x.DiscountId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Reservation>().WithMany().HasForeignKey(x => x.BookingId).OnDelete(DeleteBehavior.Restrict);
            b.HasIndex(x => x.BookingId).IsUnique();
        });
        model.Entity<Reviews>(b =>
        {
            b.ToTable("Reviews", t => t.HasCheckConstraint("CK_Reviews", "[Rating] BETWEEN 1 AND 5 AND [Status] IN ('pending','published','rejected')"));
            b.HasKey(x => x.Id);
            b.HasOne<Reservation>().WithMany().HasForeignKey(x => x.BookingId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Body).HasMaxLength(2000);
            b.Property(x => x.Status).HasMaxLength(24);
            b.Property(x => x.HostReply).HasMaxLength(2000);
            b.Property(x=>x.Revision).HasDefaultValue(0).IsConcurrencyToken();
            b.Property(x=>x.ReplyStatus).HasMaxLength(24);
            b.Property(x=>x.Issue).HasMaxLength(24);
            b.Property(x=>x.ReplyIssue).HasMaxLength(24);
            b.Property(x=>x.Decision).HasMaxLength(500);
            b.Property(x=>x.ReplyDecision).HasMaxLength(500);
            b.ToTable("Reviews",t=>t.HasCheckConstraint("CK_ReviewModeration",
                "[Revision]>=0 AND ([ReplyStatus] IS NULL OR ([HostReply] IS NOT NULL AND [ReplyStatus] IN ('pending','published','rejected'))) AND ([Issue] IS NULL OR [Issue] IN ('report','appeal','closed')) AND ([ReplyIssue] IS NULL OR [ReplyIssue] IN ('report','appeal','closed'))"));
            b.HasIndex(x=>new{x.ReplyStatus,x.CreatedUtc});
            b.HasIndex(x => x.BookingId).IsUnique();
            b.HasIndex(x => new { x.Status, x.CreatedUtc });
        });
        model.Entity<Conversations>(b =>
        {
            b.ToTable("Conversations");
            b.HasKey(x => x.Id);
            b.HasOne<Reservation>().WithMany().HasForeignKey(x => x.BookingId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Stay>().WithMany().HasForeignKey(x => x.StayId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<Participants>(b =>
        {
            b.ToTable("Participants");
            b.HasKey(x => new { x.ConversationId, x.UserId });
            b.HasOne<Conversations>().WithMany().HasForeignKey(x => x.ConversationId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.UserId).HasMaxLength(80);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<Messages>(b =>
        {
            b.ToTable("Messages");
            b.HasKey(x => x.Id);
            b.HasOne<Conversations>().WithMany().HasForeignKey(x => x.ConversationId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.SenderId).HasMaxLength(80);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.SenderId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Body).HasMaxLength(4000);
            b.HasIndex(x => new { x.ConversationId, x.SentUtc });
        });
        model.Entity<Notifications>(b =>
        {
            b.ToTable("Notifications");
            b.HasKey(x => x.Id);
            b.Property(x => x.UserId).HasMaxLength(80);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Kind).HasMaxLength(60);
            b.Property(x => x.Title).HasMaxLength(160);
            b.Property(x => x.Body).HasMaxLength(2000);
            b.HasIndex(x => new { x.UserId, x.ReadUtc, x.CreatedUtc });
        });
        model.Entity<TicketMessages>(b =>
        {
            b.ToTable("TicketMessages",t=>t.HasCheckConstraint("CK_TicketMessages_Action",
                "[Action] IN ('open','reply','follow','claim','note','transfer','priority','close','reopen')"));
            b.Property(x=>x.Action).HasMaxLength(16).HasDefaultValue("reply");
            b.Property(x=>x.Detail).HasMaxLength(32);
            b.Property(x=>x.Attachment).HasMaxLength(36864);
            b.HasIndex(x=>new{x.TicketId,x.Revision}).IsUnique().HasFilter("[Revision] IS NOT NULL");
            b.HasKey(x => x.Id);
            b.HasOne<Ticket>().WithMany().HasForeignKey(x => x.TicketId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.SenderId).HasMaxLength(80);
            b.HasOne<Users>().WithMany().HasForeignKey(x => x.SenderId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Body).HasMaxLength(4000);
            b.HasIndex(x => new { x.TicketId, x.SentUtc });
        });
        model.Entity<Stay>().HasOne<Users>().WithMany()
            .HasForeignKey(x => x.Owner).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Reservation>().HasOne<Users>().WithMany()
            .HasForeignKey(x => x.Guest).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Ticket>().HasOne<Users>().WithMany()
            .HasForeignKey(x => x.Sender).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Stay>().HasOne<Cities>().WithMany()
            .HasForeignKey(x => x.CityId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Stay>().HasOne<Districts>().WithMany()
            .HasForeignKey(x => new { x.DistrictId, x.CityId }).HasPrincipalKey(x => new { x.Id, x.CityId }).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Stay>().HasOne<CancellationPolicies>().WithMany()
            .HasForeignKey(x => x.PolicyId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Reservation>().HasOne<CancellationPolicies>().WithMany()
            .HasForeignKey(x => x.PolicyId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Messages>().HasOne<Participants>().WithMany()
            .HasForeignKey(x => new { x.ConversationId, x.SenderId }).HasPrincipalKey(x => new { x.ConversationId, x.UserId }).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Refunds>().HasOne<Payments>().WithMany()
            .HasForeignKey(x => new { x.PaymentId, x.BookingId }).HasPrincipalKey(x => new { x.Id, x.BookingId }).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Refunds>().HasOne<Cancellations>().WithMany()
            .HasForeignKey(x => new { x.CancellationId, x.BookingId }).HasPrincipalKey(x => new { x.Id, x.BookingId }).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Refunds>().HasOne<PaymentTransactions>().WithMany()
            .HasForeignKey(x => new { x.TransactionId, x.PaymentId }).HasPrincipalKey(x => new { x.Id, x.PaymentId }).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Settlements>().HasOne<BankAccounts>().WithMany()
            .HasForeignKey(x => new { x.BankAccountId, x.UserId }).HasPrincipalKey(x => new { x.Id, x.UserId }).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Ticket>(b=>{
            b.ToTable("Tickets",t=>t.HasCheckConstraint("CK_Tickets_Workflow",
                "[Revision]>=0 AND [Priority] IN ('normal','high','urgent') AND [Department] IN ('support','booking','finance','technical','listing') AND (([State]='closed' AND [ClosedUtc] IS NOT NULL) OR ([State] IN ('open','active','waiting') AND [ClosedUtc] IS NULL))"));
            b.Property(x=>x.Subject).HasMaxLength(140).HasDefaultValue("");
            b.Property(x=>x.Priority).HasMaxLength(16).HasDefaultValue("normal");
            b.Property(x=>x.Department).HasMaxLength(16).HasDefaultValue("support");
            b.Property(x=>x.State).HasMaxLength(16).HasDefaultValue("open");
            b.Property(x=>x.Revision).HasDefaultValue(0).IsConcurrencyToken();
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.AssigneeId).OnDelete(DeleteBehavior.Restrict);
            b.HasIndex(x=>new{x.Department,x.State,x.UpdatedUtc});
        });
        model.Entity<Ticket>().Property(x => x.Sender).HasMaxLength(80);
        model.Entity<Stay>().Property(x => x.Status).HasMaxLength(24);
        model.Entity<Stay>().HasIndex(x => new { x.Status, x.CityId, x.RateIrr });
        model.Entity<Reservation>().Property(x => x.Status).HasMaxLength(24);
        model.Entity<Reservation>().HasIndex(x => new { x.Status, x.CreatedUtc });
        model.Entity<Reservation>().HasIndex(x => new { x.StayId, x.Arrival, x.Departure });
        model.Entity<Stay>().ToTable(t => t.HasCheckConstraint("CK_Stay", "[Capacity]>0 AND [RateIrr]>0 AND ([DistrictId] IS NULL OR [CityId] IS NOT NULL)"));
        model.Entity<Reservation>().ToTable(t => t.HasCheckConstraint("CK_Booking", "[Arrival]<[Departure] AND [Guests]>0 AND [TotalIrr]>0 AND [Status] IN ('requested','confirmed','cancelled')"));
    }
}
