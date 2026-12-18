using Jaman.Application.Stays;
using Jaman.Domain;
using Jaman.Domain.Platform;
using Jaman.Infrastructure.Persistence;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using System.Text.Json;
using System.Text.RegularExpressions;

public sealed record SmsTemplate(string Code,string Audience,string Text,string Tokens,bool Live)
{
    public const string LoginCode = "VerificationSms";
    public string Name => Code == LoginCode ? LoginCode : "jaman" + Code;

    // Earlier IIS deployments stored the prefixed default in settings.json or SQL.
    public static string LoginName(string name) => name == "jamanVerificationSms" ? LoginCode : name;
    public bool Accepts(string name) => (Code == LoginCode && name == LoginCode) ||
        Regex.IsMatch(name, @"\Ajaman[A-Za-z0-9]{1,75}\z");
    public static readonly SmsTemplate[] All = Load();
    static SmsTemplate[] Load()
    {
        using var stream=typeof(SmsTemplate).Assembly.GetManifestResourceStream("Jaman.SmsTemplates.json")!;
        return JsonSerializer.Deserialize<SmsTemplate[]>(stream)!;
    }
}

public sealed class SmsUpdate
{
    public int Revision {get;set;}
    public string? Key {get;set;}
    public bool ResetKey {get;set;}
    public string? OperatorId {get;set;}
    public required Dictionary<string,string> Names {get;set;}
    public required string[] Enabled {get;set;}
}

public sealed class SmsService(JamanDbContext db,IDataProtectionProvider protection,IConfiguration config,IHttpClientFactory clients,PayoutPolicy? payouts=null)
{
    const string LoginCode=SmsTemplate.LoginCode;
    readonly IDataProtector protector=protection.CreateProtector("Jaman.Sms.Kavenegar.v1");
    static Dictionary<string,string> Names(SmsSettings s)
    {
        var names = JsonSerializer.Deserialize<Dictionary<string,string>>(s.Names)!;
        if (names.TryGetValue(LoginCode, out var login)) names[LoginCode] = SmsTemplate.LoginName(login);
        return names;
    }
    static string[] Enabled(SmsSettings s)=>JsonSerializer.Deserialize<string[]>(s.Enabled)!;
    string Key(SmsSettings s)=>s.ProtectedKey==null || config.GetValue<bool>("Sms:UseServerCredentials")
        ? GuestSms.ValidateLookup(config).Key : protector.Unprotect(s.ProtectedKey);
    Task<SmsSettings?> Current(CancellationToken ct)=>db.Set<SmsSettings>().AsNoTracking().SingleOrDefaultAsync(ct);
    public async Task<(string,string)> Login(CancellationToken ct)
    {
        var fallback=GuestSms.ValidateLookup(config);
        if(config.GetValue<bool>("Sms:UseServerCredentials"))return fallback;
        var s=await Current(ct);
        return s==null?fallback:(Key(s),Names(s).GetValueOrDefault(LoginCode,fallback.Template));
    }
    static void Check(Actor a,string permission)
    {
        if(a.Role!="admin" || !a.Can("integrations.read") || !a.Can(permission))throw new RequestError("دسترسی ندارید",403);
    }
    bool IsOperator(string id)=>config.GetSection("Accounts").GetChildren().Any(a=>a["Id"]==id&&a["Role"]=="admin")
        && EnrollmentHandler.Mobile(config["PanelLogin:Users:"+id+":Phone"])!=null;

    public async Task<object> Read(Actor a,CancellationToken ct)
    {
        Check(a,"integrations.read");
        var s=await Current(ct)??new();
        var names=Names(s);
        var enabled=Enabled(s);
        var provider=GuestSms.IsKavenegar(config);
        var serverTemplate=provider?GuestSms.ValidateLookup(config).Template:LoginCode;
        var totals=await db.Set<SmsJob>().GroupBy(j=>j.Status).Select(g=>new {status=g.Key,count=g.Count()}).ToListAsync(ct);
        return new {s.Revision,s.OperatorId,s.UpdatedUtc,s.UpdatedBy,provider,totals,
            emergency=config.GetValue<bool>("Sms:UseServerCredentials"),serverTemplate,
            hasOverride=s.ProtectedKey!=null,canSubscribe=IsOperator(a.Id),
            largePayout=config.GetValue<long?>("Sms:LargePayoutIrr")>0,
            items=SmsTemplate.All.Select(t=>new {t.Code,t.Text,t.Audience,t.Tokens,t.Live,
                name=names.GetValueOrDefault(t.Code,t.Code==LoginCode?serverTemplate:t.Name),
                enabled=t.Code==LoginCode||enabled.Contains(t.Code)})};
    }

