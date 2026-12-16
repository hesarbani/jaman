using Microsoft.EntityFrameworkCore;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext
{
    static void ConfigureBroadcasts(ModelBuilder model)
    {
        model.Entity<Broadcast>(b=>{
            b.ToTable("Broadcasts",t=>t.HasCheckConstraint("CK_Broadcast",
                "[Revision]>0 AND [Audience] IN ('all','guest','host','booked','listed') AND [Template] IN ('general.v1','service.v1','offer.v1') AND [State] IN ('draft','scheduled','sent','cancelled') AND ([State]<>'scheduled' OR [ScheduledUtc] IS NOT NULL) AND (([State]='sent' AND [SentUtc] IS NOT NULL) OR ([State]<>'sent' AND [SentUtc] IS NULL))"));
            b.HasKey(x=>x.Id);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.ActorId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.Title).HasMaxLength(120);
            b.Property(x=>x.Body).HasMaxLength(1500);
            b.Property(x=>x.State).HasMaxLength(16);
            b.Property(x=>x.Audience).HasMaxLength(16);
            b.Property(x=>x.Template).HasMaxLength(24);
            b.Property(x=>x.Revision).IsConcurrencyToken();
            b.HasIndex(x=>new{x.State,x.ScheduledUtc});
        });
        model.Entity<BroadcastRecipient>(b=>{
            b.ToTable("BroadcastRecipients");
            b.HasKey(x=>new{x.BroadcastId,x.UserId});
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.UserId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Broadcast>().WithMany().HasForeignKey(x=>x.BroadcastId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Notifications>().WithMany().HasForeignKey(x=>x.NotificationId).OnDelete(DeleteBehavior.Restrict);
            b.HasIndex(x=>x.NotificationId).IsUnique().HasFilter("[NotificationId] IS NOT NULL");
        });
        model.Entity<NotificationPreference>(b=>{
            b.ToTable("NotificationPreferences");
            b.HasKey(x=>x.UserId);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.UserId).OnDelete(DeleteBehavior.Restrict);
        });
    }
}
