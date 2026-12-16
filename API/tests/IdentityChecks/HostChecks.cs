using Jaman.Infrastructure.Persistence;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;

internal static class HostChecks
{
    internal static async Task Run(HttpClient client,string issuer,SecurityKey key,IServiceProvider services)
    {
        string Token(string subject,bool verified=true,bool admin=false,int age=10)
        {
            var claims=new Dictionary<string,object>{{"sub",subject},{"amr",new[]{"mfa"}},{"phone_number","+989123456780"},
                {"phone_number_verified",verified},{"auth_time",DateTimeOffset.UtcNow.ToUnixTimeSeconds()-age}};
            return new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor{
                Issuer=issuer,Audience=admin?"admin-api":"public-api",Expires=DateTime.UtcNow.AddMinutes(5),
                SigningCredentials=new SigningCredentials(key,SecurityAlgorithms.RsaSha256),Claims=claims});
        }
        async Task<JsonElement> Call(string token,string path,object? body=null,int status=200)
        {
            client.DefaultRequestHeaders.Authorization=new AuthenticationHeaderValue("Bearer",token);
            var url="/api/v1/"+path;
            using var response=path=="auth/host-register"?await client.PostAsync(url,null):
                body==null?await client.GetAsync(url):await client.PutAsJsonAsync(url,body);
            if((int)response.StatusCode!=status)throw new Exception($"Enrollment {path} unexpected {response.StatusCode}, expected {status}");
            if(status!=200)return default;
            return await response.Content.ReadFromJsonAsync<JsonElement>();
        }
        const string signup="auth/host-register",host="host/verification",queue="admin/verification";
        var token=Token("owner-subject");var manager=Token("subject-1",true,true);
        await Call(Token("unknown-owner",false),signup,null,403);
        await Call(Token("unknown-owner",true,false,900),signup,null,403);
        await Call(manager,signup,null,403);
        var ownerId=(await Call(token,signup)).GetProperty("me").GetProperty("id").GetString()!;
        async Task Selling(bool expected)
        {
            await using var scope=services.CreateAsyncScope();
            var db=scope.ServiceProvider.GetRequiredService<JamanDbContext>();
            if(await db.AcceptingBookings(ownerId,default)!=expected)throw new Exception("Host eligibility mismatch");
        }
        await Selling(false);
        var original=await Call(token,"host/profile");
        object Profile(int revision)=>new{revision,confirm=true,businessName="Old",languages=new[]{"fa"},photoAction="keep"};
        if(original.GetProperty("phone").GetString()!.Contains("912345"))throw new Exception("Unmasked phone");
        await Call(token,signup);
        await Call(Token("duplicate"),signup,null,409);
        await Call(token,queue,null,403);
        await Call(manager,host,null,403);
        if((await Call(token,host)).GetProperty("verified").GetBoolean())throw new Exception("Premature verification");
        var pixels=new byte[1200000];pixels[0]=255;
        object Form(int revision,string code="1234567891")=>new{revision,consent=true,nationalId=code,name="Test Owner",business="Cabin",birth="1370/04/12",kind="national",pixels};
        await Call(token,host,Form(0,"1111111111"),400);
        var id=(await Call(token,host,Form(0))).GetProperty("id").GetGuid();
        await Call(token,host,Form(0),409);
        await Call(token,"host/profile",Profile(0),409);
        await Call(token,"host/profile",Profile(1),409);
        if((await Call(manager,queue)).GetRawText().Contains("1234567891"))throw new Exception("Sensitive list");
        object Review(string action,string? proof=null)=>new{id,action,reason="reviewed for identity",confirm=true,proof};
        await Call(manager,queue,Review("approve"),403);
        var preview=await Call(manager,queue,Review("view"));
        var grant=preview.GetProperty("proof").GetString();
        await Call(Token("subject-1",true,true,800),queue,Review("view"),403);
        await Call(Token("subject-1",true,true,90),queue,Review("approve",grant),403);
        await Call(manager,queue,Review("reject",grant));
        var state=await Call(token,host);
        if(state.GetProperty("history")[0].GetProperty("status").GetString()!="rejected")throw new Exception("Missing rejection");
        id=(await Call(token,host,Form(state.GetProperty("revision").GetInt32()))).GetProperty("id").GetGuid();
        await Call(manager,queue,Review("approve",grant),403);
        grant=(await Call(manager,queue,Review("view"))).GetProperty("proof").GetString();
        await Call(manager,queue,Review("approve",grant));
        await Call(manager,queue,Review("approve",grant),409);
        if(!(await Call(token,host)).GetProperty("verified").GetBoolean())throw new Exception("Approval missing");
        await Selling(true);
        var verified=await Call(token,"host/profile");
        if(verified.GetProperty("businessName").GetString()!="Cabin"||verified.GetProperty("verification").GetString()!="approved")
            throw new Exception("Verified profile mismatch");
        Console.WriteLine("PASS signed owner registration, verified phone, isolated document, preview, rejection, resubmission and approval");
    }
}
