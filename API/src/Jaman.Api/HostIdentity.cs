using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Jaman.Application.Stays;
using Jaman.Domain;

public sealed class HostVault(IDataProtectionProvider provider,IConfiguration config,IHostEnvironment environment):IHostVault
{
    readonly IDataProtector records=provider.CreateProtector("Jaman.HostEvidence.v1");
    readonly ITimeLimitedDataProtector grants=provider.CreateProtector("Jaman.HostPreview.v1").ToTimeLimitedDataProtector();
    readonly string? key=config["HostVerification:HashKey"]??(environment.IsDevelopment()?"development-only-jaman-enrollment-key":null);
    public bool Ready=>key is {Length:>=32};
    IDataProtector Pages(OwnershipDocument d)=>provider.CreateProtector("Jaman.Ownership.v1",$"{d.Id}/{d.StayId}/{d.OwnerId}/{d.Kind}/{d.Page}");
    public byte[] ProtectPage(OwnershipDocument doc,byte[] pixels)=>Pages(doc).Protect(pixels);
    public byte[] OpenPage(OwnershipDocument doc)
    {
        try{return Pages(doc).Unprotect(doc.Ciphertext);}
        catch(CryptographicException){throw new RequestError("خواندن امن مدرک ممکن نشد",503);}
    }
    public string NationalKey(string id)
    {
        if(!Ready)throw new RequestError("تنظیمات حفاظت از مدارک کامل نیست",503);
        return Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(key!),Encoding.ASCII.GetBytes(id)));
    }
    public byte[] Seal(Guid id,HostProof proof)=>records.CreateProtector(id.ToString()).Protect(JsonSerializer.SerializeToUtf8Bytes(proof));
    public HostProof Open(Guid id,byte[] data)
    {
        try{return JsonSerializer.Deserialize<HostProof>(records.CreateProtector(id.ToString()).Unprotect(data))!;}
        catch(CryptographicException){throw new RequestError("خواندن امن مدرک ممکن نشد",503);}
    }
    public string Grant(Guid request,Guid session)=>grants.Protect($"{request}/{session}",TimeSpan.FromMinutes(5));
    public bool Valid(string? proof,Guid request,Guid session)
    {
        if(proof is not {Length:>0 and <2000})return false;
        try{return grants.Unprotect(proof)==$"{request}/{session}";}
        catch(CryptographicException){return false;}
    }
}

