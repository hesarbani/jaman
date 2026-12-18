using Jaman.Application.Stays;
using Jaman.Application.Properties.Commands;
using Jaman.Application.Properties.Queries;
using Jaman.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
if (builder.Configuration.GetValue<bool>("JamanPanelConfig"))
{
    if (!OperatingSystem.IsWindows() || builder.Configuration.GetValue<bool>("JamanLocalPublic"))
        throw new InvalidOperationException("JamanPanelConfig requires Windows without JamanLocalPublic.");
    var file = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "JamanLogin", "settings.json");
    builder.Configuration.AddJsonFile(file, optional:false, reloadOnChange:false);
    if (!builder.Configuration.GetValue<bool>("PanelLogin:Enabled"))
        throw new InvalidOperationException("Enable PanelLogin in the server login settings.");
}
var connection = builder.Configuration.GetConnectionString("Jaman");
if (string.IsNullOrWhiteSpace(connection))
    throw new InvalidOperationException("Set ConnectionStrings__Jaman.");
var local = builder.Environment.IsDevelopment();
#if !DEBUG
if (local) throw new InvalidOperationException("Development is unavailable in Release builds.");
#endif
var origins = local ? new[] { "http://localhost:3000", "http://localhost:3001", "http://localhost:3002" }
    : builder.Configuration.GetSection("WebOrigins").Get<string[]>() ?? [];
if (!local && origins.Any(o => !Uri.TryCreate(o, UriKind.Absolute, out var uri) ||
    uri.Scheme != "https" || uri.GetLeftPart(UriPartial.Authority) != o || uri.UserInfo.Length != 0))
    throw new InvalidOperationException("WebOrigins must be exact HTTPS origins.");
var demo = builder.Environment.IsDevelopment() && builder.Configuration.GetValue<bool>("LocalDemo");
#if DEBUG
if (demo && builder.Configuration.GetValue<bool>("Otp:LocalDelivery"))
    origins = ["http://127.0.0.1:3400"];
#endif
if (builder.Environment.IsProduction() && (builder.Configuration.GetValue<bool>("JamanLocalPublic") ||
    InstallationChecks.Enabled(builder.Configuration)))
{
    ProductionSettings.ValidateDatabase(builder.Configuration, connection);
    await InstallationChecks.Run(builder, connection);
    return;
}
if (builder.Environment.IsProduction())
    connection = ProductionSettings.ResolveDatabase(builder.Configuration, connection);
var access = new Access(builder, demo);
builder.Services.AddProblemDetails();
builder.WebHost.ConfigureKestrel(o => o.Limits.MaxRequestBodySize = 65536);
builder.Services.Configure<IISServerOptions>(o => o.MaxRequestBodySize = 65536);
#if DEBUG
var sqlDemo = demo && builder.Configuration.GetValue<bool>("SqlDemo");
if (sqlDemo)
{
    var localDb = new Microsoft.Data.SqlClient.SqlConnectionStringBuilder(connection);
    if (!localDb.IntegratedSecurity || localDb.DataSource != @"(localdb)\MSSQLLocalDB" ||
        localDb.InitialCatalog != "JamanDemo" || localDb.AttachDBFilename.Length != 0)
        throw new InvalidOperationException("SqlDemo requires the dedicated JamanDemo LocalDB database.");
}
if (demo && !sqlDemo)
{
    builder.Logging.ClearProviders().AddConsole();
    SQLitePCL.raw.SetProvider(new SQLitePCL.SQLite3Provider_winsqlite3());
    builder.Services.AddDbContext<JamanDbContext>(o => o.UseSqlite("Data Source=jaman-demo-v3.db;Foreign Keys=True"));
}
else
#else
bool sqlDemo = false;
#endif
    builder.Services.AddDbContext<JamanDbContext>(o => o.UseSqlServer(connection));
