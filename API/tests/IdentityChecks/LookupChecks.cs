using Jaman.Application.Stays;
using System.Net;
using Microsoft.AspNetCore.WebUtilities;

sealed class LookupChecks : HttpMessageHandler, IHttpClientFactory
{
    private string body = """{"return":{"status":200},"entries":[{"messageid":123}]}""";
    private int calls;
    public HttpClient CreateClient(string name) => new(this, disposeHandler:false);

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        var fields = QueryHelpers.ParseQuery(await request.Content!.ReadAsStringAsync(ct));
        if (request.RequestUri?.AbsoluteUri != "https://api.kavenegar.com/v1/test-only/verify/lookup.json" ||
            request.Method != HttpMethod.Post || request.Headers.Authorization != null ||
            fields["receptor"] != "09120000000" || fields["token"] != "001234" ||
            fields["template"] != "VerificationSms" || fields["type"] != "sms")
            throw new Exception("Invalid VerifyLookup request");
        calls++;
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body) };
    }

    public static async Task Run()
    {
        using var handler = new LookupChecks();
        var config = new ConfigurationManager
        {
            ["Otp:Provider"] = "Kavenegar", ["Otp:ApiKey"] = "test-only"
        };
        var sms = new GuestSms(config, handler, new OtpOptions(false, null));
        Task Send() => sms.Send("+989120000000", "001234", Guid.NewGuid(), CancellationToken.None);
        await Send();
        config["Otp:Template"] = "jamanVerificationSms";
        await Send();
        config["Otp:Template"] = "VerificationSms";
        await Send();
        foreach (var response in new[] {
            """{"return":{"status":401},"entries":[{}]}""",
            """{"return":{"status":200},"entries":[]}"""
        })
        {
            handler.body = response;
            try { await Send(); }
            catch (InvalidOperationException) { continue; }
            throw new Exception("Accepted rejected SMS");
        }
        if (handler.calls != 5) throw new Exception("Unexpected SMS request count");
        Console.WriteLine("PASS: Kavenegar VerifyLookup with stub transport");
    }
}
