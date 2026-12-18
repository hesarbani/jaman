using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Serialization;
using Jaman.Application.Stays;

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

    public void Map(RouteGroupBuilder group)
    {
        foreach (var role in new[] { "host", "admin" })
        {
            group.MapPost($"/{role}/request", async (SendCode input, GuestLogin login, CancellationToken ct) =>
            {
                var phone = EnrollmentHandler.Mobile(input.Phone?.Trim());
                if (phone == null) throw new RequestError("شماره همراه معتبر نیست.");
                if (!byPhone.TryGetValue((role,phone),out var entry))
                    return (object)new { challenge = Guid.NewGuid(), expiresIn = 120, retryAfter = 60 };
                return await login.Request(input,ct,entry.Binding);
            }).RequireRateLimiting("guest-sms");
            group.MapPost($"/{role}/verify", (PanelCode input, GuestLogin login, CancellationToken ct) =>
            {
                var phone = EnrollmentHandler.Mobile(input.Phone?.Trim());
                if (phone == null || !byPhone.TryGetValue((role,phone),out var entry))
                    throw new RequestError("اطلاعات ورود نامعتبر یا منقضی است.");
                var proof = new PanelProof(entry.Account.Id,role,entry.Subject,()=>entry.Matches(input.Password));
                return login.Verify(new(phone,input.Challenge,input.Code),ct,proof,entry.Binding);
            });
        }
    }

    public (Account Account,string Hash)? Session(string token)
    {
        var dot = token.IndexOf('.');
        if (dot < 1 || dot > 87 || token.Length != dot + 65) return null;
        foreach (var role in new[] { "admin", "host" })
        {
            var prefix = $"j{role}_";
            if (dot > prefix.Length && token.StartsWith(prefix,StringComparison.Ordinal) &&
                byId.TryGetValue(token[prefix.Length..dot], out var entry) && entry.Account.Role == role)
                return (entry.Account,GuestLogin.TokenHash(entry.Binding + token));
        }
        return null;
    }

    public ClaimsPrincipal Principal(string id, DateTime started)
    {
        var seconds = new DateTimeOffset(DateTime.SpecifyKind(started, DateTimeKind.Utc)).ToUnixTimeSeconds()
            .ToString(System.Globalization.CultureInfo.InvariantCulture);
        return new ClaimsPrincipal(new ClaimsIdentity(new[] {
            new Claim("auth_time",seconds), new Claim("iat",seconds), new Claim("amr","mfa"),
            new Claim("phone_number",byId[id].Phone), new Claim("phone_number_verified","true")
        }, "PanelPasswordAndSms"));
    }
}
