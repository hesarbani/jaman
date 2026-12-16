using Microsoft.EntityFrameworkCore;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext
{
    static void ConfigureBackup(ModelBuilder model)
    {
        model.Entity<BackupJob>(b=>{
            b.ToTable("BackupJobs",t=>t.HasCheckConstraint("CK_BackupJobs_State","[Kind] IN ('full','test','restore') AND (([Kind]='full' AND [SourceId] IS NULL) OR ([Kind]<>'full' AND [SourceId] IS NOT NULL)) AND (([State] IN ('queued','running') AND [Active] IS NOT NULL AND [Active]=1) OR ([State] IN ('prepared','done','failed') AND [Active] IS NULL)) AND ([State]<>'done' OR ([FinishedUtc] IS NOT NULL AND [SetId] IS NOT NULL AND [Bytes]>0 AND [Bytes] IS NOT NULL))"));
            b.Property(x=>x.Kind).HasMaxLength(10);
            b.Property(x=>x.State).HasMaxLength(12).IsConcurrencyToken();
            b.Property(x=>x.Reason).HasMaxLength(500);
            b.Property(x=>x.Target).HasMaxLength(80);
            b.Property(x=>x.Failure).HasMaxLength(40);
            b.HasIndex(x=>x.Active).IsUnique().HasFilter("[Active] IS NOT NULL");
            b.HasIndex(x=>x.CreatedUtc);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.ActorId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<BackupJob>().WithMany().HasForeignKey(x=>x.SourceId).OnDelete(DeleteBehavior.Restrict);
        });
    }
}
