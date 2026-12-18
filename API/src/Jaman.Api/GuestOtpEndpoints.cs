using System.Net.Http.Headers;
using System.Text.Json;
using System.Security.Cryptography;
using Jaman.Application.Stays;
using Jaman.Domain.Platform;
using Jaman.Infrastructure.Persistence;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

public sealed class GuestSms(IConfiguration config, IHttpClientFactory clients, OtpOptions options) : IGuestSms
{
    internal static bool IsKavenegar(IConfiguration settings) =>
        string.Equals(settings["Otp:Provider"], "Kavenegar", StringComparison.OrdinalIgnoreCase);

    internal static (string Key, string Template) ValidateLookup(IConfiguration settings)
    {
        if (settings["Otp:ApiKey"] is not { Length: > 0 } key ||
            !key.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_'))
            throw new InvalidOperationException("Configure Kavenegar Otp:ApiKey.");
        if ((settings["Otp:Template"] ?? "VerificationSms") is not { Length: > 0 } template ||
            template.Any(c => char.IsControl(c) || char.IsWhiteSpace(c)))
            throw new InvalidOperationException("Configure Kavenegar Otp:Template.");
        return (key, template);
    }

    private async Task Lookup(string phone, string code, CancellationToken ct)
    {
        var (key, template) = ValidateLookup(config);
        using var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["receptor"] = phone.StartsWith("+98", StringComparison.Ordinal) ? "0" + phone[3..] : phone,
            ["template"] = template,
            ["token"] = code,
            ["type"] = "sms"
        });
        using var client = clients.CreateClient("guest-sms");
        using var response = await client.PostAsync($"https://api.kavenegar.com/v1/{key}/verify/lookup.json", form, ct);
        response.EnsureSuccessStatusCode();
        using var result = JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(ct));
        var root = result.RootElement;
        if (root.GetProperty("return").GetProperty("status").GetInt32() != 200 ||
            root.GetProperty("entries").GetArrayLength() == 0)
            throw new InvalidOperationException("SMS request rejected.");
    }

    public async Task Send(string phone,string code,Guid challenge,CancellationToken ct)
    {
        if (options.Demo) return;
        if (IsKavenegar(config))
        {
            await Lookup(phone, code, ct);
            return;
        }
        if (!string.IsNullOrEmpty(config["Otp:Provider"])) throw new InvalidOperationException("Unknown Otp:Provider.");
        if (!Uri.TryCreate(config["Otp:Endpoint"],UriKind.Absolute,out var endpoint) ||
            endpoint.Scheme!="https" || endpoint.UserInfo+endpoint.Query+endpoint.Fragment!="" ||
            config["Otp:ApiKey"] is not {Length:>0} key) throw new InvalidOperationException();
        using var request=new HttpRequestMessage(HttpMethod.Post,endpoint);
        request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",key);
        request.Headers.Add("Idempotency-Key",challenge.ToString("N"));
        request.Content=JsonContent.Create(new {phone,code,expiresIn=120});
        using var response=await clients.CreateClient("guest-sms").SendAsync(request,ct);
        response.EnsureSuccessStatusCode();
    }
}

public static class GuestOtpEndpoints
{
    public static void AddGuestLogin(this WebApplicationBuilder builder,bool demo)
    {
#if DEBUG
        var test=builder.Environment.IsDevelopment() && (demo || builder.Configuration.GetValue<bool>("Otp:TestMode"));
#else
        const bool test=false;
#endif
        builder.Services.AddSingleton(new OtpOptions(test,test ? Convert.ToHexString(RandomNumberGenerator.GetBytes(32)) :
            builder.Configuration["Otp:HashKey"]));
        builder.Services.AddHttpClient("guest-sms",c=>{
            c.Timeout=TimeSpan.FromSeconds(7);
            c.MaxResponseContentBufferSize=8192;
        // VerifyLookup includes the provider key in the URL.
        }).RemoveAllLoggers().ConfigurePrimaryHttpMessageHandler(()=>new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false});
        builder.Services.AddSingleton<IGuestSms,GuestSms>();
        builder.Services.AddScoped<IGuestLoginStore>(sp=>sp.GetRequiredService<JamanDbContext>());
        builder.Services.AddScoped<GuestLogin>();
    }

    public static void MapGuestLogin(this RouteGroupBuilder api, PanelLogin? panels)
    {
        var group=api.MapGroup("/auth/otp");
        group.AddEndpointFilter(async (ctx,next)=>{
            ctx.HttpContext.Response.Headers.CacheControl="no-store";
            try { return await next(ctx); }
            catch(RequestError e){return Results.Json(new {message=e.Message},statusCode:e.Code);}
            catch(Exception e) when (e.GetBaseException() is SqlException { Number:1205 or 2601 or 2627 } ||
                e.GetBaseException() is Microsoft.Data.Sqlite.SqliteException {SqliteErrorCode:5 or 19})
            {return Results.Json(new {message="درخواست هم‌زمان است. کمی بعد دوباره تلاش کنید."},statusCode:409);}
        });
        panels?.Map(group);
        group.MapPost("/request",(SendCode input,GuestLogin handler,CancellationToken ct)=>handler.Request(input,ct))
            .RequireRateLimiting("guest-sms");
        group.MapPost("/verify",(VerifyCode input,GuestLogin handler,CancellationToken ct)=>handler.Verify(input,ct));
    }

    public static async Task<Actor?> Resolve(HttpContext http,JamanDbContext db, PanelLogin? panels)
    {
        var auth=http.Request.Headers.Authorization.ToString();
        if (!auth.StartsWith("Bearer ",StringComparison.Ordinal)) return null;
        var token = auth[7..];
        var panel = panels == null ? null : await panels.Session(token,db,http.RequestAborted);
        if (panel == null && (!token.StartsWith(GuestLogin.Prefix,StringComparison.Ordinal) ||
            token.Length != GuestLogin.Prefix.Length+64)) return null;
        var hash=panel?.Hash ?? GuestLogin.TokenHash(token);
        var now=DateTime.UtcNow;
        var row=await (from s in db.Set<Sessions>().AsNoTracking()
            join u in db.Set<Users>() on s.UserId equals u.Id
            where s.TokenHash==hash && s.RevokedUtc==null && s.ExpiresUtc>now &&
                (u.TokensInvalidThroughUtc==null || s.StartedUtc>u.TokensInvalidThroughUtc)
            select new { Session=s,u.DisplayName,u.CreatedUtc }).SingleOrDefaultAsync(http.RequestAborted);
        if(row==null)return null;
        http.Items["otpSession"]=row.Session;
        if (panel is { } session)
        {
            if (session.Account.Id != row.Session.UserId || row.Session.StartedUtc is not DateTime start) return null;
            http.User = PanelLogin.Principal(session.Phone,start, row.CreatedUtc == start);
            return new Actor(row.Session.UserId,row.DisplayName,session.Account.Role);
        }
        return new Actor(row.Session.UserId,row.DisplayName,"guest");
    }
}
