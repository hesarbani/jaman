using System.Net;
using Microsoft.Data.SqlClient;
using Jaman.Application.Stays;
using Jaman.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

internal static class InstallationChecks
{
    // Never fall back to diagnostics for a partially configured installation.
    internal static bool Enabled(IConfiguration config) =>
        config.GetValue<bool>("AllowUnconfiguredHealthChecks") &&
        !config.GetValue<bool>("LocalDemo") &&
        !new[] { "Identity", "Accounts", "Otp", "HostVerification", "PanelLogin" }
            .Any(name => config.GetSection(name).Exists());

    internal static async Task Run(WebApplicationBuilder builder, string connection)
    {
        var localPublic = builder.Configuration.GetValue<bool>("JamanLocalPublic");
        if (localPublic)
        {
            if (!Enabled(builder.Configuration) || !SupportsLocal(new(connection)))
                throw new InvalidOperationException("IISLocalPublic requires an unconfigured Windows installation with local Jaman and integrated authentication.");
            builder.Services.AddDbContext<JamanDbContext>(o => o.UseSqlServer(LocalSql().ConnectionString)
                .UseQueryTrackingBehavior(QueryTrackingBehavior.NoTracking));
            builder.Services.AddSingleton(TimeProvider.System);
            builder.Services.AddScoped<IStayStore>(sp => sp.GetRequiredService<JamanDbContext>());
            builder.Services.AddScoped<WorkspaceHandler>();
            builder.Services.AddScoped<GuestConditionsHandler>();
            builder.Services.AddSingleton(new RequestPolicy(TimeSpan.FromDays(1)));
            builder.Services.AddScoped<IContentStore>(sp=>sp.GetRequiredService<JamanDbContext>());
            builder.Services.AddScoped<ContentHandler>();
            builder.Services.AddScoped<IBlogStore>(sp=>sp.GetRequiredService<JamanDbContext>());
            builder.Services.AddScoped<BlogHandler>();
        }
        var app = builder.Build();
        var mode = localPublic ? "public_only" : "setup_required";
        app.Logger.LogWarning("Limited installation mode {Mode}. Authenticated operations disabled.", mode);
        app.Use(async (context, next) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            await next();
        });
        if (localPublic)
        {
            app.MapGet("/", () => Results.Ok(new { status = mode, version = typeof(InstallationChecks).Assembly.GetName().Version!.ToString(3) }));
            app.MapGet("/api/v1/mode", () => new { demo = false, publicOnly = true });
            var pages = app.MapGroup("/api/v1");
            pages.AddEndpointFilter(async (ctx, next) =>
            {
                var http = ctx.HttpContext;
                var db = http.RequestServices.GetRequiredService<JamanDbContext>();
                try
                {
                    await db.Database.OpenConnectionAsync(http.RequestAborted);
                    await using var check = db.Database.GetDbConnection().CreateCommand();
                    check.CommandText = "SELECT CONNECTIONPROPERTY('net_transport')";
                    if (!string.Equals(await check.ExecuteScalarAsync(http.RequestAborted) as string, "Shared memory", StringComparison.OrdinalIgnoreCase))
                        return Results.StatusCode(503);
                    return await next(ctx);
                }
                catch (RequestError e) { return Results.Json(new {message=e.Message}, statusCode:e.Code); }
                catch (SqlException e)
                {
                    app.Logger.LogWarning("Public content SQL error {Number}", e.Number);
                    return Results.StatusCode(503);
                }
            });
            pages.MapPublicContent();
        }
        else app.MapGet("/", () => Results.Json(new { status = mode }, statusCode: 503));
        app.MapGet("/api/v1/health/live", () => Results.Ok(new { status = "live", mode }));
        app.MapGet("/api/v1/health/ready", () => Results.StatusCode(503));
        async Task<IResult> CheckDatabase(HttpContext context, bool sharedMemory)
        {
            var peer = context.Connection.RemoteIpAddress;
            if (peer == null || (!IPAddress.IsLoopback(peer) &&
                !peer.MapToIPv6().Equals(context.Connection.LocalIpAddress?.MapToIPv6())))
                return Results.NotFound();

            var sql = new SqlConnectionStringBuilder(connection) { ConnectTimeout = 5, ConnectRetryCount = 0 };
            if (sharedMemory)
            {
                if (!SupportsLocal(sql)) return Results.NotFound();
                sql = LocalSql();
            }
            await using var db = new SqlConnection(sql.ConnectionString);
            try
            {
                await db.OpenAsync(context.RequestAborted);
                await using var command = db.CreateCommand();
                command.CommandTimeout = 5;
                if (sharedMemory)
                {
                    command.CommandText = "SELECT CONNECTIONPROPERTY('net_transport')";
                    var transport = await command.ExecuteScalarAsync(context.RequestAborted);
                    if (!string.Equals(transport as string, "Shared memory", StringComparison.OrdinalIgnoreCase))
                        return Results.Json(new { status = "unexpected_transport" }, statusCode: 503);
                }
                command.CommandText = "SELECT TOP (0) Id FROM dbo.Stays";
                await command.ExecuteNonQueryAsync(context.RequestAborted);
                if (sharedMemory)
                    return Results.Ok(new { status = "local_readable", transport = "shared_memory", certificateVerified = false });
                return Results.Ok(new { status = "readable" });
            }
            catch (SqlException error)
            {
                app.Logger.LogWarning("Installation SQL check failed with SQL error {Number}", error.Number);
                return Results.Json(new { status = "database_unavailable", number = error.Number }, statusCode: 503);
            }
        }
        Func<HttpContext, Task<IResult>> primaryProbe = context => CheckDatabase(context, false);
        Func<HttpContext, Task<IResult>> localProbe = context => CheckDatabase(context, true);
        app.MapGet("/api/v1/health/database", primaryProbe);
        app.MapGet("/api/v1/health/database-local", localProbe);
        app.MapFallback("/{**path}", () => Results.StatusCode(503));
        await app.RunAsync();
    }

    static bool SupportsLocal(SqlConnectionStringBuilder sql) =>
        OperatingSystem.IsWindows() && sql.IntegratedSecurity && sql.DataSource == "localhost" &&
        sql.InitialCatalog == "Jaman" && string.IsNullOrEmpty(sql.FailoverPartner) &&
        sql.Encrypt != SqlConnectionEncryptOption.Strict;

    static SqlConnectionStringBuilder LocalSql() => new()
    {
        DataSource = "lpc:localhost", InitialCatalog = "Jaman", IntegratedSecurity = true,
        Encrypt = SqlConnectionEncryptOption.Mandatory, TrustServerCertificate = true,
        ConnectTimeout = 5, ConnectRetryCount = 0, Pooling = false
    };
}
