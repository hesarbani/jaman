using System.Net.Http.Headers;
using System.Text.Json;
using Jaman.Application.Stays;

internal sealed class BankVerifier(IConfiguration settings, IHttpClientFactory clients, bool demo) : IBankVerifier
{
    public bool Demo => demo;
    readonly string? secret = settings["BankVerification:Key"];
    readonly Uri? endpoint = Uri.TryCreate(settings["BankVerification:Endpoint"], UriKind.Absolute, out var u)
        && u.Scheme == "https" && u.UserInfo == "" && u.Fragment == "" && u.Query == "" ? u : null;
    public bool Available => demo || (endpoint != null && !string.IsNullOrWhiteSpace(secret));
    sealed record Match(bool Matched, string? OwnerId, string? LastFour, string? BankName, string? ProviderToken);

    public async Task<VerifiedBank> Verify(string owner, string iban, CancellationToken ct)
    {
        var suffix = iban[^4..];

#if DEBUG
        if (demo)
        {
            if (iban is not ("IR850000000000000000001001" or "IR580000000000000000001002"))
                throw new RequestError("در محیط نمایشی فقط شباهای نمونه پذیرفته می‌شوند.");
            return new("demo-bank-" + owner + "-" + suffix, "بانک آزمایشی", suffix);
        }
#endif
        if (!Available) throw new RequestError("تطبیق بانکی پیکربندی نشده است.",503);
        try
        {
            using var client = clients.CreateClient("bank-match");
            using var request = new HttpRequestMessage(HttpMethod.Post, endpoint)
            {
                Content = JsonContent.Create(new { ownerId = owner, iban })
            };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", secret);
            using var response = await client.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode) throw new RequestError("استعلام مالکیت حساب انجام نشد.",503);
            var result = await response.Content.ReadFromJsonAsync<Match>(ct);
            if (result?.Matched != true || result.OwnerId != owner || result.LastFour != suffix)
                throw new RequestError("تطبیق شبا با هویت مالک تأیید نشد.",409);
            if (result.ProviderToken is not {Length: >= 16 and <= 200} token ||
                !token.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' or '.') ||
                token.Contains(iban[2..]) || result.BankName is not {Length: > 0 and <= 80} name ||
                !name.All(c => char.IsLetter(c) || c is ' ' or '-' or '‌') || name.Trim().Length == 0)
                throw new RequestError("پاسخ استعلام بانکی معتبر نیست.",503);
            return new(token, name.Trim(), suffix);
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or FormatException or NotSupportedException ||
            ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            throw new RequestError("سرویس تطبیق بانکی در دسترس نیست. دوباره تلاش کنید.",503);
        }
    }
}