builder.Services.AddJamanEndpoints();
builder.Services.AddSingleton(TimeProvider.System);
var minutes = builder.Configuration.GetValue<int?>("Booking:ResponseMinutes") ?? (local ? 1440 : 0);
if (minutes is < 1 or > 10080) throw new InvalidOperationException("Set Booking:ResponseMinutes between 1 and 10080.");
if (!local) ProductionSettings.Validate(builder.Configuration, connection);
TimeOnly? checkIn=null;
if(builder.Configuration["Booking:CheckInTehran"] is {Length:>0} value)
{
    if(!TimeOnly.TryParseExact(value,"HH:mm",System.Globalization.CultureInfo.InvariantCulture,
        System.Globalization.DateTimeStyles.None,out var hour))throw new InvalidOperationException("Set Booking:CheckInTehran as HH:mm.");
    checkIn=hour;
}
builder.Services.AddSingleton(new RequestPolicy(TimeSpan.FromMinutes(minutes),checkIn));
builder.Services.AddHostedService<ExpirationWorker>();
string[] Moderators(string key)
{
    var section = builder.Configuration.GetSection("Management:" + key);
    if (section.Exists() || builder.Configuration.GetSection("Management").GetChildren()
        .Any(s=>s.Key.EndsWith("Moderators",StringComparison.OrdinalIgnoreCase)))
        return section.Get<string[]>() ?? [];
    // The initial panel installer stored just one explicitly provisioned super administrator.
    var roots = builder.Configuration.GetSection("Management:SuperAdmins").Get<string[]>() ?? [];
    return access.Panels != null && roots.Length == 1 &&
        access.Accounts.Count(a => a.Role == "admin") == 1 &&
        access.Accounts.Any(a => a.Id == roots[0] && a.Role == "admin") ? roots : [];
}
builder.Services.AddSingleton(new HostModerators(demo ? ["admin","operator"] : Moderators("HostModerators")));
builder.Services.AddSingleton(new AccountModerators(
    demo ? ["admin","operator"] : Moderators("AccountModerators"),
    demo ? ["admin"] : Moderators("AdminModerators")));
builder.Services.AddSingleton(sp => new RolePolicy(
    demo ? ["admin"] : builder.Configuration.GetSection("Management:SuperAdmins").Get<string[]>() ?? [],
    access.Accounts.Where(a=>a.Role=="admin").Select(a=>a.Id).ToArray(),
    sp.GetRequiredService<HostModerators>(), sp.GetRequiredService<AccountModerators>()));
builder.Services.AddSingleton<IFinanceWorkbook,FinanceWorkbook>();
builder.Services.AddHttpClient("guest-payment",c=>{
    c.Timeout=TimeSpan.FromSeconds(9);
    c.MaxResponseContentBufferSize=65536;
}).ConfigurePrimaryHttpMessageHandler(()=>new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false});
builder.Services.AddSingleton<IGuestGateway>(sp=>{
    var mode=builder.Configuration["Payments:Provider"];
    var testDb=false;
    if(local&&!demo&&mode is "Simulation" or "ZarinPalSandbox"){
        var db=new Microsoft.Data.SqlClient.SqlConnectionStringBuilder(connection);
        testDb=db.DataSource.Equals(@"(localdb)\MSSQLLocalDB",StringComparison.OrdinalIgnoreCase)
            && db.InitialCatalog.StartsWith("JamanCheck_",StringComparison.Ordinal)&&db.AttachDBFilename.Length==0;
    }
    return new GuestGateway(builder.Configuration,sp.GetRequiredService<IHttpClientFactory>(),local,demo,origins,builder.Environment.IsProduction(),testDb);
});
builder.Services.AddSingleton<IIntegrationProbe,IntegrationProbe>();
builder.Services.AddSingleton<SystemMetrics>();
builder.Services.AddSingleton<IAiGateway,AiGateway>();
builder.Services.AddDataProtection();
builder.Services.AddScoped<SmsService>();
if (!demo && GuestSms.IsKavenegar(builder.Configuration))
{
    builder.Services.AddSingleton(sp => {
        var payouts = sp.GetRequiredService<PayoutPolicy>();
        return new SmsCapture(minutes, access.Accounts.Where(a=>a.Role=="admin").Select(a=>a.Id).ToArray(),
            builder.Configuration.GetValue<long?>("Sms:LargePayoutIrr"),payouts.Enabled?payouts.DelayDays:null);
    });
    builder.Services.AddHostedService<SmsWorker>();
}
builder.AddGuestLogin(demo);
builder.Services.AddSingleton<IHostVault,HostVault>();
builder.Services.AddHttpClient("bank-match", c =>
{
    c.Timeout = TimeSpan.FromSeconds(8);
    c.MaxResponseContentBufferSize = 16384;
}).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false });
builder.Services.AddSingleton<IBankVerifier>(sp => new BankVerifier(builder.Configuration, sp.GetRequiredService<IHttpClientFactory>(), demo));
builder.Services.AddSingleton(BackupWorker.Configure(builder,demo&&!sqlDemo,connection));
builder.Services.AddHostedService<BackupWorker>();
builder.Services.AddSingleton(new NotificationDirectory(access.Accounts.ToDictionary(x=>x.Id,x=>x.Role)));
builder.Services.AddSingleton(new CampaignPolicy(demo||builder.Configuration.GetValue<bool>("Campaigns:Enabled"),
    builder.Configuration.GetValue<bool?>("Loyalty:Enabled")??demo));
