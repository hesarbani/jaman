using Microsoft.AspNetCore.DataProtection;
using Jaman.Application.Stays;
using Jaman.Domain.Platform;
using Jaman.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using Microsoft.IdentityModel.JsonWebTokens;
using System.Security.Cryptography;
using System.Net;
using System.Net.Http.Headers;

await LookupChecks.Run();
var transportRequest = new DefaultHttpContext().Request;
transportRequest.Scheme = "http";
transportRequest.Method = "GET";
foreach (var resource in new[] { "mode", "content", "blog", "blog/map", "blog/image/" + Guid.NewGuid() })
{
    transportRequest.Path = "/api/v1/" + resource;
    if (!WebTransport.Allows(transportRequest)) throw new Exception("Public HTTP GET denied");
}
foreach (var header in new[] { "Authorization", "Cookie" })
{
    transportRequest.Headers[header] = "test";
    if (WebTransport.Allows(transportRequest)) throw new Exception("HTTP credential accepted");
    transportRequest.Headers.Remove(header);
}
transportRequest.Path = "/api/v1/workspace";
if (WebTransport.Allows(transportRequest)) throw new Exception("HTTP workspace accepted");
transportRequest.Method = "POST";
transportRequest.Path = "/api/v1/auth/otp/request";
if (WebTransport.Allows(transportRequest)) throw new Exception("HTTP OTP accepted");
var transportConnection = transportRequest.HttpContext.Connection;
transportConnection.LocalIpAddress = IPAddress.Parse("192.168.100.100");
transportConnection.LocalPort = 1725;
transportConnection.RemoteIpAddress = IPAddress.Parse("192.168.100.101");
transportRequest.Headers["X-Forwarded-For"] = "192.168.100.100";
if (WebTransport.Allows(transportRequest)) throw new Exception("Remote HTTP OTP accepted");
transportConnection.RemoteIpAddress = IPAddress.Parse("::ffff:192.168.100.100");
if (!WebTransport.Allows(transportRequest)) throw new Exception("Local IIS API denied");
transportConnection.LocalPort = 80;
if (WebTransport.Allows(transportRequest)) throw new Exception("Incorrect API port accepted");
transportRequest.Scheme = "https";
if (!WebTransport.Allows(transportRequest)) throw new Exception("HTTPS denied");
Console.WriteLine("PASS public HTTP reads, HTTPS and same-machine IIS API");

const string issuer = "https://issuer.invalid";
var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = "Production" });
builder.WebHost.UseUrls("http://127.0.0.1:0");
builder.Logging.ClearProviders();
builder.Configuration.Sources.Clear();
builder.Configuration.AddInMemoryCollection(new Dictionary<string,string?>{
    ["Identity:HostRegistration"]="true", ["HostVerification:HashKey"]=Guid.NewGuid().ToString("N"),
    ["Identity:Authority"]=issuer, ["Identity:Audience"]="public-api", ["Identity:AdminAudience"]="admin-api",
    ["Accounts:0:Id"]="manager",["Accounts:0:Name"]="Manager",["Accounts:0:Role"]="admin",["Accounts:0:Subject"]="subject-1",
    ["Accounts:1:Id"]="traveler",["Accounts:1:Name"]="Traveler",["Accounts:1:Role"]="guest",["Accounts:1:Subject"]="subject-2"
});
var access = new Access(builder,false);
using var rsa=RSA.Create(2048);
var key=new RsaSecurityKey(rsa){KeyId="test-only"};
builder.Services.Configure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme,o=>{
    o.Configuration=new OpenIdConnectConfiguration {Issuer=issuer};
    o.Configuration.SigningKeys.Add(key);
});
SQLitePCL.raw.SetProvider(new SQLitePCL.SQLite3Provider_winsqlite3());
await PanelChecks.Run();
await SmsChecks.Run();
await using var dbConnection = new Microsoft.Data.Sqlite.SqliteConnection("Data Source=:memory:");
await dbConnection.OpenAsync();
if(args.Contains("--localdb"))
{
    var enrollmentDb=@"Server=(localdb)\MSSQLLocalDB;Database=JamanEnrollment_"+Guid.NewGuid().ToString("N")+";Integrated Security=True;TrustServerCertificate=True";
    builder.Services.AddDbContext<JamanDbContext>(o=>o.UseSqlServer(enrollmentDb));
}
else builder.Services.AddDbContext<JamanDbContext>(o=>o.UseSqlite(dbConnection));
builder.Services.AddJamanEndpoints();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton(new RolePolicy(["manager"],["manager"],new([]),new([],[])));
builder.Services.AddSingleton<IFinanceWorkbook,FinanceWorkbook>();
builder.Services.AddSingleton<IIntegrationProbe,IntegrationProbe>();
builder.Services.AddSingleton<SystemMetrics>();
builder.Services.AddSingleton<IAiGateway,AiGateway>();
builder.Services.AddDataProtection().UseEphemeralDataProtectionProvider();
builder.Services.AddSingleton<IHostVault,HostVault>();
builder.Services.AddSingleton(new BackupOptions(null,null,0));
builder.Services.AddSingleton(new NotificationDirectory(access.Accounts.ToDictionary(x=>x.Id,x=>x.Role)));
builder.Services.AddSingleton(new CampaignPolicy(false));
builder.Services.AddSingleton<IReportWorkbook,ReportWorkbook>();
builder.Services.AddSingleton(new RefundPolicy(true,false));
builder.Services.AddSingleton(new PayoutPolicy(true,0));
builder.Services.AddSingleton(new CommissionPolicy(false));
builder.Services.AddSingleton(new WalletPolicy(null));
await using var app=builder.Build();
await using (var scope=app.Services.CreateAsyncScope())
{
    var db=scope.ServiceProvider.GetRequiredService<JamanDbContext>();
    await db.Database.EnsureCreatedAsync();
    db.Add(new Users{Id="manager",DisplayName="Manager",Enabled=true,CreatedUtc=DateTime.UtcNow});
    db.Add(new Roles{Id="host",Name="Host"});
    db.Add(new Permissions{Id="host.workspace",Name="Host workspace"});
    db.Add(new RolePermissions{RoleId="host",PermissionId="host.workspace"});
    db.Add(new Roles{Id="admin",Name="Admin"});
    db.Add(new Permissions{Id="admin.workspace",Name="Admin workspace"});
    db.Add(new RolePermissions{RoleId="admin",PermissionId="admin.workspace"});
    db.Add(new UserRoles{UserId="manager",RoleId="admin"});
    db.Add(new Identities{UserId="manager",Issuer=issuer,Subject="subject-1"});
    await db.SeedRoles();
    await db.SaveChangesAsync();
    await IntegrationMonitorChecks.Run(db);
    await MonitoringChecks.Run(db);
}
app.MapGroup("/api/v1").MapStayEndpoints(access,false);
access.Use(app);
app.MapGet("/",(HttpContext context)=>access.Resolve(context) is { } actor
    ? Results.Text(actor.Role) : Results.Unauthorized());
