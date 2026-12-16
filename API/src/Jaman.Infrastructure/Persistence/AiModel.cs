using Microsoft.EntityFrameworkCore;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext
{
    static void ConfigureAi(ModelBuilder model)
    {
        model.Entity<AiPolicy>(b=>{
            b.ToTable("AiPolicies",t=>t.HasCheckConstraint("CK_AiPolicy","[DailyLimit] BETWEEN 1 AND 10000 AND [Budget] BETWEEN 0 AND 1000000000 AND [TimeoutMs] BETWEEN 500 AND 10000 AND [Revision]>0 AND [Feature] IN ('trip','price','ticket','risk')"));
            b.HasKey(x=>x.Feature);
            b.Property(x=>x.Feature).HasMaxLength(16);
            b.Property(x=>x.Model).HasMaxLength(64);
            b.Property(x=>x.Stamp).HasMaxLength(64);
            b.Property(x=>x.Version).IsConcurrencyToken();
        });
        model.Entity<AiRun>(b=>{
            b.ToTable("AiRuns",t=>t.HasCheckConstraint("CK_AiRun","[Cost]>=0 AND [Status] IN ('pending','ok','local','timeout','invalid','limited','network','provider') AND (([Decision] IS NULL AND [ReviewerId] IS NULL AND [ReviewedUtc] IS NULL AND [Score] IS NULL) OR ([Decision] IS NOT NULL AND [Decision] IN ('approve','reject') AND [ReviewerId] IS NOT NULL AND [ReviewedUtc] IS NOT NULL AND [Score] IS NOT NULL AND [Score] BETWEEN 1 AND 5 AND [Status] IN ('ok','local')))"));
            b.Property(x=>x.Status).HasMaxLength(16).IsConcurrencyToken();
            b.Property(x=>x.Model).HasMaxLength(100);
            b.Property(x=>x.Scenario).HasMaxLength(500);
            b.Property(x=>x.Result).HasMaxLength(1000);
            b.Property(x=>x.Decision).HasMaxLength(12).IsConcurrencyToken();
            b.Property(x=>x.Note).HasMaxLength(500);
            b.HasOne<AiPolicy>().WithMany().HasForeignKey(x=>x.Feature).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.ActorId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.ReviewerId).OnDelete(DeleteBehavior.Restrict);
            b.HasIndex(x=>new{x.Feature,x.AtUtc});
            b.HasIndex(x=>x.AtUtc);
        });
    }
}
