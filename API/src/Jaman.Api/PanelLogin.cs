using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Serialization;
using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Jaman.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record PanelCode(string Phone, Guid Challenge, string Code, string Password);

public sealed class PanelLogin
{
    private sealed class Entry(Account account, string phone, byte[] hash)
    {
        internal readonly Account Account = account;
        internal readonly string Phone = phone;
        internal readonly string Subject = Digest($"{account.Role}:{account.Id}:{phone}");
        internal readonly string Binding = Digest($"panel:{account.Role}:{account.Id}:{phone}:{Convert.ToHexString(hash)}");
        internal bool Matches(string? password) => password is { Length: >= 12 and <= 128 } &&
            CryptographicOperations.FixedTimeEquals(hash.AsSpan(16),
                Rfc2898DeriveBytes.Pbkdf2(password, hash.AsSpan(0,16), 600000, HashAlgorithmName.SHA256, 32));
    }

    static string Digest(string text) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text)));
    readonly Dictionary<string,Entry> byId = new(StringComparer.Ordinal);
    readonly Dictionary<(string,string),Entry> byPhone = new();
    public string Subject(string id) => byId[id].Subject;

    public PanelLogin(IConfiguration config, Account[] accounts)
    {
        if (!accounts.Any(a => a.Role == "admin")) throw new InvalidOperationException("PanelLogin requires an administrator.");
        foreach (var account in accounts)
        {
            var settings = config.GetSection("PanelLogin:Users:" + account.Id);
            var phone = EnrollmentHandler.Mobile(settings["Phone"]);
            if (account.Role is not ("admin" or "host") || phone == null ||
                settings["PasswordHash"] is not { Length: 64 } encoded ||
                !Convert.TryFromBase64String(encoded, new byte[48], out var size) || size != 48)
                throw new InvalidOperationException("Check PanelLogin user role, Phone and PasswordHash.");
            var entry = new Entry(account, phone, Convert.FromBase64String(encoded));
            if (!byId.TryAdd(account.Id,entry) || !byPhone.TryAdd((account.Role,phone),entry))
                throw new InvalidOperationException("Duplicate panel account.");
        }
    }

    private static async Task<Entry?> Registered(JamanDbContext db, string? id, string? phone, CancellationToken ct)
    {
        var row = await (from h in db.Set<HostEnrollment>()
                         join u in db.Set<Users>() on h.UserId equals u.Id
                         where h.SelfService && h.PanelPasswordHash != null && u.PhoneNormalized != null &&
                            (id == null || u.Id == id) && (phone == null || u.PhoneNormalized == phone)
                         select new { u.Id, u.DisplayName, u.PhoneNormalized, h.PanelPasswordHash })
                         .SingleOrDefaultAsync(ct);
        if (row == null || (id != null && row.Id != id)) return null;
        return new Entry(new Account(row.Id,row.DisplayName,"host"),row.PhoneNormalized!,
            Convert.FromBase64String(row.PanelPasswordHash!));
    }

    private async Task<Entry?> Lookup(string role,string phone,JamanDbContext db,CancellationToken ct)
    {
        if (byPhone.TryGetValue((role,phone),out var entry)) return entry;
        return role == "host" ? await Registered(db,null,phone,ct) : null;
    }

    public void Map(RouteGroupBuilder group)
    {
        group.MapPost("/host/signup/request", async (SendCode input, GuestLogin login, JamanDbContext db, CancellationToken ct) =>
        {
            var phone = EnrollmentHandler.Mobile(input.Phone?.Trim()) ?? throw new RequestError("شماره همراه معتبر نیست.");
            if (byPhone.ContainsKey(("host",phone)) || await db.Set<Users>().AnyAsync(u=>u.PhoneNormalized==phone,ct))
                return (object)new { challenge=Guid.NewGuid(), expiresIn=120, retryAfter=60 };
            return await login.Request(input,ct,PanelProof.Registration);
        }).RequireRateLimiting("guest-sms");
        group.MapPost("/host/signup/verify", (PanelCode input, GuestLogin login, CancellationToken ct) =>
        {
            var phone = EnrollmentHandler.Mobile(input.Phone?.Trim());
            if (phone == null || byPhone.ContainsKey(("host",phone)) || input.Password is not {Length:>=12 and <=128}
                || string.IsNullOrWhiteSpace(input.Password))
                throw new RequestError("شماره یا رمز عبور معتبر نیست.");
            var salt = RandomNumberGenerator.GetBytes(16);
            var key = Rfc2898DeriveBytes.Pbkdf2(input.Password,salt,600000,HashAlgorithmName.SHA256,32);
            byte[] hash = [..salt,..key];
            var id = "owner_" + Guid.NewGuid().ToString("N");
            var owner = new Entry(new Account(id,"میزبان جدید","host"),phone,hash);
            var proof = new PanelProof(id,"host",owner.Subject,()=>true) { NewHostHash=Convert.ToBase64String(hash) };
            return login.Verify(new(phone,input.Challenge,input.Code),ct,proof,owner.Binding);
        }).RequireRateLimiting("guest-sms");
        foreach (var role in new[] { "host", "admin" })
        {
            group.MapPost($"/{role}/request", async (SendCode input, GuestLogin login, JamanDbContext db, CancellationToken ct) =>
            {
                var phone = EnrollmentHandler.Mobile(input.Phone?.Trim());
                if (phone == null) throw new RequestError("شماره همراه معتبر نیست.");
                if (await Lookup(role,phone,db,ct) is not { } entry)
                    return (object)new { challenge = Guid.NewGuid(), expiresIn = 120, retryAfter = 60 };
                return await login.Request(input,ct,entry.Binding);
            }).RequireRateLimiting("guest-sms");
            group.MapPost($"/{role}/verify", async (PanelCode input, GuestLogin login, JamanDbContext db, CancellationToken ct) =>
            {
                var phone = EnrollmentHandler.Mobile(input.Phone?.Trim());
                if (phone == null || await Lookup(role,phone,db,ct) is not { } entry)
                    throw new RequestError("اطلاعات ورود نامعتبر یا منقضی است.");
                var proof = new PanelProof(entry.Account.Id,role,entry.Subject,()=>entry.Matches(input.Password));
                return await login.Verify(new(phone,input.Challenge,input.Code),ct,proof,entry.Binding);
            });
        }
    }

    public async Task<(Account Account,string Hash,string Phone)?> Session(string token,JamanDbContext db,CancellationToken ct)
    {
        var dot = token.IndexOf('.');
        if (dot < 1 || dot > 87 || token.Length != dot + 65) return null;
        foreach (var role in new[] { "admin", "host" })
        {
            var prefix = $"j{role}_";
            if (dot <= prefix.Length || !token.StartsWith(prefix,StringComparison.Ordinal)) continue;
            var id = token[prefix.Length..dot];
            if (!byId.TryGetValue(id,out var entry) && role=="host" && id.StartsWith("owner_",StringComparison.Ordinal))
                entry = await Registered(db,id,null,ct);
            if (entry?.Account.Role == role)
                return (entry.Account,GuestLogin.TokenHash(entry.Binding + token),entry.Phone);
        }
        return null;
    }

    public static ClaimsPrincipal Principal(string phone, DateTime started, bool initialRegistration)
    {
        var seconds = new DateTimeOffset(DateTime.SpecifyKind(started, DateTimeKind.Utc)).ToUnixTimeSeconds()
            .ToString(System.Globalization.CultureInfo.InvariantCulture);
        return new ClaimsPrincipal(new ClaimsIdentity(new[] {
            new Claim("auth_time",seconds), new Claim("iat",seconds), new Claim("amr",initialRegistration ? "sms" : "mfa"),
            new Claim("phone_number",phone), new Claim("phone_number_verified","true")
        }, "PanelPasswordAndSms"));
    }
}