await app.StartAsync();
using var client=new HttpClient { BaseAddress=new Uri(app.Urls.Single()) };
async Task Verify(string subject,string audience,bool mfa,string? expected,int lifetime=300)
{
    var token=new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor{
        Issuer=issuer,Audience=audience,Expires=DateTime.UtcNow.AddSeconds(lifetime),
        IssuedAt=DateTime.UtcNow.AddHours(-1),NotBefore=DateTime.UtcNow.AddHours(-1),
        SigningCredentials=new SigningCredentials(key,SecurityAlgorithms.RsaSha256),
        Claims=new Dictionary<string,object>{{"sub",subject},{"amr",new[]{mfa?"mfa":"pwd"}}}
    });
    client.DefaultRequestHeaders.Authorization=new AuthenticationHeaderValue("Bearer",token);
    var response=await client.GetAsync("/");
    if(expected==null ? response.StatusCode!=HttpStatusCode.Unauthorized :
        !response.IsSuccessStatusCode || await response.Content.ReadAsStringAsync()!=expected)
        throw new Exception($"Unexpected access result for {subject}/{audience}: {response.StatusCode}");
}
await Verify("subject-1","admin-api",true,"admin");
await Verify("subject-2","public-api",false,"guest");
await Verify("subject-1","admin-api",false,null);
await Verify("subject-1","public-api",true,null);
await Verify("subject-2","admin-api",true,null);
await Verify("unknown","public-api",true,null);
await Verify("subject-2","public-api",false,null,-300);
Console.WriteLine("PASS: signed identities, separate audiences, administrator MFA, unknown and expired sessions");
async Task CheckRoleWrite(int? age, HttpStatusCode expected)
{
    var claims = new Dictionary<string,object>{{"sub","subject-1"},{"amr",new[]{"mfa"}}};
    if (age.HasValue) claims["auth_time"]=DateTimeOffset.UtcNow.ToUnixTimeSeconds()-age.Value;
    var token=new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor{
        Issuer=issuer, Audience="admin-api", Expires=DateTime.UtcNow.AddMinutes(2),
        SigningCredentials=new SigningCredentials(key,SecurityAlgorithms.RsaSha256), Claims=claims
    });
    client.DefaultRequestHeaders.Authorization=new AuthenticationHeaderValue("Bearer",token);
    foreach(var change in new[]{new {service="sms",mode="production",action="test",reason="check connection",confirm=true},
                                 new {service="sms",mode="sandbox",action="rotate",reason="rotate access",confirm=true}})
    {
        var test=await client.PutAsJsonAsync("/api/v1/admin/integrations",change);
        var required=expected==HttpStatusCode.OK?(change.action=="rotate"?HttpStatusCode.BadRequest:HttpStatusCode.Conflict):expected;
        if(test.StatusCode!=required)throw new Exception($"Unexpected integration access {age}: {test.StatusCode}");
    }
    var ai=await client.PutAsJsonAsync("/api/v1/admin/ai",new {feature="price",action="configure",revision=0,reason="configure check",confirm=true});
    if(ai.StatusCode!=(expected==HttpStatusCode.OK?HttpStatusCode.BadRequest:expected))throw new Exception($"Unexpected ai access {ai.StatusCode}");
    var backup=await client.PutAsJsonAsync("/api/v1/admin/backup",new {action="restore",sourceId=Guid.NewGuid(),reason="restore check"});
    if(backup.StatusCode!=(expected==HttpStatusCode.OK?HttpStatusCode.Conflict:expected))throw new Exception($"Unexpected backup access {backup.StatusCode}");
    var report=await client.PutAsJsonAsync("/api/v1/admin/financial-reports/export",new {mode="full",reason="Report test"});
    if(report.StatusCode!=(expected==HttpStatusCode.OK?HttpStatusCode.BadRequest:expected))throw new Exception($"Unexpected report access {report.StatusCode}");
    var bank=await client.PutAsJsonAsync("/api/v1/admin/reconciliation",new {id=Guid.NewGuid(),action="close",reason="Bank test"});
    if(bank.StatusCode!=(expected==HttpStatusCode.OK?HttpStatusCode.BadRequest:expected))throw new Exception($"Unexpected reconciliation access {bank.StatusCode}");
    var refund=await client.PutAsJsonAsync("/api/v1/admin/refunds",new {id=Guid.NewGuid(),action="approve",reason="Refund test"});
    if(refund.StatusCode!=(expected==HttpStatusCode.OK?HttpStatusCode.BadRequest:expected))throw new Exception($"Unexpected refund access {refund.StatusCode}");
    var payout=await client.PutAsJsonAsync("/api/v1/admin/payouts",new {id=Guid.NewGuid(),action="review",reason="Payout test"});
    if(payout.StatusCode!=(expected==HttpStatusCode.OK?HttpStatusCode.BadRequest:expected))throw new Exception($"Unexpected payout access {payout.StatusCode}");
    var commission=await client.PutAsJsonAsync("/api/v1/admin/commissions",new {id=Guid.NewGuid(),action="propose",reason="Commission test"});
    if(commission.StatusCode!=(expected==HttpStatusCode.OK?HttpStatusCode.BadRequest:expected))throw new Exception($"Unexpected commission access {commission.StatusCode}");
    var wallet=await client.PutAsJsonAsync("/api/v1/admin/wallets/change",new {id=Guid.NewGuid(),action="freeze",reason="Wallet test"});
    if(wallet.StatusCode!=(expected==HttpStatusCode.OK?HttpStatusCode.BadRequest:expected))throw new Exception($"Unexpected wallet access {wallet.StatusCode}");
    var finance=await client.PutAsJsonAsync("/api/v1/admin/payments/export",new {
        filter=new {view="transactions"},reason="Finance access test"
    });
    if(finance.StatusCode!=(expected==HttpStatusCode.OK?HttpStatusCode.BadRequest:expected))
        throw new Exception($"Unexpected finance access {age}: {finance.StatusCode}");
    var export=await client.PutAsJsonAsync("/api/v1/admin/activity/export",new {
        filter=new {category="session"},reason="Audit access test"
    });
    if(export.StatusCode!=expected)throw new Exception($"Unexpected audit export access {age}: {export.StatusCode}");
    var result=await client.PutAsJsonAsync("/api/v1/admin/roles",new {
        operation="create",revision=0,name="Test role",permissions=new[]{"hosts.read"},reason="Role verification"
    });
    if(result.StatusCode!=expected) throw new Exception($"Unexpected role access result {age}: {result.StatusCode}");
}
await CheckRoleWrite(null,HttpStatusCode.Forbidden);
await CheckRoleWrite(1200,HttpStatusCode.Forbidden);
await CheckRoleWrite(-300,HttpStatusCode.Forbidden);
await CheckRoleWrite(30,HttpStatusCode.OK);
Console.WriteLine("PASS integration production checks, key rotation, signed CSV exports and role updates require a recent authentication time");
var logout=await client.PostAsync("/api/v1/auth/logout",null);
if(logout.StatusCode!=HttpStatusCode.NoContent) throw new Exception($"Logout failed {logout.StatusCode}");
client.DefaultRequestHeaders.Add("X-Jaman-Demo",Guid.NewGuid().ToString());
client.DefaultRequestHeaders.Add("X-Jaman-Device",Guid.NewGuid().ToString());
if((await client.GetAsync("/api/v1/auth/check")).StatusCode!=HttpStatusCode.Unauthorized)
    throw new Exception("Revoked JWT accepted after changing client labels");
Console.WriteLine("PASS revoked signed token remains invalid after changing device labels");
await HostChecks.Run(client,issuer,key,app.Services);
await app.StopAsync();