public static class HostIdentity
{
#if DEBUG
    const string DemoIssuer="local-host-demo";
    static string DemoHash(string token)=>Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
#endif
    public static string? Phone(HttpContext h)=>bool.TryParse(h.User.FindFirst("phone_number_verified")?.Value,out var ok)&&ok?
        EnrollmentHandler.Mobile(h.User.FindFirst("phone_number")?.Value):null;
    static (string Issuer,string Subject)? Identity(HttpContext h,Access access)
    {
        var config=h.RequestServices.GetRequiredService<IConfiguration>();
        var u=h.User;
        if(u.Identity?.IsAuthenticated!=true||!u.HasClaim("aud",config["Identity:Audience"]!)||
            u.HasClaim("aud",config["Identity:AdminAudience"]!)||u.FindFirst("sub")?.Value is not {Length:>0 and <=200} subject||
            config["Identity:Authority"] is not {Length:>0 and <=200} issuer||
            access.Accounts.Any(x=>x.Subject==subject))return null;
        return (issuer,subject);
    }
    public static async Task<Actor?> Resolve(HttpContext h,Access access,bool demo,IEnrollmentStore store)
    {

#if DEBUG
        if(demo)
        {
            var auth=h.Request.Headers.Authorization.ToString();
            if(auth.StartsWith("Bearer owner-demo-",StringComparison.Ordinal)&&auth.Length<150)
                return await store.RegisteredHost(DemoIssuer,DemoHash(auth[7..]),h.RequestAborted);
            return null;
        }

#endif
        var identity=Identity(h,access);
        return identity is {} i?await store.RegisteredHost(i.Issuer,i.Subject,h.RequestAborted):null;
    }
    public static void MapEnrollment(this RouteGroupBuilder api,RouteGroupBuilder secured,Access access,bool demo,Action<HttpContext> recent)
    {
        api.MapPost("/auth/host-register",async (HttpContext h,IEnrollmentStore store,IHostVault vault,CancellationToken ct)=>{
            h.Response.Headers.CacheControl="no-store";
            var identity=Identity(h,access);
#if DEBUG
            var token=demo?"owner-demo-"+Convert.ToHexString(RandomNumberGenerator.GetBytes(32)):null;
            if(!demo)
#endif
            if(identity==null||Phone(h)==null||
                !h.RequestServices.GetRequiredService<IConfiguration>().GetValue<bool>("Identity:HostRegistration"))
                return Results.StatusCode(403);
            if(!vault.Ready)return Results.StatusCode(503);
            try
            {
#if DEBUG
                if(!demo)recent(h);
                var id=await store.RegisterHost(demo?DemoIssuer:identity!.Value.Issuer,
                    demo?DemoHash(token!):identity!.Value.Subject,Phone(h),DateTime.UtcNow,ct);
                return Results.Ok(new{me=new{id,role="host"},token});
#else
                recent(h);
                var id=await store.RegisterHost(identity.Value.Issuer,identity.Value.Subject,Phone(h),DateTime.UtcNow,ct);
                return Results.Ok(new{me=new{id,role="host"}});
#endif
            }
            catch(RequestError e){return Results.Json(new{message=e.Message},statusCode:e.Code);}
        });
        static Actor Who(HttpContext h)=>(Actor)h.Items["actor"]!;
        secured.MapGet("/host/ownership",(HttpContext h,Guid stayId,OwnershipHandler handler,CancellationToken ct)=>
            handler.List(Who(h),stayId,ct));
        secured.MapPut("/host/ownership",(HttpContext h,OwnershipUpload c,OwnershipHandler handler,CancellationToken ct)=>
            handler.Submit(Who(h),c,ct));
        secured.MapGet("/admin/ownership",(HttpContext h,string? status,int? page,string? q,OwnershipHandler handler,CancellationToken ct)=>
            handler.Queue(Who(h),status??"pending",page??1,ct,q));
        secured.MapPut("/admin/ownership",(HttpContext h,HostReview c,OwnershipHandler handler,CancellationToken ct)=>{
            recent(h);
            return handler.Review(Who(h),(Guid)h.Items["session"]!,c,ct);
        });
        secured.MapGet("/guest/verification",(HttpContext h,EnrollmentHandler handler,CancellationToken ct)=>
            handler.GuestRead(Who(h),Phone(h),demo,ct));
        secured.MapPut("/guest/verification",(HttpContext h,GuestSubmission c,EnrollmentHandler handler,CancellationToken ct)=>
            handler.GuestSubmit(Who(h),c,Phone(h),demo,ct));
        secured.MapGet("/host/verification",(HttpContext h,EnrollmentHandler handler,CancellationToken ct)=>
            handler.Read(Who(h),Phone(h),demo,ct));
        secured.MapPut("/host/verification",(HttpContext h,HostSubmission c,EnrollmentHandler handler,CancellationToken ct)=>
            handler.Submit(Who(h),c,Phone(h),demo,ct));
        secured.MapGet("/admin/verification",(HttpContext h,string? status,int? page,string? role,string? q,EnrollmentHandler handler,CancellationToken ct)=>
            handler.Queue(Who(h),status??"pending",page??1,ct,role,q));
        secured.MapPut("/admin/verification",(HttpContext h,HostReview c,EnrollmentHandler handler,CancellationToken ct)=>{
            recent(h);
            return handler.Review(Who(h),(Guid)h.Items["session"]!,c,ct);
        });
    }
}
