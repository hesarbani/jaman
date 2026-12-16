using Microsoft.EntityFrameworkCore;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext
{
    static void ConfigureIntegrations(ModelBuilder model)
    {
        model.Entity<Integration>(b=>{
            b.ToTable("Integrations",t=>t.HasCheckConstraint("CK_Integration",
                "[Mode] IN ('sandbox','production') AND [Service] IN ('sms','payment','map','storage','push','email') AND [Slot] IN ('A','B') AND [Revision]>0 AND [Failures]>=0 AND [TimeoutSeconds] BETWEEN 1 AND 15 AND [IntervalMinutes] BETWEEN 5 AND 1440"));
            b.HasKey(x=>new{x.Service,x.Mode});
            b.Property(x=>x.Service).HasMaxLength(16);
            b.Property(x=>x.Mode).HasMaxLength(16);
            b.Property(x=>x.Slot).HasMaxLength(1);
            b.Property(x=>x.Result).HasMaxLength(24);
            b.Property(x=>x.ConfigStamp).HasMaxLength(64);
            b.Property(x=>x.Revision).IsConcurrencyToken();
        });
        model.Entity<IntegrationEvent>(b=>{
            b.ToTable("IntegrationEvents");
            b.HasKey(x=>x.Id);
            b.HasOne<Integration>().WithMany().HasForeignKey(x=>new{x.Service,x.Mode}).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.ActorId).OnDelete(DeleteBehavior.Restrict);
            b.HasIndex(x=>new{x.Service,x.Mode,x.Revision}).IsUnique();
            b.Property(x=>x.Slot).HasMaxLength(1);
            b.Property(x=>x.Action).HasMaxLength(24);
            b.Property(x=>x.Result).HasMaxLength(24);
            b.Property(x=>x.Reason).HasMaxLength(500);
        });
    }
}
