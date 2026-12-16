using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext : IAdminRoleStore
{
    static readonly string[] Templates = RolePolicy.Templates.Select(r=>r.Id).ToArray();
    public async Task SeedRoles()
    {
        foreach (var (id,name) in RolePolicy.Catalog)
            if (await Set<Permissions>().FindAsync(id)==null) Add(new Permissions{Id=id,Name=name});
        foreach (var role in RolePolicy.Templates)
        {
            if (await Set<Roles>().FindAsync(role.Id)!=null) continue;
            Add(new Roles{Id=role.Id,Name=role.Name});
            foreach (var key in role.Permissions) Add(new RolePermissions{RoleId=role.Id,PermissionId=key});
        }
    }

    public Task<string[]> Grants(string id,CancellationToken ct) =>
        (from u in Set<UserRoles>() join p in Set<RolePermissions>() on u.RoleId equals p.RoleId
         where u.UserId==id && (Templates.Contains(u.RoleId)||u.RoleId.StartsWith("custom-"))
         select p.PermissionId).Distinct().ToArrayAsync(ct);

    public async Task<RoleState> Snapshot(CancellationToken ct)
    {
        var revision=await Set<RoleChange>().MaxAsync(x=>(int?)x.Revision,ct)??0;
        var roles=await Set<Roles>().AsNoTracking().Where(r=>Templates.Contains(r.Id)||r.Id.StartsWith("custom-"))
            .OrderBy(x=>x.Name).ToArrayAsync(ct);
        var permissions=await Set<RolePermissions>().AsNoTracking().ToArrayAsync(ct);
        var users=await Set<UserRoles>().AsNoTracking().Where(r=>r.RoleId=="admin"||Templates.Contains(r.RoleId)||r.RoleId.StartsWith("custom-")).ToArrayAsync(ct);
        return new(revision,roles.Select(r=>new RoleView(r.Id,r.Name,
            permissions.Where(p=>p.RoleId==r.Id).Select(p=>p.PermissionId).Order().ToArray(),
            users.Where(u=>u.RoleId==r.Id).Select(u=>u.UserId).Order().ToArray())).ToArray(),
            users.Where(u=>u.RoleId=="admin").Select(u=>u.UserId).ToArray());
    }
    public Task<RoleChange[]> History(CancellationToken ct)=>Set<RoleChange>().AsNoTracking()
        .OrderByDescending(x=>x.Revision).Take(50).ToArrayAsync(ct);

    public async Task Save(RoleChange log,RoleView? before,RoleView? after,CancellationToken ct)
    {
        var id=log.RoleId;
        await using var tx=await Database.BeginTransactionAsync(ct);
        try
        {
            // Reserve the expected global revision before modifying any join rows.
            Add(log);
            await SaveChangesAsync(ct);
            if (before==null) Add(new Roles{Id=id,Name=after!.Name});
            else if(after==null) Remove(new Roles{Id=id,Name=before.Name});
            else if(after.Name!=before.Name) Update(new Roles{Id=id,Name=after.Name});
            string[] oldKeys=before?.Permissions??[], keys=after?.Permissions??[];
            string[] oldUsers=before?.Members??[], users=after?.Members??[];
            foreach(var key in oldKeys.Except(keys)) Remove(new RolePermissions{RoleId=id,PermissionId=key});
            foreach(var key in keys.Except(oldKeys)) Add(new RolePermissions{RoleId=id,PermissionId=key});
            foreach(var u in oldUsers.Except(users)) Remove(new UserRoles{RoleId=id,UserId=u});
            foreach(var u in users.Except(oldUsers)) Add(new UserRoles{RoleId=id,UserId=u});
            Add(new AuditEntry(Guid.NewGuid(),log.ActorId,"role."+log.Operation,Guid.Empty,log.AtUtc,log.Reason) { Target=log.RoleId, Revision=log.Revision });
            await SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch(DbUpdateException e) when (e is DbUpdateConcurrencyException ||
            e.InnerException is SqlException { Number:2601 or 2627 } ||
            e.InnerException?.Message.Contains("UNIQUE constraint failed")==true)
        { throw new RequestError("فهرست نقش‌ها تغییر کرده است. صفحه را تازه کنید.",409); }
    }
}
