using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.IdentityModel.Tokens;
using System.Threading.RateLimiting;
using Jaman.Application.Stays;

public sealed record Account(string Id, string Name, string Role, string? Subject = null, string? KeyHash = null);

public sealed class Access
{
    readonly bool demo;
    readonly bool identity;
    readonly string audience;
    readonly string adminAudience;
    public Account[] Accounts { get; }
    public PanelLogin? Panels { get; }

    public Access(WebApplicationBuilder builder, bool local)
    {
        var config = builder.Configuration;
        demo = local;
        var development = builder.Environment.IsDevelopment();
        var authority = config["Identity:Authority"];
        identity = !demo && !string.IsNullOrWhiteSpace(authority);
        audience = config["Identity:Audience"] ?? "";
        adminAudience = config["Identity:AdminAudience"] ?? "";
        Accounts =
#if DEBUG
        demo ? [
            new("admin","مدیر سیستم","admin"), new("operator","کارشناس آزمایشی","admin"), new("host","علی رضایی","host"),
            new("host2","سارا محمدی","host"), new("guest","سینا احمدی","guest"),
            new("guest2","مینا بهاری","guest")
        ] :
#endif
        config.GetSection("Accounts").Get<Account[]>() ?? [];
        if (config.GetValue<bool>("PanelLogin:Enabled"))
        {
            if (identity || demo || config.GetValue<bool>("LocalDemo") ||
                !GuestSms.IsKavenegar(config) || Accounts.Any(a => a.Subject != null || a.KeyHash != null))
                throw new InvalidOperationException("PanelLogin requires Kavenegar and separate local accounts.");
            Panels = new PanelLogin(config, Accounts);
            Accounts = Accounts.Select(a => a with { Subject = Panels.Subject(a.Id) }).ToArray();
        }
        if (Accounts.Any(a => string.IsNullOrWhiteSpace(a.Id) || a.Id.Length > 80 ||
            a.Id.Any(c => !char.IsAsciiLetterOrDigit(c) && c != '-' && c != '_') || string.IsNullOrWhiteSpace(a.Name) ||
            a.Role is not ("admin" or "host" or "guest")) ||
            Accounts.DistinctBy(a => a.Id, StringComparer.OrdinalIgnoreCase).Count() != Accounts.Length)
            throw new InvalidOperationException("Invalid or duplicate account configuration.");
        if (!development && (config.GetValue<bool>("LocalDemo") || (!identity && Panels == null) || Accounts.Length == 0))
        {
            string[] required = ["Identity:Authority", "Identity:Audience", "Identity:AdminAudience",
                GuestSms.IsKavenegar(config) ? "Otp:Provider" : "Otp:Endpoint",
                "Otp:ApiKey", "Otp:HashKey", "HostVerification:HashKey", "Booking:ResponseMinutes"];
            var missing = required.Where(key => string.IsNullOrWhiteSpace(config[key]))
                .Select(key => key.Replace(":", "__")).ToList();
            if (Accounts.Length == 0)
                missing.AddRange(["Accounts__0__Id", "Accounts__0__Name", "Accounts__0__Role", "Accounts__0__Subject"]);
            var hint = missing.Count == 0 ? "" : " Missing settings: " + string.Join(", ", missing);
            throw new InvalidOperationException("Configure Identity and Accounts. LocalDemo is development only." + hint);
        }
        if (identity)
        {
            if (!Uri.TryCreate(authority, UriKind.Absolute, out var issuer) || issuer.Scheme != "https" ||
                !string.IsNullOrEmpty(issuer.Query + issuer.Fragment + issuer.UserInfo) ||
                string.IsNullOrWhiteSpace(audience) || string.IsNullOrWhiteSpace(adminAudience) ||
                audience == adminAudience || Accounts.Any(a => string.IsNullOrWhiteSpace(a.Subject) || a.KeyHash != null) ||
                Accounts.DistinctBy(a => a.Subject).Count() != Accounts.Length)
                throw new InvalidOperationException("Configure HTTPS issuer, distinct audiences and unique subjects.");
            builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
            {
                o.Authority = authority;
                o.MapInboundClaims = false;
                o.IncludeErrorDetails = false;
                o.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuerSigningKey = true,
                    ValidateIssuer = true,
                    ValidIssuer = authority,
                    ValidateAudience = true,
                    ValidAudiences = [audience, adminAudience],
                    ValidateLifetime = true,
                    RequireExpirationTime = true,
                    RequireSignedTokens = true,
                    ClockSkew = TimeSpan.FromSeconds(30)
                };
            });
        }
        builder.Services.AddRateLimiter(o =>
        {
            o.RejectionStatusCode = 429;
            o.AddFixedWindowLimiter("guest-sms", limiter => {
                limiter.PermitLimit = 30;
                limiter.Window = TimeSpan.FromMinutes(1);
                limiter.QueueLimit = 0;
            });
            o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(ctx =>
                RateLimitPartition.GetFixedWindowLimiter(ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                    _ => new FixedWindowRateLimiterOptions
                    {
                        Window = TimeSpan.FromMinutes(1),
                        PermitLimit = demo ? 2000 : 240,
                        QueueLimit = 0
                    }));
        });
    }

    public void Use(WebApplication app)
    {
        app.UseRateLimiter();
        if (identity) app.UseAuthentication();
    }

    public Actor? Resolve(HttpContext http)
    {
        Account? account;
        if (identity)
        {
            var principal = http.User;
            if (principal.Identity?.IsAuthenticated != true) return null;
            var subject = principal.FindFirst("sub")?.Value;
            account = Accounts.SingleOrDefault(x => x.Subject == subject);
            if (account == null) return null;
            var admin = account.Role == "admin";
            if (!principal.HasClaim("aud", admin ? adminAudience : audience) ||
                principal.HasClaim("aud", admin ? audience : adminAudience) ||
                (admin && !principal.HasClaim("amr", "mfa"))) return null;
        }
        else
        {
#if DEBUG
            // Development only. Never accept role names or provisioned test keys on a deployed server.
            var auth = http.Request.Headers.Authorization.ToString();
            if (!auth.StartsWith("Bearer ", StringComparison.Ordinal)) return null;
            var token = auth[7..];
            var hash = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(token)));
            account = Accounts.FirstOrDefault(x => demo ? x.Id == token : token.Length >= 32 &&
                hash.Equals(x.KeyHash, StringComparison.OrdinalIgnoreCase));
#else
            return null;
#endif
        }
        return account == null ? null : new Actor(account.Id, account.Name, account.Role);
    }
}