    public async Task<object> Save(Actor a,SmsUpdate change,CancellationToken ct)
    {
        Check(a,"integrations.manage");
        if(change.Key!=null||change.ResetKey) Check(a,"integrations.rotate");
        if(!GuestSms.IsKavenegar(config)||config.GetValue<bool>("LocalDemo")||config.GetValue<bool>("Sms:UseServerCredentials"))
            throw new RequestError("تنظیمات پیامک در این حالت فقط خواندنی است",409);
        var s=await db.Set<SmsSettings>().SingleOrDefaultAsync(ct)??new SmsSettings();
        if(s.Revision!=change.Revision)throw new RequestError("تنظیمات تغییر کرده است. صفحه را تازه کنید.",409);
        if(change.Names==null || change.Enabled==null || change.Names.Count!=SmsTemplate.All.Length ||
           SmsTemplate.All.Any(t=>!change.Names.TryGetValue(t.Code,out var name)||name==null||!t.Accepts(name)) ||
           change.Names.Values.Distinct(StringComparer.OrdinalIgnoreCase).Count()!=change.Names.Count ||
           change.Enabled.Any(code=>code==LoginCode||!SmsTemplate.All.Any(t=>t.Live&&t.Code==code)))
            throw new RequestError("نام یا وضعیت الگو معتبر نیست",400);
        if(change.OperatorId!=null && (change.OperatorId!=s.OperatorId && change.OperatorId!=a.Id || !IsOperator(change.OperatorId)))
            throw new RequestError("گیرنده هشدار باید مدیر دارای شماره ثبت‌شده باشد",400);
        if(change.Enabled.Contains("LargePayout") && !(config.GetValue<long?>("Sms:LargePayoutIrr")>0))
            throw new RequestError("ابتدا آستانه تسویه کلان را در سرور تنظیم کنید",400);
        if(change.Enabled.Any(IsAlert) && change.OperatorId==null)throw new RequestError("گیرنده هشدار را انتخاب کنید",400);
        if(change.Key is {} key)
        {
            if(change.ResetKey || key.Length is < 1 or > 512 || !key.All(c=>char.IsAsciiLetterOrDigit(c)||c is '-' or '_'))
                throw new RequestError("کلید معتبر نیست",400);
            s.ProtectedKey=protector.Protect(key);
        }
        else if(change.ResetKey)s.ProtectedKey=null;
        if(s.Revision==0)db.Add(s);
        s.Revision++;
        s.UpdatedBy=a.Id;
        s.UpdatedUtc=DateTime.UtcNow;
        s.OperatorId=change.OperatorId;
        change.Names[LoginCode]=SmsTemplate.LoginName(change.Names[LoginCode]);
        s.Names=JsonSerializer.Serialize(change.Names);
        s.Enabled=JsonSerializer.Serialize(change.Enabled.Distinct());
        db.Add(new AuditEntry(Guid.NewGuid(),a.Id,change.Key!=null||change.ResetKey?"sms.rotate":"sms.settings",Guid.Empty,s.UpdatedUtc,""){Revision=s.Revision});
        try { await db.SaveChangesAsync(ct); }
        catch(DbUpdateConcurrencyException){throw new RequestError("تنظیمات تغییر کرده است",409);}
        catch(DbUpdateException) when(change.Revision==0){throw new RequestError("ذخیره تنظیمات انجام نشد. صفحه را تازه کنید.",409);}
        return await Read(a,ct);
    }

