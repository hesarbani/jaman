using Microsoft.EntityFrameworkCore;
using Microsoft.Data.SqlClient;
using Jaman.Domain;
using Jaman.Application.Stays;

namespace Jaman.Infrastructure.Persistence;

public sealed partial class JamanDbContext:IIntegrationStore
{
    public Task<Integration[]> Connections(CancellationToken ct)=>Set<Integration>().ToArrayAsync(ct);
    public Task<IntegrationEvent[]> IntegrationHistory(string service,string mode,CancellationToken ct)=>
        Set<IntegrationEvent>().AsNoTracking().Where(e=>e.Service==service&&e.Mode==mode)
            .OrderByDescending(e=>e.Revision).Take(100).ToArrayAsync(ct);
    public async Task RecordIntegration(Integration state,IntegrationEvent entry,CancellationToken ct)
    {
        if(state.Revision==1)Add(state);
        Add(entry);
        if(entry.ActorId!=null)Add(new AuditEntry(Guid.NewGuid(),entry.ActorId,"integration."+entry.Action,
            entry.Id,entry.AtUtc,entry.Reason){Revision=entry.Revision,Target=entry.Service+"/"+entry.Mode});
        try{await SaveChangesAsync(ct);}
        catch(Exception e) when(e is DbUpdateConcurrencyException||e.GetBaseException() is SqlException{Number:2601 or 2627 or 1205}||
            Database.ProviderName=="Microsoft.EntityFrameworkCore.Sqlite"&&e.GetBaseException().Message.Contains("UNIQUE constraint"))
        {throw new RequestError("وضعیت سرویس هم‌زمان تغییر کرده است. صفحه را تازه کنید",409);}
    }
}
