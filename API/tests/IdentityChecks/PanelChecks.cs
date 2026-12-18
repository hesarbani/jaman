using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using Jaman.Application.Stays;
using Jaman.Domain.Platform;
using Jaman.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

sealed class PanelChecks : IGuestSms
{
    string lastCode = "";
    public Task Send(string phone,string code,Guid challenge,CancellationToken ct)
    {
        lastCode=code;
        return Task.CompletedTask;
    }

    public static async Task Run()
    {
        var b = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName="Production" });
        b.Logging.ClearProviders();
        b.Configuration.Sources.Clear();
        b.Configuration.AddInMemoryCollection();
        b.WebHost.UseUrls("http://127.0.0.1:0");
        var password = Guid.NewGuid().ToString();
        var salt = RandomNumberGenerator.GetBytes(16);
        var hash = Rfc2898DeriveBytes.Pbkdf2(password,salt,600000,HashAlgorithmName.SHA256,32);
        const string phone = "09120000000";
        b.Configuration["Otp:Provider"]="Kavenegar";
        b.Configuration["Otp:HashKey"]=Guid.NewGuid().ToString("N");
        b.Configuration["PanelLogin:Enabled"]="true";
        string[] roles = ["admin","host"];
        for(var i=0;i<roles.Length;i++)
        {
            var id="panel_"+roles[i];
            b.Configuration[$"Accounts:{i}:Id"]=id;
            b.Configuration[$"Accounts:{i}:Name"]=id;
            b.Configuration[$"Accounts:{i}:Role"]=roles[i];
            b.Configuration[$"PanelLogin:Users:{id}:Phone"]=phone;
            b.Configuration[$"PanelLogin:Users:{id}:PasswordHash"]=Convert.ToBase64String([..salt,..hash]);
        }
        var access = new Access(b,false);
        await using var connection = new Microsoft.Data.Sqlite.SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();
        b.Services.AddDbContext<JamanDbContext>(o=>o.UseSqlite(connection));
        b.Services.AddSingleton(TimeProvider.System);
        b.AddGuestLogin(false);
        var sms = new PanelChecks();
        b.Services.AddSingleton<IGuestSms>(sms);
        await using var app = b.Build();
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<JamanDbContext>();
        await db.Database.EnsureCreatedAsync();
        foreach (var a in access.Accounts)
        {
            db.Add(new Users{Id=a.Id,DisplayName=a.Name,Enabled=true,CreatedUtc=DateTime.UtcNow});
            db.Add(new Roles{Id=a.Role,Name=a.Role});
            db.Add(new UserRoles{UserId=a.Id,RoleId=a.Role});
            db.Add(new Identities{UserId=a.Id,Issuer=PanelProof.Issuer,Subject=a.Subject!});
        }
        await db.SaveChangesAsync();
        access.Use(app);
        app.MapGroup("/api/v1").MapGuestLogin(access.Panels);
        app.MapGet("/me",async (HttpContext http,JamanDbContext store) =>
        {
            var actor = await GuestOtpEndpoints.Resolve(http,store,access.Panels);
            if (HostIdentity.Phone(http)=="+989121234567")
                return actor?.Role + (http.User.HasClaim("amr","mfa") ? "-mfa" : "-initial");
            return http.User.HasClaim("amr","mfa") && http.User.HasClaim(c=>c.Type=="auth_time") &&
                HostIdentity.Phone(http)=="+989120000000" ? actor?.Role : "";
        });
        await app.StartAsync();
        using var client = new HttpClient { BaseAddress=new Uri(app.Urls.Single()+"/api/v1/auth/otp/") };
        foreach (var role in roles)
        {
            var start = await client.PostAsJsonAsync(role+"/request",new {phone});
            var challenge=(await start.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("challenge").GetGuid();
            var code=sms.lastCode;
            async Task<HttpResponseMessage> Verify(string panel,string secret,HttpStatusCode expected)
            {
                var res=await client.PostAsJsonAsync(panel+"/verify",new {phone,challenge,code,password=secret});
                if(res.StatusCode!=expected)throw new Exception($"Panel {panel}: {res.StatusCode} expected {expected}");
                return res;
            }
            await Verify(role=="admin"?"host":"admin",password,HttpStatusCode.BadRequest);
            await Verify(role,"wrong password",HttpStatusCode.BadRequest);
            var result=await Verify(role,password,HttpStatusCode.OK);
            await Verify(role,password,HttpStatusCode.BadRequest);
            var token=(await result.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString()!;
            client.DefaultRequestHeaders.Authorization=new("Bearer",token);
            if(await client.GetStringAsync("/me")!=role)throw new Exception("Incorrect panel");
            await db.Set<Sessions>().ExecuteUpdateAsync(s=>s.SetProperty(r=>r.RevokedUtc,DateTime.UtcNow));
            if(await client.GetStringAsync("/me")!="")throw new Exception("Revoked access");
        }
        const string mobile="09121234567";
        async Task<string> AuthenticateHost(string path)
        {
            var start=await client.PostAsJsonAsync(path+"/request",new {phone=mobile});
            var challenge=(await start.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("challenge").GetGuid();
            var payload=new { phone=mobile,challenge,code=sms.lastCode,password };
            if ((await client.PostAsJsonAsync("admin/verify",payload)).IsSuccessStatusCode)
                throw new Exception("Owner granted administrator access");
            var result=await client.PostAsJsonAsync(path+"/verify",payload);
            result.EnsureSuccessStatusCode();
            var token=(await result.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString()!;
            if ((await client.PostAsJsonAsync(path+"/verify",payload)).IsSuccessStatusCode)
                throw new Exception("Owner code replay accepted");
            client.DefaultRequestHeaders.Authorization=new("Bearer",token);
            return await client.GetStringAsync("/me");
        }
        if (await AuthenticateHost("host/signup")!="host-initial" || await AuthenticateHost("host")!="host-mfa")
            throw new Exception("Owner signup and subsequent login failed");
        if (!await db.Set<Jaman.Domain.HostEnrollment>().AnyAsync(h=>h.SelfService && h.PanelPasswordHash!=null) ||
            await db.Set<HostProfiles>().AnyAsync(h=>h.VerifiedUtc!=null)) throw new Exception("Owner verification bypassed");
        Console.WriteLine("PASS owner self-registration, verification required, password and OTP reauthentication");
        Console.WriteLine("PASS panel OTP, password, role binding, single use and revocation");
    }
}
