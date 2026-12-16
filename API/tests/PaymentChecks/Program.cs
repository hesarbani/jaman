using System.Net;
using System.Text.Json;
using Jaman.Domain.Platform;

static void Check(bool ok)
{
    if(!ok) throw new Exception("Gateway contract check failed");
}
const string origin = "https://guest.example.test";
var fake = new Offline();
var config = new ConfigurationManager();
var merchant = Guid.NewGuid().ToString();
config["Payments:GuestOrigin"]=origin;
config["Payments:Enabled"]="true";
config["Payments:MerchantId"]=merchant;
GuestGateway Gateway(string mode,bool dev=false,bool demo=false,bool production=false){
    config["Payments:Provider"]=mode;
    return new GuestGateway(config,fake,dev,demo,[origin],production);
}
Check(!Gateway("Simulation",production:true).Enabled);
Check(!Gateway("ZarinPalSandbox",production:true).Enabled);
Check(!Gateway("ZarinPal").Enabled);
Check(!Gateway("ZarinPal",true,true).Enabled);
var gateway=Gateway("ZarinPalSandbox",true,true);
Check(gateway.Enabled && gateway.Sandbox && !gateway.Simulated);
var p=new Payments{Provider=gateway.Provider,BookingId=Guid.NewGuid(),RequestKey="check",AmountIrr=120000,Status="pending"};
var token="A"+new string('1',35);
fake.Reply=new {data=new{code=100,authority=token},errors=Array.Empty<int>()};
Check(await gateway.Create(p,default)==token);
Check(fake.Target?.Host=="sandbox.zarinpal.com");
Check(fake.Input.GetProperty("amount").GetInt64()==p.AmountIrr);
Check(fake.Input.GetProperty("currency").GetString()=="IRR");
Check(fake.Input.GetProperty("callback_url").GetString()==origin+"/payment/"+p.BookingId+"?attempt="+p.Id);
Check(gateway.Redirect(token)=="https://sandbox.zarinpal.com/pg/StartPay/"+token);
Check(gateway.Redirect("../redirect")==null);
foreach(int code in new[]{100,101}){
    fake.Reply=new {data=new{code,ref_id=1234}};
    var result=await gateway.Verify(p,token,null,default);
    Check(result.State=="paid"&&result.Reference=="1234");
    Check(fake.Input.GetProperty("authority").GetString()==token);
    Check(fake.Input.GetProperty("amount").GetInt64()==p.AmountIrr);
    Check((await gateway.Verify(p,token,"success",default)).State=="unknown");
}
foreach(var data in new object[]{new {code=100},new {code=100,ref_id=1,amount=1},new {code=100,ref_id=1,currency="USD"},
    new {code=100,ref_id=1,authority="wrong"},new {code=-51},new {code=0}}){
    fake.Reply=new {data};
    Check((await gateway.Verify(p,token,null,default)).State=="unknown");
}
fake.Reply=null;
Check((await gateway.Verify(p,token,null,default)).State=="unknown");
Console.WriteLine("Offline gateway checks passed");

sealed class Offline : HttpMessageHandler,IHttpClientFactory
{
    public object? Reply;
    public JsonElement Input;
    public Uri? Target;
    public HttpClient CreateClient(string name)=>new(this,false);
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req,CancellationToken ct){
        Target=req.RequestUri;
        Input=await req.Content!.ReadFromJsonAsync<JsonElement>(ct);
        if(Reply==null)throw new TaskCanceledException();
        return new HttpResponseMessage(HttpStatusCode.OK){Content=JsonContent.Create(Reply)};
    }
}
