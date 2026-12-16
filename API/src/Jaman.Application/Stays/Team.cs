using System.Text.Json.Serialization;
using Jaman.Domain;

namespace Jaman.Application.Stays;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record TeamChange(string Action,Guid Id,int Revision,string? MemberId=null,string? Role=null,Guid[]? StayIds=null);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record TeamOperation(Guid StayId,int Revision,string Action,Guid? BookingId=null,CalendarChange? Calendar=null);
public interface ITeamStore
{
    Task<object> TeamList(Actor actor, DateTime now, CancellationToken ct);
    Task<Guid> UpdateTeam(Actor actor,TeamChange change,DateTime now,CancellationToken ct);
    Task<object> TeamBoard(Actor actor,Guid stayId,DateOnly start,DateTime now,CancellationToken ct);
    Task<HostTeam> TeamAccess(Actor actor,Guid stayId,DateTime now,CancellationToken ct);
}

public sealed class TeamHandler(ITeamStore store,StayCommands commands,WorkspaceHandler clock,TimeProvider time)
{
    static Actor Host(Actor a) => a.Role=="host"?a:throw new RequestError("فقط میزبانان مجاز هستند.",403);
    DateTime Now=>time.GetUtcNow().UtcDateTime;
    public Task<object> List(Actor a,CancellationToken ct)=>store.TeamList(Host(a),Now,ct);
    public Task<Guid> Change(Actor a,TeamChange c,CancellationToken ct)
    {
        Host(a);
        if(c.Action is not ("invite" or "edit" or "accept" or "decline" or "pause" or "resume" or "revoke" or "leave" or "renew"))
            throw new RequestError("عملیات تیم معتبر نیست.");
        if(c.Action=="invite" ? c.Id!=Guid.Empty || c.Revision!=0 || string.IsNullOrWhiteSpace(c.MemberId) ||
            c.MemberId.Length>80 || string.Equals(c.MemberId.Trim(),a.Id,StringComparison.OrdinalIgnoreCase) :
            c.Id==Guid.Empty || c.Revision<1 || c.MemberId!=null)
            throw new RequestError("شناسه همکار یا نسخه دعوت معتبر نیست.");
        if(c.Action is "invite" or "edit")
        {
            if(c.Role is not ("viewer" or "booking" or "calendar" or "manager") || c.StayIds is not {Length:>0 and <=200} ||
               c.StayIds.Contains(Guid.Empty) || c.StayIds.Distinct().Count()!=c.StayIds.Length)
                throw new RequestError("نقش و حداقل یک اقامتگاه مجاز را انتخاب کنید.");
        }
        else if(c.Role!=null || c.StayIds!=null) throw new RequestError("تغییر هم‌زمان دسترسی مجاز نیست.");
        return store.UpdateTeam(a,c with {MemberId=c.MemberId?.Trim()},Now,ct);
    }
    public Task<object> Board(Actor a,Guid stayId,DateOnly? start,CancellationToken ct)
    {
        Host(a);
        var day=start??clock.Today;
        if(day<clock.Today || day>=clock.Today.AddYears(2))throw new RequestError("بازه تقویم معتبر نیست.");
        return store.TeamBoard(a,stayId,day,Now,ct);
    }
    public async Task Work(Actor a,TeamOperation op,CancellationToken ct)
    {
        var access=await store.TeamAccess(Host(a),op.StayId,Now,ct);
        if(op.Revision!=access.Revision)throw new RequestError("دسترسی تغییر کرده است. صفحه را تازه کنید.",409);
        if(op.Action=="confirm" && access.Role is ("booking" or "manager") && op.BookingId is Guid booking && op.Calendar==null)
            await commands.ConfirmForTeam(a,op.StayId,booking,ct);
        else if(op.Action=="calendar" && access.Role is ("calendar" or "manager") && op.BookingId==null &&
                op.Calendar is {Action:"block" or "open"} cal && cal.StayId==op.StayId)
            await commands.CalendarForTeam(a,cal,ct);
        else throw new RequestError("عملیات خارج از دسترسی شماست.",403);
    }
}