builder.Services.AddSingleton<IReportWorkbook,ReportWorkbook>();
builder.Services.AddSingleton(new RefundPolicy(demo || builder.Configuration.GetValue<bool>("Finance:RefundApprovalEnabled"),demo));
var payoutDays=builder.Configuration.GetValue<int?>("Finance:PayoutDelayDays")??(demo?0:-1);
var payoutEnabled=demo || builder.Configuration.GetValue<bool>("Finance:PayoutApprovalEnabled");
if(payoutEnabled && payoutDays is <0 or >3650)throw new InvalidOperationException("Set Finance:PayoutDelayDays between 0 and 3650.");
builder.Services.AddSingleton(new PayoutPolicy(payoutEnabled,payoutEnabled?payoutDays:0));
builder.Services.AddSingleton(new CommissionPolicy(demo || builder.Configuration.GetValue<bool>("Finance:CommissionEnabled")));
builder.Services.AddSingleton(new WalletPolicy(demo?"DEMO-ADJUSTMENTS":builder.Configuration["Finance:AdjustmentWalletCode"]));
builder.Services.AddHostedService<FraudWorker>();
builder.Services.AddHostedService<IntegrationMonitor>();
builder.Services.AddHostedService<MonitoringWorker>();
builder.Services.AddHostedService<BroadcastWorker>();
builder.Services.AddHostedService<PriceAlertWorker>();
builder.Services.AddCors();
builder.Services.AddOpenApi();

var app = builder.Build();
if (app.Environment.IsProduction() && builder.Configuration.GetValue<bool>("Payments:Enabled")
    && !app.Services.GetRequiredService<IGuestGateway>().Enabled)
    throw new InvalidOperationException("Configure Payments:Provider, MerchantId and an approved GuestOrigin.");
await AccountSetup.Initialize(app.Services, access.Accounts, demo,
    access.Panels == null ? builder.Configuration["Identity:Authority"] : PanelProof.Issuer);