    static bool IsAlert(string code)=>code is "FinancialAlert" or "UrgentTicket" or "UrgentDispute" or "LargePayout" or "PaymentGatewayError" or "BackupFailed" or "SystemAlert" or "FraudAlert";
    async Task<bool> Applicable(SmsJob j,CancellationToken ct)
    {
        if(j.Code=="PayoutAvailable")
            return payouts is {Enabled:true} && await db.CanRequestPayout(j.Recipient,j.Reference,payouts,DateOnly.FromDateTime(DateTime.UtcNow.AddMinutes(210)),ct);
        if(j.Code=="PriceDrop")
            return await db.Set<PriceAlert>().AnyAsync(a=>a.StayId==j.Reference && a.GuestId==j.Recipient && a.Status=="active",ct)
                && await db.Set<NotificationPreference>().AnyAsync(n=>n.UserId==j.Recipient && n.Offers,ct);
        if(j.Code=="UnreadMessage")
        {
            var message=await db.Set<Messages>().AsNoTracking().Where(m=>m.Id==j.Reference)
                .Select(m=>new {m.SentUtc,m.ConversationId}).SingleOrDefaultAsync(ct);
            if(message==null || !await db.Set<Participants>().AnyAsync(p=>p.UserId==j.Recipient &&
                p.ConversationId==message.ConversationId && (p.LastReadUtc==null||p.LastReadUtc<message.SentUtc),ct))return false;
            var since=message.SentUtc.AddMinutes(-10);
            return !await (from other in db.Set<SmsJob>() join m in db.Set<Messages>() on other.Reference equals m.Id
                where other.Code==j.Code && other.Recipient==j.Recipient && (other.Status=="accepted"||other.Status=="processing")
                    && m.ConversationId==message.ConversationId && m.SentUtc>=since && m.SentUtc<message.SentUtc
                select other.Id).AnyAsync(ct);
        }
        if(j.Code=="ReviewRequest")return !await db.Set<Reviews>().AnyAsync(r=>r.BookingId==j.Reference,ct);
        if(j.Code is "HostBookingReminder" or "PaymentReminder" or "ArrivalReminder" or "BookingApproved" or "HostNewBooking" or "BookingRequest")
        {
            var b=await db.Bookings.FindAsync([j.Reference],ct);
            if(b==null || b.Arrival<DateOnly.FromDateTime(DateTime.UtcNow.AddMinutes(210)))return false;
            if(j.Code is "HostBookingReminder" or "HostNewBooking" or "BookingRequest")
                return b.Status=="requested" && b.CreatedUtc.AddMinutes(config.GetValue<int>("Booking:ResponseMinutes"))>DateTime.UtcNow;
            return b.Status=="confirmed" && await db.IsPaidStay(b.Id,ct)==(j.Code=="ArrivalReminder");
        }
        return true;
    }

    async Task<string> Deliver(SmsJob j,CancellationToken ct)
    {
        var s=await Current(ct);
        if(s==null || !Enabled(s).Contains(j.Code) || j.DueUtc<DateTime.UtcNow.AddHours(-2) ||
            IsAlert(j.Code) && (s.OperatorId!=j.Recipient||!IsOperator(j.Recipient)) || !await Applicable(j,ct)) return "skipped";
        var user=await db.Set<Users>().FindAsync([j.Recipient],ct);
        if(user==null || j.Code!="AccountBlocked" && user.StatusAt(DateTime.UtcNow)!="active")return "skipped";
        var phone=EnrollmentHandler.Mobile(config["PanelLogin:Users:"+user.Id+":Phone"]??user.PhoneNormalized);
        if(phone==null)return "skipped";
        await GuestSms.Lookup(clients,Key(s),Names(s)[j.Code],phone,j.Token,ct,j.Second,j.Third);
        return "accepted";
    }

    public async Task<int> Dispatch(CancellationToken ct)
    {
        var jobs=await db.Set<SmsJob>().AsNoTracking().Where(j=>j.Status=="pending"&&j.DueUtc<=DateTime.UtcNow)
            .OrderBy(j=>j.DueUtc).Take(20).ToArrayAsync(ct);
        foreach(var job in jobs)
        {
            // Claim once across IIS workers. Ambiguous provider timeouts must never cause a duplicate send.
            var query=db.Set<SmsJob>().Where(j=>j.Id==job.Id);
            if(await query.Where(j=>j.Status=="pending").ExecuteUpdateAsync(b=>b.SetProperty(j=>j.Status,"processing"),ct)!=1)continue;
            string state;
            try { state=await Deliver(job,ct); }
            catch(Exception) { state="failed"; }
            await query.ExecuteUpdateAsync(b=>b.SetProperty(j=>j.Status,state),CancellationToken.None);
        }
        return jobs.Length;
    }
}
public sealed class SmsWorker(IServiceScopeFactory scopes,ILogger<SmsWorker> logger):BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while(!ct.IsCancellationRequested)
        {
            try
            {
                await using var scope=scopes.CreateAsyncScope();
                if(await scope.ServiceProvider.GetRequiredService<SmsService>().Dispatch(ct)==20)continue;
            }
            catch(Exception) when(!ct.IsCancellationRequested){ logger.LogWarning("SMS queue unavailable."); }
            await Task.Delay(TimeSpan.FromSeconds(15),ct);
        }
    }
}
