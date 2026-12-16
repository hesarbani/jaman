using Microsoft.EntityFrameworkCore;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext
{
    static void ConfigureMonitoring(ModelBuilder model)
    {
        model.Entity<MonitoringIncident>(b=>{
            b.ToTable("MonitoringIncidents",t=>t.HasCheckConstraint("CK_Monitoring_State",
                "[Revision]>0 AND ([ResolvedUtc] IS NULL OR [ResolvedUtc]>=[OpenedUtc]) AND "+
                "(([AcknowledgedUtc] IS NULL AND [ActorId] IS NULL AND [Note] IS NULL) OR "+
                "([AcknowledgedUtc] IS NOT NULL AND [AcknowledgedUtc]>=[OpenedUtc] AND [ActorId] IS NOT NULL AND [Note] IS NOT NULL))"));
            b.Property(x=>x.Code).HasMaxLength(80);
            b.Property(x=>x.Note).HasMaxLength(500);
            b.Property(x=>x.Revision).IsConcurrencyToken();
            b.HasIndex(x=>x.Code).IsUnique().HasFilter("[ResolvedUtc] IS NULL");
            b.HasIndex(x=>x.ResolvedUtc);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.ActorId).OnDelete(DeleteBehavior.Restrict);
        });
    }
}
