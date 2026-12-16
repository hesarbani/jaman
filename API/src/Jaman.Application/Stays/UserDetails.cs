namespace Jaman.Application.Stays;

public sealed record UserDetailsQuery(Actor Viewer, string Id, int Page,string? Action=null,string? Resource=null);
public sealed record ActivityItem(string Action, Guid ResourceId, DateTime AtUtc);
public sealed record UserDetails(
    string Id, string DisplayName, bool Enabled, DateTime CreatedUtc,
    string? Phone, string? Email, string[] Roles, string[] Permissions,
    string? BusinessName, DateTime? HostVerifiedUtc, string? VerificationStatus,
    DateTime? SubmittedUtc, DateTime? ReviewedUtc, int Documents, bool IdentityVerified,
    int ActiveSessions, int Favorites, int Reviews, int Wallets, string[] BankAccounts,
    int Payments, int Settlements, ActivityItem[] Activity, int ActivityCount, int PageSize);

public interface IUserDetailsReader
{
    Task<UserDetails?> ReadUser(string id, int page, bool includeFraud, CancellationToken ct,string action,string resource);
}

public sealed class UserDetailsHandler(IUserDetailsReader reader, RolePolicy policy)
{
    public async Task<UserDetails> Handle(UserDetailsQuery query, CancellationToken ct)
    {
        if (!query.Viewer.Can("users.read")) throw new RequestError("دسترسی ندارید", 403);
        if (query.Page is < 1 or > 1000000) throw new RequestError("شماره صفحه معتبر نیست");
        if (query.Id.Length is > 0 and <= 80 && query.Id.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_'))
        {
            var result = await reader.ReadUser(query.Id, query.Page, query.Viewer.Can("fraud.read"),ct,ListQuery.Term(query.Action),ListQuery.Term(query.Resource).ToLowerInvariant());
            if(result!=null && !query.Viewer.Can("payouts.read"))result=result with {Settlements=0};
            if(result!=null && !query.Viewer.Can("wallets.read"))result=result with {Wallets=0};
            if(result!=null && !query.Viewer.Can("payments.read"))result=result with { Payments=0 };
            if (result != null && result.Roles.Contains("admin"))
            {
                if (!query.Viewer.Can("audit.read")) result=result with {Activity=[],ActivityCount=0};
                if (!query.Viewer.Can("roles.read"))
                    return result with { Roles=["admin"], Permissions=[] };
                return result with {
                    Roles=policy.Root(result.Id)?[..result.Roles,"مدیرکل"]:result.Roles,
                    Permissions=["admin.workspace",..policy.Effective(result.Id,result.Permissions)
                        .Select(p=>RolePolicy.Catalog[p])]
                };
            }
            if (result != null) return result;
        }
        throw new RequestError("کاربر پیدا نشد", 404);
    }
}
