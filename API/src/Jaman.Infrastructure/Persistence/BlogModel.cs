using Microsoft.EntityFrameworkCore;
using Jaman.Domain;
using Jaman.Domain.Platform;

namespace Jaman.Infrastructure.Persistence;
public sealed partial class JamanDbContext
{
    static void ConfigureBlog(ModelBuilder model)
    {
        model.Entity<BlogCategory>(b=>{
            b.ToTable("BlogCategories",t=>t.HasCheckConstraint("CK_BlogCategories","[Revision]>0 AND [ParentId]<>[Id]"));
            b.HasKey(x=>x.Id);
            b.HasOne<BlogCategory>().WithMany().HasForeignKey(x=>x.ParentId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x=>x.Name).HasMaxLength(100);
            b.Property(x=>x.Description).HasMaxLength(500);
            b.Property(x=>x.Slug).HasMaxLength(120);
            b.Property(x=>x.Revision).IsConcurrencyToken();
            b.HasIndex(x=>x.Slug).IsUnique();
        });
        model.Entity<BlogEntry>(b=>{
            b.ToTable("BlogEntries",t=>t.HasCheckConstraint("CK_BlogEntries","[Revision]>0 AND [Kind] IN ('post','page')"));
            b.HasKey(x=>x.Id);
            b.Property(x=>x.Kind).HasMaxLength(8);
            b.Property(x=>x.Slug).HasMaxLength(120);
            b.HasIndex(x=>new{x.Kind,x.Slug}).IsUnique();
            b.Property(x=>x.Revision).IsConcurrencyToken();
        });
        model.Entity<BlogRevision>(b=>{
            b.ToTable("BlogRevisions",t=>t.HasCheckConstraint("CK_BlogRevisions","[Revision]>0 AND [Action] IN ('draft','publish','trash','restore')"));
            b.HasKey(x=>new{x.EntryId,x.Revision});
            b.HasOne<BlogEntry>().WithMany().HasForeignKey(x=>x.EntryId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<BlogCategory>().WithMany().HasForeignKey(x=>x.CategoryId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Users>().WithMany().HasForeignKey(x=>x.ActorId).OnDelete(DeleteBehavior.Restrict);
            b.HasIndex(x=>new{x.Action,x.PublishUtc,x.EntryId});
            b.Property(x=>x.Reason).HasMaxLength(500);
            b.Property(x=>x.Action).HasMaxLength(12);
            b.Property(x=>x.Title).HasMaxLength(180);
            b.Property(x=>x.Author).HasMaxLength(100);
            b.Property(x=>x.Tags).HasMaxLength(500);
            b.Property(x=>x.Excerpt).HasMaxLength(500);
        });
    }
}
