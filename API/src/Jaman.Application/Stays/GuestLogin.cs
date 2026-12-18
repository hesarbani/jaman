using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Serialization;
using Jaman.Domain;

namespace Jaman.Application.Stays;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record SendCode(string Phone);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record VerifyCode(string Phone, Guid Challenge, string Code);
public record OtpOptions(bool Demo, string? Secret);
public sealed record PanelProof(string Id, string Role, string Subject, Func<bool> VerifyPassword)
{
    public const string Issuer = "urn:jaman:panel:sms";
    public const string Registration = "host-signup";
    public string? NewHostHash { get; init; }
}
public interface IGuestSms
{
    Task Send(string phone, string code, Guid challenge, CancellationToken ct);
}
public interface IGuestLoginStore
{
    Task Reserve(GuestOtp otp, CancellationToken ct);
    Task CancelCode(string key, Guid challenge, CancellationToken ct);
    Task<bool> Redeem(string phone, string key, Guid challenge, string proof, string tokenHash, DateTime now, CancellationToken ct, PanelProof? panel = null);
}
public sealed class GuestLogin(IGuestLoginStore store, IGuestSms sms, OtpOptions options, TimeProvider time)
{
    public static readonly TimeSpan SessionLifetime = TimeSpan.FromHours(12);
    public const string Prefix = "jguest_";
    public static string TokenHash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.ASCII.GetBytes("otp:" + token)));
    string Hash(string value)
    {
        if (options.Secret is not {Length: >= 32} secret)
            throw new RequestError("سرویس پیامک در دسترس نیست.", 503);
        return Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.ASCII.GetBytes(value)));
    }
    static string Phone(string value) => EnrollmentHandler.Mobile(value?.Trim())
        ?? throw new RequestError("شماره همراه معتبر نیست.");
    public async Task<object> Request(SendCode input, CancellationToken ct, string? binding = null)
    {
        var phone = Phone(input.Phone);
        var challenge = Guid.NewGuid();
        var code = RandomNumberGenerator.GetInt32(1000000).ToString("D6", System.Globalization.CultureInfo.InvariantCulture);
        var key = Hash(binding == null ? phone : binding + ":" + phone);
        await store.Reserve(new GuestOtp { PhoneKey=key, Challenge=challenge, Proof=Hash($"{challenge:N}:{code}"),
            SentUtc=time.GetUtcNow().UtcDateTime }, ct);
        try { await sms.Send(phone, code, challenge, ct); }
        catch
        {
            await store.CancelCode(key, challenge, CancellationToken.None);
            throw new RequestError("ارسال پیامک انجام نشد. کمی بعد دوباره تلاش کنید.", 503);
        }
#if DEBUG
        if(options.Demo) return new { challenge, expiresIn=120, retryAfter=60, demoCode=code };
#endif
        return new { challenge, expiresIn=120, retryAfter=60 };
    }
    public async Task<object> Verify(VerifyCode input, CancellationToken ct, PanelProof? panel = null, string? binding = null)
    {
        var phone = Phone(input.Phone);
        if ((panel == null) != (binding == null)) throw new InvalidOperationException();
        var challengeBinding = panel?.NewHostHash == null ? binding : PanelProof.Registration;
        var token = (panel == null ? Prefix : $"j{panel.Role}_{panel.Id}.") + Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var now = time.GetUtcNow().UtcDateTime;
        if (input.Code is not {Length:6} code || !code.All(char.IsAsciiDigit) ||
            !await store.Redeem(phone,Hash(challengeBinding == null ? phone : challengeBinding + ":" + phone),input.Challenge,Hash($"{input.Challenge:N}:{code}"),
                TokenHash(binding + token),now,ct,panel))
            throw new RequestError("کد معتبر نیست یا زمان آن تمام شده است. در صورت تداوم مشکل با پشتیبانی تماس بگیرید.",400);
        return new { token, expiresUtc = now.Add(SessionLifetime) };
    }
}