#if DEBUG
if (demo)
{
    app.Use(async (http, next) =>
    {
        if (http.Connection.RemoteIpAddress is not { } ip || !System.Net.IPAddress.IsLoopback(ip))
        { http.Response.StatusCode = 403; return; }
        await next();
    });
    await LocalDemo.Initialize(app.Services);
    if(builder.Configuration.GetValue<bool>("FinanceDemo"))
    {
        await LocalDemo.Finance(app.Services);
        await LocalDemo.WalletSamples(app.Services);
        if(builder.Configuration.GetValue<bool>("RefundDemo"))await LocalDemo.RefundSample(app.Services);
        if(builder.Configuration.GetValue<bool>("PayoutDemo"))await LocalDemo.PayoutSample(app.Services);
        if(builder.Configuration.GetValue<bool>("ReconciliationDemo"))await LocalDemo.BankSample(app.Services);
    }
    await LocalDemo.SeedLocations(app.Services);
    await LocalDemo.SeedAmenities(app.Services);
    if(builder.Configuration.GetValue<bool>("ReviewDemo"))await LocalDemo.SeedReviews(app.Services);
    if(builder.Configuration.GetValue<bool>("CampaignDemo"))await LocalDemo.SeedCampaigns(app.Services);
    if(builder.Configuration.GetValue<bool>("DisputeDemo"))await LocalDemo.SeedDisputes(app.Services);
}
#endif
app.Use(async (http,next)=>{
    if(http.Request.Method=="PUT"&&(http.Request.Path=="/api/v1/admin/blog"||http.Request.Path=="/api/v1/guest/verification"||http.Request.Path=="/api/v1/host/verification"||http.Request.Path=="/api/v1/host/ownership")&&
       http.Features.Get<Microsoft.AspNetCore.Http.Features.IHttpMaxRequestBodySizeFeature>() is {IsReadOnly:false} limit)
        limit.MaxRequestBodySize=1650000;
    if(http.Request.Method=="PUT"&&http.Request.Path=="/api/v1/host/listings"&&
       http.Features.Get<Microsoft.AspNetCore.Http.Features.IHttpMaxRequestBodySizeFeature>() is {IsReadOnly:false} uploads)
        uploads.MaxRequestBodySize=3550000;
    await next();
});
app.UseMiddleware<TrafficRecorder>();
if (!local)
{
    app.UseExceptionHandler();
    app.UseHsts();
    app.Use(async (http, next) =>
    {
        if (!WebTransport.Allows(http.Request)) { http.Response.StatusCode = 400; return; }
        http.Response.Headers["X-Content-Type-Options"] = "nosniff";
        http.Response.Headers["Referrer-Policy"] = "no-referrer";
        http.Response.Headers.CacheControl = "no-store";
        await next();
    });
}
if (origins.Length > 0) app.UseCors(o => o.WithOrigins(origins).WithMethods("GET", "POST", "PUT")
    .WithHeaders("Authorization", "Content-Type", "Idempotency-Key", "X-Jaman-Device", "X-Jaman-Demo", "X-Jaman-App"));
access.Use(app);
var api = app.MapGroup("/api/v1");
app.MapGet("/", () => Results.Ok(new { status = "full", version = typeof(Access).Assembly.GetName().Version!.ToString(3) }));
api.MapStayEndpoints(access, demo);
api.MapGuestLogin(access.Panels);
api.MapGet("/health/live", () => Results.Ok(new { status = "live" }));
api.MapGet("/health/ready", async (JamanDbContext db, CancellationToken token) =>
{
    try
    {
        if (!await db.Database.CanConnectAsync(token)) return Results.StatusCode(503);
        if (db.Database.IsSqlServer() && (await db.Database.GetPendingMigrationsAsync(token)).Any())
            return Results.StatusCode(503);
        await db.Stays.AsNoTracking().Select(x => x.Id).Take(1).ToListAsync(token);
        return Results.Ok();
    }
    catch (System.Data.Common.DbException) { return Results.StatusCode(503); }
});

#if DEBUG
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    var drafts = api.MapGroup("/dev/drafts");
    drafts.MapPost("/", async (CreateDraft command, CreateDraftHandler handler, CancellationToken token) =>
    {
        if (string.IsNullOrWhiteSpace(command.Title) || command.Title.Trim().Length > 150)
            return Results.BadRequest(new { code = "invalid_title" });

        var id = await handler.Handle(command, token);
        return Results.Created($"/api/v1/dev/drafts/{id}", new { id });
    });
    drafts.MapGet("/{id:guid}", async (Guid id, GetDraftHandler handler, CancellationToken token) =>
        await handler.Handle(new GetDraft(id), token) is { } draft
            ? Results.Ok(draft) : Results.NotFound());
}

#endif
app.Run();
