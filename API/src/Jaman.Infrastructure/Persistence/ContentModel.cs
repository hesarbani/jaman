using Microsoft.EntityFrameworkCore;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext
{
    static void ConfigureContent(ModelBuilder model)
    {
        model.Entity<ContentVersion>(b=>{
            b.ToTable("ContentVersions",t=>t.HasCheckConstraint("CK_ContentVersions",
                "[Revision]>0 AND [Position] BETWEEN 0 AND 999 AND [Kind] IN ('hero','banner','notice','article','faq') AND [Slot] IN ('home','search','support','footerIntro','footerTravel','footerHelp','footerAbout','footerCity','footerSocial','footerApp','footerContact') AND [Action] IN ('draft','publish','archive','restore') AND ([EndUtc] IS NULL OR [StartUtc] IS NULL OR [EndUtc]>[StartUtc])"));
            b.HasKey(x=>new{x.ContentId,x.Revision});
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.ActorId).OnDelete(DeleteBehavior.Restrict);
            b.HasIndex(x=>new{x.Slot,x.Action,x.StartUtc,x.Position});
            b.Property(x=>x.Action).HasMaxLength(16);
            b.Property(x=>x.Reason).HasMaxLength(500);
            b.Property(x=>x.Kind).HasMaxLength(16);
            b.Property(x=>x.Slot).HasMaxLength(16);
            b.Property(x=>x.Title).HasMaxLength(120);
            b.Property(x=>x.Body).HasMaxLength(6000);
            b.Property(x=>x.Alt).HasMaxLength(160);
            b.Property(x=>x.Image).HasMaxLength(36864);
            b.Property(x=>x.Label).HasMaxLength(40);
            b.Property(x=>x.Link).HasMaxLength(200);
        });
    }
}
