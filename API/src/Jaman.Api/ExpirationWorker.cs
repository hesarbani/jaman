using Jaman.Application.Stays;
using Jaman.Infrastructure.Persistence;
using Jaman.Domain;
using Microsoft.EntityFrameworkCore;

public sealed class ExpirationWorker(SystemMetrics metrics,IServiceScopeFactory scopes, TimeProvider time, RequestPolicy policy,
    ILogger<ExpirationWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1), time);
        do
        {
            try
            {
                while (await ExpireBatch(ct) == 100) ct.ThrowIfCancellationRequested();
                metrics.Beat("expiration",true);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { return; }
            catch (DbUpdateConcurrencyException) { logger.LogInformation("Concurrent decision; retry on next pass"); }
            catch (Exception e) {metrics.Beat("expiration",false); logger.LogError(e, "Reservation expiration failed"); }
        } while (await timer.WaitForNextTickAsync(ct));
    }

    async Task<int> ExpireBatch(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<JamanDbContext>();
        var now = time.GetUtcNow().UtcDateTime;
        var cutoff = now - policy.Timeout;
        var today = scope.ServiceProvider.GetRequiredService<WorkspaceHandler>().Today;
        var pending = await db.Bookings.Where(b => b.Status == "requested" && (b.CreatedUtc <= cutoff || b.Arrival < today))
            .OrderBy(b => b.CreatedUtc).ThenBy(b => b.Id).Take(100).ToListAsync(ct);
        if (pending.Count == 0) return 0;
        var ids = pending.Select(b => b.Id).ToArray();
        db.Nights.RemoveRange(await db.Nights.Where(n => ids.Contains(n.ReservationId)).ToListAsync(ct));
        foreach (var b in pending)
        {
            b.Status = "cancelled";
            b.Reason = "مهلت پاسخ مالک به پایان رسید";
            db.Add(new Jaman.Domain.Platform.Cancellations { BookingId = b.Id, Reason = b.Reason, CreatedUtc = now });
            db.Add(new AuditEntry(Guid.NewGuid(), "system", "booking.expired", b.Id, now, b.Reason));
        }
        // EF atomically saves all rows and verifies that the status is still requested.
        await db.SaveChangesAsync(ct);
        return pending.Count;
    }
}
