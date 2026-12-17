public static class WebTransport
{
    public static bool Allows(HttpRequest request)
    {
        if (request.IsHttps) return true;
        if (!HttpMethods.IsGet(request.Method) || request.Headers.ContainsKey("Authorization")
            || request.Headers.ContainsKey("Cookie")) return false;
        var path = request.Path.Value;
        return path is "/api/v1/mode" or "/api/v1/content" or "/api/v1/blog" or "/api/v1/blog/map"
            || (path != null && path.StartsWith("/api/v1/blog/image/", StringComparison.Ordinal)
                && Guid.TryParseExact(path["/api/v1/blog/image/".Length..], "D", out _));
    }
}
