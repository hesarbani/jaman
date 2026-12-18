using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Jaman.Infrastructure.Persistence;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.WebUtilities;
using System.Text.Json;

sealed class SmsChecks:HttpMessageHandler,IHttpClientFactory
{
    readonly List<string> sent=[];
    public HttpClient CreateClient(string name)=>new(this,false);
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req,CancellationToken ct)
    {
        if(req.RequestUri!.AbsolutePath!="/v1/new-key/verify/lookup.json")throw new Exception("key");
        var form=QueryHelpers.ParseQuery(await req.Content!.ReadAsStringAsync(ct));
        if(form["template"]=="jamanHostNewBooking" && (form["token2"].ToString().Length!=10 || form["token3"].ToString().Length!=10))throw new Exception("dates");
        sent.Add(form["template"].ToString());
        return new(System.Net.HttpStatusCode.OK){Content=new StringContent("""{"return":{"status":200},"entries":[{}]}""")};
    }

    public static async Task Run()
    {
        using var fake=new SmsChecks();
        await using var db=new JamanDbContext(new DbContextOptionsBuilder<JamanDbContext>().UseSqlite("Data Source=:memory:").Options,new SmsCapture(60,[],null));
        await db.Database.OpenConnectionAsync();
        await db.Database.EnsureCreatedAsync();
        var config=new ConfigurationManager {["Otp:Provider"]="Kavenegar",["Otp:ApiKey"]="original",["Booking:ResponseMinutes"]="60"};
        var service=new SmsService(db,new EphemeralDataProtectionProvider(),config,fake);
        var admin=new Actor("operator","Admin","admin"){Permissions=["integrations.read","integrations.manage","integrations.rotate"]};
        var names=SmsTemplate.All.ToDictionary(i=>i.Code,i=>i.Name);
        var edit=new SmsUpdate{Names=names,Enabled=["BookingRequest","HostNewBooking","BookingApproved","HostBookingReminder"],Key="new-key"};
        var ct=CancellationToken.None;
        try {await service.Save(admin with { Permissions=["integrations.read","integrations.manage"] },edit,ct);throw new Exception("rotation allowed");}
        catch(RequestError){}
        if(names["VerificationSms"]!="VerificationSms" || names.Any(n=>n.Key!="VerificationSms" && n.Value!="jaman"+n.Key))
            throw new Exception("Unexpected default template");
        names["BookingRequest"]="BookingRequest";
        try {await service.Save(admin,edit,ct);throw new Exception("unprefixed booking template allowed");}
        catch(RequestError){}
        names["BookingRequest"]="jamanBookingRequest";
        names["VerificationSms"]="jamanBookingRequest";
        try {await service.Save(admin,edit,ct);throw new Exception("duplicate allowed");}
        catch(RequestError){}
        names["VerificationSms"]="jamanNewLogin";
        var view=await service.Save(admin,edit,ct);
        if(JsonSerializer.Serialize(view).Contains("new-key")||db.Set<SmsSettings>().Single().ProtectedKey=="new-key"||
            await service.Login(ct)!=("new-key","jamanNewLogin"))throw new Exception("key protection");
        try {await service.Save(admin,edit,ct);throw new Exception("revision ignored");}
        catch(RequestError){}
        names["VerificationSms"]="VerificationSms";
        edit.Revision=1;
        edit.Key=null;
        await service.Save(admin,edit,ct);
        if(await service.Login(ct)!=("new-key","VerificationSms"))throw new Exception("OTP name reset");
        var saved=await db.Set<SmsSettings>().SingleAsync(ct);
        names["VerificationSms"]="jamanVerificationSms";
        saved.Names=JsonSerializer.Serialize(names);
        await db.SaveChangesAsync(ct);
        if(await service.Login(ct)!=("new-key","VerificationSms") ||
            JsonSerializer.Serialize(await service.Read(admin,ct)).Contains("jamanVerificationSms"))
            throw new Exception("Legacy SQL login template");
        var stay=new Stay{Owner="host",Title="stay",Kind="villa",City="city",Description="description",RateIrr=100,Capacity=3,Status="published"};
        db.Add(stay);
        db.AddRange(new Users{Id="host",Enabled=true,DisplayName="host",PhoneNormalized="+989120000000"},
            new Users{Id="guest",Enabled=true,DisplayName="guest",PhoneNormalized="+989120000001"});
        await db.SaveChangesAsync();
        var date=DateOnly.FromDateTime(DateTime.UtcNow).AddDays(5);
        var booking=new Reservation{StayId=stay.Id,Guest="guest",Title="stay",Guests=1,Arrival=date,Departure=date.AddDays(1),TotalIrr=100};
        db.Add(booking);
        await db.SaveChangesAsync();
        await service.Dispatch(ct);
        booking.Status="confirmed";
        await db.SaveChangesAsync();
        await db.Set<SmsJob>().Where(j=>j.Code=="HostBookingReminder").ExecuteUpdateAsync(b=>b.SetProperty(j=>j.DueUtc,DateTime.UtcNow.AddMinutes(-1)));
        await service.Dispatch(ct);
        await service.Dispatch(ct);
        if(!fake.sent.Order().SequenceEqual(new[]{"jamanBookingApproved","jamanBookingRequest","jamanHostNewBooking"}))
            throw new Exception("SMS queue "+string.Join(",",fake.sent));
        Console.WriteLine("PASS SMS secret rotation, permissions, names, stale edits, booking dates, cancelled reminder and idempotent dispatch");
    }
}
