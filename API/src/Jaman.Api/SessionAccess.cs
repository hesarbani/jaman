using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using System.Text;
using Jaman.Application.Stays;
using Jaman.Domain.Platform;
using Jaman.Infrastructure.Persistence;

internal static class SessionAccess
{
    static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));

    public static async Task<Guid?> Resolve(HttpContext http, Actor actor, JamanDbContext db, DateTime now, DateTime? cutoff)
    {
        var request=http.Request;
        var signed=http.User.Identity?.IsAuthenticated==true;
        var token=request.Headers.Authorization.ToString();
        var end=now.AddHours(12);
        string fingerprint;
        if (http.Items.ContainsKey("otpSession"))
            fingerprint = ""; // The existing session is validated below.
        else if(signed)
        {
            if(!long.TryParse(http.User.FindFirst("exp")?.Value,out var seconds) ||
               seconds<=DateTimeOffset.UtcNow.ToUnixTimeSeconds() || seconds>253402300799) return null;
            end=DateTimeOffset.FromUnixTimeSeconds(seconds).UtcDateTime;
            // Bind to the validated JWT signing input, independent of client-provided device labels.
            int dot=token.LastIndexOf('.');
            if(dot<1) return null;
            var jwt=token[7..dot].Trim();
            fingerprint=Hash("jwt:"+jwt);
        }
        else
        {
            // Development credentials may be shared across local test clients.
            var tag=Guid.TryParse(request.Headers["X-Jaman-Demo"].ToString(),out var nonce)
                ?nonce.ToString("N"):"cli-"+cutoff?.Ticks;
            fingerprint=Hash("development:"+actor.Id+":"+token+":"+tag);
        }
        string? device=Guid.TryParse(request.Headers["X-Jaman-Device"].ToString(),out var key)
            ? Hash(actor.Id+":"+key.ToString("N")):null;
        var ua=request.Headers.UserAgent.ToString();
        string app=request.Headers["X-Jaman-App"].ToString();
        var platform=app is "Android" or "iOS"?app:
            ua.Contains("Android")?"Android":ua.Contains("iPhone")||ua.Contains("iPad")?"iOS":
            ua.Contains("Windows")?"Windows":ua.Contains("Macintosh")?"macOS":ua.Contains("Linux")?"Linux":"Other";
        var client=app is "Android" or "iOS"?"Jaman":
            ua.Contains("Edg")?"Edge":ua.Contains("Firefox")||ua.Contains("FxiOS")?"Firefox":
            ua.Contains("Chrome")||ua.Contains("CriOS")?"Chrome":ua.Contains("Safari")?"Safari":"Other";
        if (http.Items["otpSession"] is Sessions sms)
        {
            if (sms.UserId!=actor.Id || sms.ExpiresUtc<=now || sms.StartedUtc<=cutoff) return null;
            if (sms.Platform==null || sms.LastSeenUtc<now.AddMinutes(-1))
            {
                var count=await db.Set<Sessions>().Where(x=>x.Id==sms.Id && x.RevokedUtc==null && x.ExpiresUtc>now)
                    .ExecuteUpdateAsync(b=>b.SetProperty(x=>x.LastSeenUtc,now)
                        .SetProperty(x=>x.DeviceKey,x=>x.DeviceKey??device)
                        .SetProperty(x=>x.Platform,x=>x.Platform??platform)
                        .SetProperty(x=>x.ClientName,x=>x.ClientName??client),http.RequestAborted);
                if(count==0)return null;
            }
            return sms.Id;
        }
        return await db.TrackSession(new Sessions{
            UserId=actor.Id,TokenHash=fingerprint,DeviceKey=device,Platform=platform,ClientName=client,
            StartedUtc=now,LastSeenUtc=now,ExpiresUtc=end
        },now,!(request.Path.Value?.EndsWith("/auth/check",StringComparison.OrdinalIgnoreCase)==true),http.RequestAborted);
    }
}
