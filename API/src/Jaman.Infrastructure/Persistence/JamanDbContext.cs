using Jaman.Application.Properties.Commands;
using Jaman.Application.Properties.Queries;
using Jaman.Domain;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext(DbContextOptions<JamanDbContext> options, SmsCapture? smsCapture = null)
    : DbContext(options), IDraftWriter, IDraftReader
{
    private readonly SmsCapture? sms = smsCapture;
    public DbSet<PropertyDraft> PropertyDrafts => Set<PropertyDraft>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        ConfigurePlatform(model);
        model.Entity<SmsSettings>(b => {
            b.Property(x => x.Id).ValueGeneratedNever();
            b.Property(x => x.Revision).IsConcurrencyToken();
        });
        model.Entity<SmsJob>(b => {
            b.Property(x => x.Status).HasMaxLength(20).IsConcurrencyToken();
            b.HasIndex(x => new { x.Status, x.DueUtc });
        });
        model.Entity<TripItinerary>(b=>{
            b.ToTable("TripItineraries",t=>t.HasCheckConstraint("CK_TripItinerary",
                "[Guests] BETWEEN 1 AND 100 AND [Arrival]<[Departure] AND [PriceIrr]>0"));
            b.HasOne<Jaman.Domain.Platform.Users>().WithMany().HasForeignKey(x=>x.GuestId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Stay>().WithMany().HasForeignKey(x=>x.StayId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.GuestId).HasMaxLength(80);
            b.HasIndex(x=>new{x.GuestId,x.CreatedUtc});
        });
        model.Entity<LoyaltyVoucher>(b=>{
            b.ToTable("LoyaltyVouchers",t=>t.HasCheckConstraint("CK_LoyaltyVoucher",
                "[Points]>0 AND ([ReleasedUtc] IS NULL OR [ReleasedUtc]>=[IssuedUtc])"));
            b.HasOne<Jaman.Domain.Platform.Users>().WithMany().HasForeignKey(x=>x.GuestId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Jaman.Domain.Platform.Discounts>().WithMany().HasForeignKey(x=>x.DiscountId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.GuestId).HasMaxLength(80);
            b.Property(x=>x.ReleasedUtc).IsConcurrencyToken();
            b.HasIndex(x=>new{x.GuestId,x.RequestId}).IsUnique();
            b.HasIndex(x=>x.DiscountId).IsUnique();
        });
        model.Entity<PriceAlert>(b=>{
            b.ToTable("PriceAlerts",t=>t.HasCheckConstraint("CK_PriceAlerts",
                "[Guests]>0 AND [Departure]>[Arrival] AND [InitialIrr]>0 AND [LowestNotifiedIrr]>=0 AND [LowestNotifiedIrr]<=[InitialIrr] AND ([CurrentIrr] IS NULL OR [CurrentIrr]>=0) AND ([TargetIrr] IS NULL OR ([TargetIrr]>0 AND [TargetIrr]<[InitialIrr])) AND [Status] IN ('active','paused','expired')"));
            b.HasOne<Stay>().WithMany().HasForeignKey(x=>x.StayId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Jaman.Domain.Platform.Users>().WithMany().HasForeignKey(x=>x.GuestId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.GuestId).HasMaxLength(80);
            b.Property(x=>x.Title).HasMaxLength(256);
            b.Property(x=>x.Status).HasMaxLength(12);
            b.Property(x=>x.DiscountCode).HasMaxLength(60);
            b.Property(x=>x.Revision).IsConcurrencyToken();
            b.HasIndex(x=>new{x.GuestId,x.StayId,x.Arrival,x.Departure,x.Guests}).IsUnique();
            b.HasIndex(x=>new{x.Status,x.CheckedUtc});
        });
        model.Entity<PriceAlertEvent>(b=>{
            b.ToTable("PriceAlertEvents");
            b.HasOne<PriceAlert>().WithMany().HasForeignKey(x=>x.AlertId).OnDelete(DeleteBehavior.Cascade);
            b.Property(x=>x.Kind).HasMaxLength(24);
            b.HasIndex(x=>new{x.AlertId,x.Revision}).IsUnique();
        });
        ConfigureTeams(model);
        ConfigureVisits(model);
        model.Entity<MarketReport>(b=>{
            b.ToTable("MarketReports",t=>t.HasCheckConstraint("CK_MarketReports",
                "[Nights] BETWEEN 1 AND 30 AND [Guests]>0 AND [SampleSize] BETWEEN 1 AND 100 AND [OwnIrr]>0 AND [MedianIrr]>0 AND [Area] IN ('city','district','country')"));
            b.HasOne<Stay>().WithMany().HasForeignKey(x=>x.StayId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Jaman.Domain.Platform.Users>().WithMany().HasForeignKey(x=>x.OwnerId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.Area).HasMaxLength(12);
            b.Property(x=>x.Fingerprint).HasMaxLength(64);
            b.HasIndex(x=>new{x.OwnerId,x.StayId,x.CreatedUtc});
            b.HasIndex(x=>new{x.OwnerId,x.StayId,x.Fingerprint}).IsUnique();
        });
        model.Entity<GuestOtp>(b => {
            b.ToTable("GuestOtps", t => t.HasCheckConstraint("CK_GuestOtps",
                "[Sends] BETWEEN 1 AND 5 AND [Failures] BETWEEN 0 AND 5"));
            b.HasKey(x => x.PhoneKey);
            b.Property(x => x.PhoneKey).HasMaxLength(64);
            b.Property(x => x.Proof).HasMaxLength(64);
            b.HasIndex(x => x.SentUtc);
        });
        ConfigureEnrollment(model);
        ConfigureOwnership(model);
        ConfigurePlans(model);
        ConfigureAi(model);
        ConfigureBackup(model);
        ConfigureMonitoring(model);
        ConfigureIntegrations(model);
        ConfigureBroadcasts(model);
        ConfigureContent(model);
        ConfigureBlog(model);
        ConfigureDisputes(model);
        model.Entity<PropertyDraft>().Property(x => x.Title).HasMaxLength(150);
        model.Entity<Stay>().Property(x => x.Version).IsConcurrencyToken();
        model.Entity<Stay>().Property(x => x.Owner).HasMaxLength(80);
        model.Entity<Stay>().HasIndex(x => x.Owner);
        model.Entity<Stay>().Property(x=>x.HouseRules).HasConversion(
            rules=>System.Text.Json.JsonSerializer.Serialize(rules,(System.Text.Json.JsonSerializerOptions?)null),
            json=>System.Text.Json.JsonSerializer.Deserialize<HouseRules>(json,(System.Text.Json.JsonSerializerOptions?)null));
        model.Entity<Reservation>().Property(x => x.Status).IsConcurrencyToken();
        model.Entity<Reservation>().Property(x => x.Guest).HasMaxLength(80);
        model.Entity<Reservation>().HasIndex(x => x.Guest);
        model.Entity<Reservation>().Property(x => x.RequestKey).HasMaxLength(80);
        model.Entity<Reservation>().HasIndex(x => new { x.Guest, x.RequestKey }).IsUnique().HasFilter("[RequestKey] IS NOT NULL");
        model.Entity<Reservation>().HasIndex(x => x.CreatedUtc);
        var audit = model.Entity<AuditEntry>();
        audit.ToTable("AuditEntry", t => t.HasTrigger("TR_AuditEntry_AppendOnly"));
        audit.Property(x=>x.ActorRole).HasMaxLength(16);
        audit.Property(x=>x.ActorName).HasMaxLength(160);
        audit.Property(x=>x.Target).HasMaxLength(160);
        audit.Property(x=>x.RequestId).HasMaxLength(100);
        audit.HasIndex(x=>new{x.ActorRole,x.AtUtc,x.Id});
        audit.HasIndex(x=>new{x.ActorId,x.AtUtc});
        audit.HasIndex(x=>x.RequestId);
        model.Entity<AuditEntry>().HasIndex(x => new { x.ResourceId, x.AtUtc });
        model.Entity<AuditEntry>().Property(x => x.ActorId).HasMaxLength(80);
        model.Entity<AuditEntry>().Property(x => x.Action).HasMaxLength(64);
        model.Entity<AuditEntry>().Property(x => x.Reason).HasMaxLength(500);
        model.Entity<Reservation>().HasOne<Stay>().WithMany().HasForeignKey(x => x.StayId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<NightLimit>(b =>
        {
            b.ToTable("NightLimits", t => t.HasCheckConstraint("CK_NightLimits",
                "([Capacity] IS NULL OR [Capacity] BETWEEN 1 AND 100) AND ([Capacity] IS NOT NULL OR [BlockReason] IS NOT NULL)"));
            b.HasKey(x => new { x.StayId, x.Night });
            b.HasOne<Stay>().WithMany().HasForeignKey(x => x.StayId);
            b.Property(x => x.BlockReason).HasMaxLength(200);
            b.Property(x => x.Revision).IsConcurrencyToken();
        });
        model.Entity<OccupiedNight>().HasKey(x => new { x.StayId, x.Night });
        model.Entity<OccupiedNight>().HasOne<Reservation>().WithMany().HasForeignKey(x => new { x.ReservationId, x.StayId })
            .HasPrincipalKey(x => new { x.Id, x.StayId });
        model.Entity<Ticket>().Property(x => x.Reply).IsConcurrencyToken();
    }

    public async Task AddAsync(PropertyDraft draft, CancellationToken token)
    {
        PropertyDrafts.Add(draft);
        await SaveChangesAsync(token);
    }

    public Task<DraftDetails?> FindAsync(Guid id, CancellationToken token)
        => PropertyDrafts.AsNoTracking().Where(x => x.Id == id)
            .Select(x => new DraftDetails(x.Id, x.Title)).SingleOrDefaultAsync(token);
}
