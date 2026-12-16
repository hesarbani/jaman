using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext
{
    static void ConfigureDisputes(ModelBuilder model)
    {
        model.Entity<Dispute>(b=>{
            b.ToTable("Disputes",t=>t.HasCheckConstraint("CK_Disputes",
                "[Revision]>0 AND [Priority] IN ('normal','high','urgent') AND [State] IN ('open','review','guest','host','finance','resolved','appeal') AND (([State]='resolved' AND [ClosedUtc] IS NOT NULL) OR ([State]<>'resolved' AND [ClosedUtc] IS NULL)) AND ([AmountIrr] IS NULL OR [AmountIrr]>0) AND [OpenedBy] IN ([GuestId],[HostId])"));
            b.HasKey(x=>x.Id);
            b.HasOne<Reservation>().WithMany().HasForeignKey(x=>x.BookingId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.GuestId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.HostId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.AssigneeId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.OpenedBy).HasMaxLength(80);
            b.Property(x=>x.Subject).HasMaxLength(140);
            b.Property(x=>x.Category).HasMaxLength(24);
            b.Property(x=>x.State).HasMaxLength(16);
            b.Property(x=>x.Outcome).HasMaxLength(24);
            b.Property(x=>x.Priority).HasMaxLength(12);
            b.Property(x=>x.Revision).IsConcurrencyToken();
            b.HasIndex(x=>new{x.BookingId,x.Category}).IsUnique();
            b.HasIndex(x=>new{x.State,x.DueUtc});
            b.HasIndex(x=>new{x.GuestId,x.UpdatedUtc});
            b.HasIndex(x=>new{x.HostId,x.UpdatedUtc});
        });
        model.Entity<DisputeEvent>(b=>{
            b.ToTable("DisputeEvents",t=>t.HasCheckConstraint("CK_DisputeEvents",
                "[Revision]>0 AND [Role] IN ('guest','host','admin') AND (([Evidence] IS NULL AND [Digest] IS NULL) OR ([Evidence] IS NOT NULL AND [Digest] IS NOT NULL))"));
            b.HasKey(x=>x.Id);
            b.HasOne<Dispute>().WithMany().HasForeignKey(x=>x.DisputeId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.ActorId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.Role).HasMaxLength(16);
            b.Property(x=>x.Action).HasMaxLength(24);
            b.Property(x=>x.Body).HasMaxLength(2000);
            b.Property(x=>x.State).HasMaxLength(16);
            b.Property(x=>x.Outcome).HasMaxLength(24);
            b.Property(x=>x.Reference).HasMaxLength(100);
            b.Property(x=>x.Digest).HasMaxLength(64);
            b.Property(x=>x.Evidence).HasMaxLength(36864);
            b.HasIndex(x=>new{x.DisputeId,x.Revision}).IsUnique();
        });
    }
}
