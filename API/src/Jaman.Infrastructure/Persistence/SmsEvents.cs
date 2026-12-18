using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Microsoft.EntityFrameworkCore;
using System.Text.Json;
using System.Globalization;

namespace Jaman.Infrastructure.Persistence;

public sealed record SmsCapture(int ResponseMinutes, string[] Admins, long? LargePayoutIrr, int? PayoutDays=null);

public sealed partial class JamanDbContext
{
    readonly List<(Reservation Booking,string Owner,bool Review)> pendingPayments = [];

    static string LocalDate(DateOnly day)
    {
        var p = new PersianCalendar();
        var d = day.ToDateTime(TimeOnly.MinValue);
        return FormattableString.Invariant($"{p.GetYear(d):0000}/{p.GetMonth(d):00}/{p.GetDayOfMonth(d):00}");
    }

    // Add jobs in the transaction of the business operation. Never contact SMS providers here.
    async Task CaptureMessages(SmsCapture policy,CancellationToken ct)
    {
        var changes = ChangeTracker.Entries().Where(e => (e.State is EntityState.Added or EntityState.Modified || e.State==EntityState.Deleted && e.Entity is UserRoles) &&
            e.Entity is Reservation or Stay or Notifications or Ticket or TicketMessages or Dispute or Reviews or
                BackupJob or BookingVisit or FraudCase or HostTeam or LedgerTransfers or Users or PriceAlertEvent or UserRoles or MonitoringIncident or Sessions or Settlements or AuditEntry {Action:"payment.failed"}).ToArray();
        if (changes.Length == 0 && pendingPayments.Count == 0) return;
        var settings = await Set<SmsSettings>().AsNoTracking().SingleOrDefaultAsync(ct);
        var enabled = JsonSerializer.Deserialize<HashSet<string>>(settings?.Enabled ?? "[]")!;
        var now = DateTime.UtcNow;
        void Queue(string code,string? user,Guid id,DateTime? due=null,Reservation? dates=null)
        {
            if (user == null || !enabled.Contains(code) || due < now ||
                Set<SmsJob>().Local.Any(j=>j.Code==code && j.Reference==id && j.Recipient==user)) return;
            Add(new SmsJob { Code=code,Recipient=user,Reference=id,Token=id.ToString("N")[..8],DueUtc=due??now,
                Second=dates==null?null:LocalDate(dates.Arrival),Third=dates==null?null:LocalDate(dates.Departure) });
        }
        var admin = settings?.OperatorId;
        var roleEvent = Guid.NewGuid();
        foreach (var (b,owner,review) in pendingPayments)
        {
            if (review) Queue("FinancialAlert",admin,b.Id);
            else
            {
                Queue("BookingConfirmed",b.Guest,b.Id,dates:b);
                Queue("HostBookingPaid",owner,b.Id);
                Queue("ArrivalReminder",b.Guest,b.Id,b.Arrival.AddDays(-1).ToDateTime(new TimeOnly(8,30),DateTimeKind.Utc));
            }
        }
        pendingPayments.Clear();
        if (enabled.Count==0) return;
        foreach (var e in changes)
        {
            bool added = e.State==EntityState.Added;
            bool Changed(string field) => added || e.Property(field).IsModified && !Equals(e.Property(field).OriginalValue,e.Property(field).CurrentValue);
            switch (e.Entity)
            {
                case Reservation b when Changed("Status"):
                    var owner = await Stays.Where(s=>s.Id==b.StayId).Select(s=>s.Owner).SingleOrDefaultAsync(ct);
                    if (b.Status=="requested")
                    {
                        Queue("BookingRequest",b.Guest,b.Id);
                        Queue("HostNewBooking",owner,b.Id,dates:b);
                        Queue("HostBookingReminder",owner,b.Id,b.CreatedUtc.AddMinutes(policy.ResponseMinutes/2.0));
                    }
                    if (b.Status=="confirmed")
                    {
                        Queue("BookingApproved",b.Guest,b.Id);
                        Queue("PaymentReminder",b.Guest,b.Id,now.AddMinutes(15));
                    }
                    if (b.Status=="cancelled")
                    {
                        var expired = Set<AuditEntry>().Local.Any(a=>a.ResourceId==b.Id && a.Action=="booking.expired");
                        var rejected = (string?)e.Property("Status").OriginalValue=="requested" &&
                            Set<Cancellations>().Local.Any(c=>c.BookingId==b.Id && c.ActorId==owner);
                        Queue(expired?"BookingExpired":rejected?"BookingRejected":"BookingCancelled",b.Guest,b.Id);
                        Queue("HostBookingCancelled",owner,b.Id);
                    }
                    break;
                case Stay s when Changed("Status") && s.Status is "published" or "rejected":
                    Queue(!added && (string?)e.Property("Status").OriginalValue=="published"?"StaySuspended":"StayReviewResult",s.Owner,s.Id);
                    break;
                case Notifications n when added:
                    var code = n.Kind switch
                    {
                        "booking.message"=>"UnreadMessage",
                        "session.revoked"=>"SessionRevoked",
                        "account.active"=>"AccountReactivated",
                        "account.blocked" or "account.suspended"=>"AccountBlocked",
                        "guest.approved" or "guest.rejected"=>"IdentityResult",
                        "host.approved" or "host.rejected"=>"HostVerification",
                        "payout.request"=>"PayoutRequest",
                        _ when n.Kind.StartsWith("payout.")=>"PayoutStatus",
                        _ when n.Kind.StartsWith("bank.")=>"BankAccountChange",
                        _ when n.Kind.StartsWith("refund.")=>"RefundStatus",
                        _ when n.Kind.StartsWith("ownership.")=>"OwnershipResult",
                        _=>null
                    };
                    if(code=="UnreadMessage")
                    {
                        var message = Set<Messages>().Local.FirstOrDefault(m=>m.SentUtc==n.CreatedUtc && m.SenderId!=n.UserId);
                        if(message!=null) Queue(code,n.UserId,message.Id,now.AddMinutes(10));
                    }
                    else if(code!=null) Queue(code,n.UserId,n.Id);
                    break;
                case BookingVisit v when added || Changed("ExitedUtc") && v.ExitedUtc!=null:
                    var host = await Stays.Where(s=>s.Id==v.StayId).Select(s=>s.Owner).SingleAsync(ct);
                    Queue(added?"HostArrival":"HostDeparture",host,v.BookingId);
                    if(!added)
                    {
                        var visit = await Bookings.SingleAsync(x=>x.Id==v.BookingId,ct);
                        Queue("ReviewRequest",visit.Guest,v.BookingId,now.AddHours(2));
                        if(policy.PayoutDays is int days)
                        {
                            var due=visit.Departure.AddDays(days).ToDateTime(new TimeOnly(6,30),DateTimeKind.Utc);
                            Queue("PayoutAvailable",host,v.BookingId,due>now?due:null);
                        }
                    }
                    break;
                case Ticket t when Changed("Priority") && t.Priority=="urgent":
                    Queue("UrgentTicket",admin,t.Id);
                    break;
                case TicketMessages m when added && m.Action=="reply" && m.Detail!="legacy":
                    var sender = await Tickets.Where(x=>x.Id==m.TicketId).Select(x=>x.Sender).SingleOrDefaultAsync(ct);
                    if(sender!=m.SenderId) Queue("TicketReply",sender,m.TicketId);
                    break;
                case Dispute d:
                    if(added && d.OpenedBy!=d.HostId) Queue("HostDispute",d.HostId,d.Id);
                    if(Changed("Priority") && d.Priority=="urgent") Queue("UrgentDispute",admin,d.Id);
                    if(Changed("Outcome") && d.Outcome!=null)
                    {
                        Queue("DisputeResult",d.HostId,d.Id);
                        Queue("DisputeResult",d.GuestId,d.Id);
                    }
                    break;
                case Reviews r when Changed("Status") && r.Status=="published":
                    Queue("NewReview",await (from b in Bookings join s in Stays on b.StayId equals s.Id
                        where b.Id==r.BookingId select s.Owner).SingleOrDefaultAsync(ct),r.Id);
                    break;
                case HostTeam team when Changed("State") && team.State=="invited":
                    Queue("TeamInvitation",team.MemberId,team.Id);
                    break;
                case MonitoringIncident incident when added:
                    Queue("SystemAlert",admin,incident.Id);
                    break;
                case FraudCase f when added:
                    if(f.Rule=="devices") Queue("SecurityAlert",f.UserId,f.Id);
                    Queue("FraudAlert",admin,f.Id);
                    break;
                case BackupJob job when job.Kind=="full" && Changed("State") && job.State=="failed":
                    Queue("BackupFailed",admin,job.Id);
                    break;
                case LedgerTransfers l when added && enabled.Contains("WalletTransaction"):
                    foreach(var id in new[]{l.DebitId,l.CreditId})
                        Queue("WalletTransaction",(await Set<Wallets>().FindAsync([id],ct))?.UserId,l.Id);
                    break;
                case Users u when !added:
                    if(Changed("PhoneNormalized") && e.Property("PhoneNormalized").OriginalValue!=null) Queue("PhoneChanged",u.Id,Guid.NewGuid());
                    if(Changed("Email")) Queue("SensitiveInfoChanged",u.Id,Guid.NewGuid());
                    break;
                case Sessions session when added && session.DeviceKey!=null && policy.Admins.Contains(session.UserId):
                    if(!await Set<Sessions>().AnyAsync(x=>x.UserId==session.UserId && x.DeviceKey==session.DeviceKey,ct))
                        Queue("NewDeviceLogin",session.UserId,session.Id);
                    break;
                case UserRoles role when policy.Admins.Contains(role.UserId):
                    Queue("RoleChanged",role.UserId,roleEvent);
                    break;
                case Settlements payout when added && policy.LargePayoutIrr>0 && payout.AmountIrr>=policy.LargePayoutIrr:
                    Queue("LargePayout",admin,payout.Id);
                    break;
                case AuditEntry log when added && log.Action=="payment.failed":
                    Queue("PaymentGatewayError",admin,log.Id);
                    break;
                case PriceAlertEvent a when added && a.Kind=="notified":
                    var alert = await Set<PriceAlert>().FindAsync([a.AlertId],ct);
                    if(alert!=null) Queue("PriceDrop",alert.GuestId,alert.StayId);
                    break;
            }
        }
    }

    public async Task<bool> CanRequestPayout(string owner,Guid bookingId,PayoutPolicy policy,DateOnly today,CancellationToken ct)
    {
        var current = await SnapshotForOwner(owner,policy,today,ct);
        return current is {Limit: >0} && current.Eligible.Any(b=>b.BookingId==bookingId);
    }

    public Task<bool> IsPaidStay(Guid id,CancellationToken ct) => PaidVisits().AnyAsync(x=>x==id,ct);
}
