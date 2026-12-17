using System.Net;
using Microsoft.Data.SqlClient;

internal static class InstallationChecks
{
    // Never fall back to diagnostics for a partially configured installation.
    internal static bool Enabled(IConfiguration config) =>
        config.GetValue<bool>("AllowUnconfiguredHealthChecks") &&
        !config.GetValue<bool>("LocalDemo") &&
        !new[] { "Identity", "Accounts", "Otp", "HostVerification" }
            .Any(name => config.GetSection(name).Exists());

    internal static async Task Run(WebApplicationBuilder builder, string connection)
    {
        var app = builder.Build();
        app.Logger.LogWarning("Installation checks only. Configure Identity, Accounts, Otp and HostVerification to enable Jaman.");
        app.Use(async (context, next) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            await next();
        });
        app.MapGet("/", () => Results.Json(new { status = "setup_required" }, statusCode: 503));
        app.MapGet("/api/v1/health/live", () => Results.Ok(new { status = "live", mode = "setup_required" }));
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
                if (!OperatingSystem.IsWindows() || !sql.IntegratedSecurity ||
                    sql.DataSource != "localhost" || sql.InitialCatalog != "Jaman" ||
                    !string.IsNullOrEmpty(sql.FailoverPartner) || sql.Encrypt == SqlConnectionEncryptOption.Strict)
                    return Results.NotFound();

                // Isolated installation probe only. Never reuse credentials, aliases or failover settings.
                sql = new SqlConnectionStringBuilder
                {
                    DataSource = "lpc:localhost", InitialCatalog = "Jaman", IntegratedSecurity = true,
                    Encrypt = SqlConnectionEncryptOption.Mandatory, TrustServerCertificate = true,
                    ConnectTimeout = 5, ConnectRetryCount = 0, Pooling = false
                };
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
}
