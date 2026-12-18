public static class WebTransport
{
    private static readonly System.Net.IPAddress LocalApi = System.Net.IPAddress.Parse("192.168.100.100").MapToIPv6();

    public static bool Allows(HttpRequest request)
    {
        if (request.IsHttps) return true;
        var connection = request.HttpContext.Connection;
        if (connection.LocalPort == 1725 &&
            LocalApi.Equals(connection.LocalIpAddress?.MapToIPv6()) &&
            LocalApi.Equals(connection.RemoteIpAddress?.MapToIPv6())) return true;
        if (!HttpMethods.IsGet(request.Method) || request.Headers.ContainsKey("Authorization")
            || request.Headers.ContainsKey("Cookie")) return false;
        var path = request.Path.Value;
        return path is "/" or "/api/v1/mode" or "/api/v1/content" or "/api/v1/blog" or "/api/v1/blog/map"
            || path == "/api/v1/catalog" || path?.StartsWith("/api/v1/catalog/", StringComparison.Ordinal) == true
            || (path != null && path.StartsWith("/api/v1/blog/image/", StringComparison.Ordinal)
                && Guid.TryParseExact(path["/api/v1/blog/image/".Length..], "D", out _));
    }
}
