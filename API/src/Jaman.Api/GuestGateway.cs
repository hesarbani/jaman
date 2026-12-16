using System.Text.Json;
using Jaman.Application.Stays;
using Jaman.Domain.Platform;

internal sealed class GuestGateway : IGuestGateway
{
    readonly IHttpClientFactory clients;
    readonly string? merchant;
    readonly string? origin;
    public string Provider {get;}
    public bool Enabled {get;}
    public bool Sandbox {get;}
    public bool Simulated {get;}

    public GuestGateway(IConfiguration config,IHttpClientFactory clients,bool development,bool demo,string[] origins,bool production,bool testDb=false)
    {
        this.clients=clients;
        var mode=config["Payments:Provider"]??(demo?"Simulation":"Disabled");
        Simulated=development && (demo||testDb) && mode=="Simulation";
        Sandbox=Simulated||development && mode=="ZarinPalSandbox";
        Provider=Simulated?"Jaman-Demo":Sandbox?"ZarinPal-Test":"ZarinPal";
        merchant=config["Payments:MerchantId"];
        origin=config["Payments:GuestOrigin"];
        Enabled=Simulated || (mode=="ZarinPal"&&production&&!development&&!demo||mode=="ZarinPalSandbox"&&development&&(demo||testDb))
            && config.GetValue<bool>("Payments:Enabled") && Guid.TryParseExact(merchant,"D",out var key)&&key!=Guid.Empty
            && Uri.TryCreate(origin,UriKind.Absolute,out var uri) && uri.Scheme=="https" && uri.UserInfo==""
            && origin==uri.GetLeftPart(UriPartial.Authority) && (development||origins.Contains(origin));
    }

    static bool Valid(string? authority)=>authority is {Length:36} && authority.All(char.IsAsciiLetterOrDigit);
    public string? Redirect(string authority)=>!Enabled||Simulated||!Valid(authority)?null:
        (Sandbox?"https://sandbox.zarinpal.com":"https://www.zarinpal.com")+"/pg/StartPay/"+authority;

    async Task<JsonElement?> Send(string action,object input,CancellationToken ct)
    {
        var host=Sandbox?"https://sandbox.zarinpal.com":"https://api.zarinpal.com";
        try
        {
            using var client=clients.CreateClient("guest-payment");
            using var response=await client.PostAsJsonAsync(host+"/pg/v4/payment/"+action+".json",input,ct);
            if(!response.IsSuccessStatusCode&&(int)response.StatusCode!=400)return null;
            var body=await response.Content.ReadFromJsonAsync<JsonElement>(ct);
            if(body.ValueKind!=JsonValueKind.Object)return null;
            if(body.TryGetProperty("errors",out var errors)&&errors.ValueKind==JsonValueKind.Object)
                return Code(errors)==-51?errors:null;
            if(response.IsSuccessStatusCode&&body.TryGetProperty("data",out var data)&&data.ValueKind==JsonValueKind.Object)
                return data;
        }
        catch(Exception ex) when(ex is HttpRequestException or JsonException or TaskCanceledException or NotSupportedException){}
        return null;
    }
    static int Code(JsonElement data)=>data.TryGetProperty("code",out var x)&&x.ValueKind==JsonValueKind.Number&&x.TryGetInt32(out var n)?n:0;

    public async Task<string?> Create(Payments p,CancellationToken ct)
    {
        if(!Enabled)return null;
        if(Simulated)return "SIM-"+p.Id.ToString("N");
        var data=await Send("request",new{merchant_id=merchant,amount=p.AmountIrr,currency="IRR",
            description="پرداخت رزرو جامان "+p.BookingId.ToString("N"),
            callback_url=origin+"/payment/"+p.BookingId+"?attempt="+p.Id},ct);
        return data is {} d&&Code(d)==100&&d.TryGetProperty("authority",out var token)&&token.ValueKind==JsonValueKind.String
            &&Valid(token.GetString())?token.GetString():null;
    }

    public async Task<GatewayResult> Verify(Payments p,string authority,string? simulation,CancellationToken ct)
    {
        if(!Enabled||Provider!=p.Provider)return new("unknown");
        if(Simulated&&authority=="SIM-"+p.Id.ToString("N"))
            return simulation switch{
                "success"=>new("paid","TEST-"+p.Id.ToString("N")),
                "failed" or "cancel"=>new("failed"),
                _=>new("unknown")
            };
        if(Simulated||!Valid(authority)||simulation!=null)return new("unknown");
        var data=await Send("verify",new{merchant_id=merchant,amount=p.AmountIrr,authority},ct);
        if(data is not {} d)return new("unknown");
        // An incomplete payment can still be open in another browser tab.
        // Never allow a second charge solely because an early verification returned -51.
        if(Code(d)==-51)return new("unknown");
        if(Code(d) is not (100 or 101)||!d.TryGetProperty("ref_id",out var id)||
            !long.TryParse(id.ToString(),out var reference)||reference<=0)return new("unknown");
        if(d.TryGetProperty("amount",out var amount)&&amount.ToString()!=p.AmountIrr.ToString()||
           d.TryGetProperty("currency",out var currency)&&currency.ToString()!="IRR"||
           d.TryGetProperty("authority",out var token)&&token.ToString()!=authority)return new("unknown");
        return new("paid",reference.ToString(System.Globalization.CultureInfo.InvariantCulture));
    }
}
