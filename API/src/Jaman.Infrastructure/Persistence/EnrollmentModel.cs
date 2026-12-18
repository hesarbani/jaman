using Microsoft.EntityFrameworkCore;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Infrastructure.Persistence;
public sealed partial class JamanDbContext
{
    static void ConfigureEnrollment(ModelBuilder model)
    {
        model.Entity<HostEnrollment>(b=>{
            b.Property(x=>x.PanelPasswordHash).HasMaxLength(64).IsUnicode(false);
            b.ToTable("HostEnrollments",t=>t.HasCheckConstraint("CK_HostEnrollment","[Revision]>=0"));
            b.HasKey(x=>x.UserId);
            b.HasOne<HostProfiles>().WithOne().HasForeignKey<HostEnrollment>(x=>x.UserId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.Revision).IsConcurrencyToken();
            b.Property(x=>x.VerifiedNationalHash).HasMaxLength(64);
            b.HasIndex(x=>x.VerifiedNationalHash).IsUnique().HasFilter("[VerifiedNationalHash] IS NOT NULL");
        });
        model.Entity<HostEvidence>(b=>{
            b.ToTable("HostEvidence");
            b.HasKey(x=>x.DocumentId);
            b.HasOne<IdentityDocuments>().WithOne().HasForeignKey<HostEvidence>(x=>x.DocumentId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.TermsVersion).HasMaxLength(32);
        });
        model.Entity<VerificationRequests>().Property(x=>x.Status).IsConcurrencyToken();
        model.Entity<VerificationRequests>().HasIndex(x=>new{x.UserId,x.SubmittedUtc});
    }
}
