using Microsoft.Data.SqlClient;

internal static class ProductionSettings
{
    internal static void ValidateDatabase(IConfiguration config, string connection)
    {
        SqlConnectionStringBuilder sql;
        try { sql = new(connection); }
        catch (Exception e) when (e is ArgumentException or FormatException or NotSupportedException)
        {
            throw new InvalidOperationException("Invalid ConnectionStrings__Jaman.");
        }
        if (string.IsNullOrWhiteSpace(sql.DataSource) || string.IsNullOrWhiteSpace(sql.InitialCatalog)
            || sql.DataSource.Trim().StartsWith("(localdb)", StringComparison.OrdinalIgnoreCase)
            || sql.InitialCatalog.Trim().Equals("JamanDemo", StringComparison.OrdinalIgnoreCase)
            || sql.InitialCatalog.Trim().StartsWith("JamanCheck_", StringComparison.OrdinalIgnoreCase)
            || sql.AttachDBFilename.Length != 0 || sql.TrustServerCertificate
            || sql.Encrypt == SqlConnectionEncryptOption.Optional)
            throw new InvalidOperationException("Production requires encrypted SQL Server with a verified certificate and named database.");

        string[] testFlags = ["Otp:TestMode", "SqlDemo", "FinanceDemo", "RefundDemo", "PayoutDemo",
            "ReconciliationDemo", "ReviewDemo", "CampaignDemo", "DisputeDemo"];
        if (testFlags.Any(flag => config.GetValue<bool>(flag))
            || config["Payments:Provider"] is "Simulation" or "ZarinPalSandbox")
            throw new InvalidOperationException("Test providers are forbidden on a deployed server.");
    }

    internal static void Validate(IConfiguration config, string connection)
    {
        ValidateDatabase(config, connection);
        if (config["HostVerification:HashKey"]?.Trim() is not { Length: >= 32 }
            || config["HostVerification:HashKey"] == config["Otp:HashKey"]
            || config["HostVerification:HashKey"] == "development-only-jaman-enrollment-key")
            throw new InvalidOperationException("Set a distinct HostVerification:HashKey.");
        if (config["Otp:HashKey"]?.Trim() is not { Length: >= 32 })
            throw new InvalidOperationException("Configure production Otp:HashKey.");
        if (GuestSms.IsKavenegar(config))
        {
            GuestSms.ValidateLookup(config);
            return;
        }
        if (!string.IsNullOrEmpty(config["Otp:Provider"]))
            throw new InvalidOperationException("Unknown Otp:Provider.");
        if (!Uri.TryCreate(config["Otp:Endpoint"], UriKind.Absolute, out var uri)
            || uri.Scheme != "https" || uri.IsLoopback || uri.UserInfo + uri.Query + uri.Fragment != ""
            || string.IsNullOrWhiteSpace(config["Otp:ApiKey"]))
            throw new InvalidOperationException("Configure production Otp:Endpoint, Otp:ApiKey and Otp:HashKey.");
    }
}
