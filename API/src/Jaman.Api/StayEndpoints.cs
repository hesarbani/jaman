using System.Data;
using Microsoft.Data.SqlClient;
using Jaman.Domain.Platform;
using Jaman.Application.Stays;
using Jaman.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

public static class StayEndpoints
{
    public static void MapPublicContent(this RouteGroupBuilder api)
    {
        var catalog = api.MapGroup("/catalog");
        catalog.AddEndpointFilter(async (ctx, next) =>
        {
            ctx.HttpContext.Response.Headers.CacheControl = "no-store";
            try { return await next(ctx); }
            catch (RequestError e) { return Results.Json(new {message=e.Message}, statusCode:e.Code); }
        });
        catalog.MapGet("", (JamanDbContext db, WorkspaceHandler clock, CancellationToken ct) =>
            db.PublicCatalog(clock.Today, ct));
        catalog.MapGet("/stay-calendar", (Guid stayId, DateOnly start, int guests, JamanDbContext db, CancellationToken ct) =>
            db.PublicCalendar(stayId, start, guests, ct));
        catalog.MapGet("/unavailable", (DateOnly arrival, DateOnly departure, int guests, JamanDbContext db, CancellationToken ct) =>
            db.PublicUnavailable(arrival, departure, guests, ct));
        catalog.MapGet("/listing-photo", (Guid stayId, int index, JamanDbContext db, CancellationToken ct) =>
            db.Photo(new Actor("", "", "guest"), stayId, index, ct));
        catalog.MapGet("/conditions", (Guid stayId, DateOnly? arrival, GuestConditionsHandler service, CancellationToken ct) =>
            service.Handle(new Actor("", "", "guest"), new(stayId, null, arrival), ct));
        catalog.MapGet("/estimate", async (Guid stayId, DateOnly arrival, DateOnly departure, int guests,
            JamanDbContext db, WorkspaceHandler clock, CancellationToken ct) =>
        {
            var stay = await db.GuestListing(stayId,ct) ?? throw new RequestError("اقامتگاه پیدا نشد",404);
            if (arrival < clock.Today || departure > clock.Today.AddYears(2) ||
                departure.DayNumber - arrival.DayNumber is < 1 or > 90 || guests < 1 || guests > stay.Capacity)
                throw new RequestError("تاریخ یا ظرفیت معتبر نیست");
            if (await db.Nights.AnyAsync(n => n.StayId == stayId && n.Night >= arrival && n.Night < departure,ct) ||
                await db.Set<Jaman.Domain.NightLimit>().AnyAsync(n => n.StayId == stayId && n.Night >= arrival &&
                    n.Night < departure && (n.BlockReason != null || n.Capacity < guests),ct))
                throw new RequestError("این بازه در دسترس نیست",409);
            var rates = await db.Prices(stayId,arrival,departure,ct);
            var charges = Enumerable.Range(0,departure.DayNumber-arrival.DayNumber).Select(i => {
                var night = arrival.AddDays(i);
                var (rateIrr,source) = StayCommands.Nightly(stay,night,rates.days,rates.seasons);
                return new { night, rateIrr, source };
            }).ToArray();
            var totalIrr = charges.Sum(n => n.rateIrr);
            return new { charges, totalIrr, grossIrr=totalIrr, discountIrr=0, guestFeeIrr=0, taxIrr=0 };
        });
        api.MapGet("/blog",async (HttpContext h,string? kind,string? slug,BlogHandler s,CancellationToken ct)=>{
            h.Response.Headers.CacheControl="no-store";
            try {return Results.Ok(await s.Public(kind,slug,ct));}
            catch(RequestError e){return Results.Json(new {message=e.Message},statusCode:e.Code);}
        });
        api.MapGet("/blog/map",(BlogHandler s,CancellationToken ct)=>s.Map(ct));
        api.MapGet("/blog/image/{id:guid}",async (Guid id,BlogHandler s,CancellationToken ct)=>
            await s.Image(id,ct) is byte[] bytes ? Results.File(bytes,"image/jpeg") : Results.NotFound());
        api.MapGet("/content",(HttpContext h,string? slot,Guid? id,ContentHandler s,CancellationToken ct)=>{
            h.Response.Headers.CacheControl="no-store";
            return s.Public(slot,id,ct);
        });
    }

    public static void MapStayEndpoints(this RouteGroupBuilder api, Access access, bool demo)
    {
        var accounts = access.Accounts;
        var secured = api.MapGroup("");
        secured.AddEndpointFilter(async (ctx, next) =>
        {
            var http = ctx.HttpContext;
            http.Response.Headers.CacheControl = "no-store";
            var actor = access.Resolve(http)??await HostIdentity.Resolve(http,access,demo,http.RequestServices.GetRequiredService<IEnrollmentStore>());
            var db = http.RequestServices.GetRequiredService<JamanDbContext>();
            actor ??= await GuestOtpEndpoints.Resolve(http,db,access.Panels);
            if (actor == null) return Results.Unauthorized();
            var requestId=Guid.NewGuid().ToString("N");
            http.Response.Headers["X-Request-Id"]=requestId;
            db.AuditActor=actor;
            db.AuditRequest=requestId;
            var now = DateTime.UtcNow;
            var permitted = from u in db.Set<Users>()
                            join r in db.Set<UserRoles>() on u.Id equals r.UserId
                            join p in db.Set<RolePermissions>() on r.RoleId equals p.RoleId
                            where u.Id == actor.Id && u.Enabled && (u.SuspendedUntilUtc == null || u.SuspendedUntilUtc <= now) && r.RoleId == actor.Role &&
                                  p.PermissionId == actor.Role + ".workspace"
                            select new { u.TokensInvalidThroughUtc,u.DisplayName };
            var accessState = await permitted.SingleOrDefaultAsync(http.RequestAborted);
            if (accessState == null) return Results.Json(new { code = "account_inactive", message = "دسترسی حساب فعال نیست. با پشتیبانی تماس بگیرید." }, statusCode: 403);
            if (http.User.Identity?.IsAuthenticated == true && accessState.TokensInvalidThroughUtc is DateTime cutoff &&
                (!long.TryParse(http.User.FindFirst("iat")?.Value, out var issued) ||
                issued <= new DateTimeOffset(DateTime.SpecifyKind(cutoff, DateTimeKind.Utc)).ToUnixTimeSeconds()))
                return Results.Unauthorized();
            if(actor.Role=="guest") actor=actor with {Name=accessState.DisplayName};
            var account = accounts.SingleOrDefault(x => x.Id == actor.Id);
            if (account?.Subject != null)
            {
                var issuer = access.Panels == null ? http.RequestServices.GetRequiredService<IConfiguration>()["Identity:Authority"] : PanelProof.Issuer;
                var identities = await db.Set<Identities>().Where(x => x.UserId == actor.Id)
                    .ToListAsync(http.RequestAborted);
                if (!identities.Any(x => x.Subject == account.Subject && x.Issuer == issuer)) return Results.StatusCode(403);
            }
            if (actor.Role=="admin")
            {
                var policy=http.RequestServices.GetRequiredService<RolePolicy>();
                actor=actor with { Permissions=policy.Effective(actor.Id,await db.Grants(actor.Id,http.RequestAborted)) };
            }
            var session=await SessionAccess.Resolve(http,actor,db,now,accessState.TokensInvalidThroughUtc);
            if(session==null) return Results.Unauthorized();
            http.Items["session"]=session.Value;
            http.Items["actor"] = actor;
            db.AuditSession=session;
            try { return await ActivityAudit.Execute(ctx,next,actor,session.Value,requestId); }
            catch (RequestError e) { return Results.Json(new { message = e.Message }, statusCode: e.Code); }
        });
        static Actor Who(HttpContext http) => (Actor)http.Items["actor"]!;
        static Guid Current(HttpContext http) => (Guid)http.Items["session"]!;
        secured.MapGet("/auth/check",()=>Results.NoContent());
        secured.MapPost("/auth/logout",async (HttpContext http,JamanDbContext db,CancellationToken ct)=>{
            var id=Current(http);
            var active=await db.FindSession(id,ct);
            if(active==null || active.UserId!=Who(http).Id) return Results.Unauthorized();
            await db.EndSessions(active,id,"logout",Who(http),"خروج کاربر",DateTime.UtcNow,ct);
            return Results.NoContent();
        });
        static void RecentAuthentication(HttpContext http)
        {
            var now=DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            if(http.User.Identity?.IsAuthenticated==true && (!long.TryParse(http.User.FindFirst("auth_time")?.Value,out var auth) ||
               auth<now-600 || auth>now+30))throw new RequestError("ابتدا با احراز هویت چندمرحله‌ای دوباره وارد شوید",403);
        }
        api.MapEnrollment(secured,access,demo,RecentAuthentication);
        secured.MapGet("/listing-photo",(HttpContext h,Guid stayId,int index,IListingStore store,CancellationToken ct)=>
            store.Photo(Who(h),stayId,index,ct));
        secured.MapGet("/host/house-rules",(HttpContext h,Guid stayId,ListingHandler handler,CancellationToken ct)=>
            handler.Selection(Who(h),stayId,ct));
        secured.MapPut("/host/house-rules",async (HttpContext h,HouseChange change,ListingHandler handler,JamanDbContext db,CancellationToken ct)=>{
            await using var tx=await db.Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            try
            {
                var result=await handler.SelectRules(Who(h),change,ct);
                await tx.CommitAsync(ct);
                return result;
            }
            catch(Exception e) when(e.GetBaseException() is SqlException{Number:1205})
            {throw new RequestError("اطلاعات هم‌زمان تغییر کرد. صفحه را تازه کنید",409);}
        });
        secured.MapGet("/host/listings",(HttpContext h,Guid? id,Guid? stayId,ListingHandler handler,CancellationToken ct)=>
            handler.Read(Who(h),id,stayId,ct));
        secured.MapPut("/host/listings",async (HttpContext h,ListingChange change,ListingHandler handler,JamanDbContext db,CancellationToken ct)=>{
            await using var tx=await db.Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            try
            {
                var result=await handler.Change(Who(h),change,ct);
                await tx.CommitAsync(ct);
                return result;
            }
            catch(Exception e) when(e.GetBaseException() is SqlException{Number:1205})
            {throw new RequestError("پیش‌نویس هم‌زمان تغییر کرد. صفحه را تازه کنید",409);}
        });
        secured.MapGet("/host/bank-accounts", (HttpContext h, OwnerBankHandler s, CancellationToken ct) => s.Read(Who(h),ct));
        secured.MapPut("/host/bank-accounts", async (HttpContext h, BankChange change, OwnerBankHandler s, CancellationToken ct) =>
        {
            RecentAuthentication(h);
            if (h.User.Identity?.IsAuthenticated == true && !h.User.HasClaim("amr","mfa"))
                throw new RequestError("برای تغییر حساب بانکی ورود چندمرحله‌ای لازم است.",403);
            await s.Change(Who(h),change,ct);
            return Results.NoContent();
        });
        secured.MapGet("/guest/settings",(HttpContext h,GuestSettingsHandler s,CancellationToken ct)=>s.Read(Who(h),Current(h),ct));
        secured.MapPut("/guest/settings",(HttpContext h,GuestSettingsCommand c,GuestSettingsHandler s,CancellationToken ct)=>s.Update(Who(h),Current(h),c,ct));
        secured.MapGet("/guest/profile",(HttpContext h,GuestProfileHandler s,CancellationToken ct)=>s.Read(Who(h),ct));
        secured.MapPut("/guest/profile",(HttpContext h,GuestProfileCommand c,GuestProfileHandler s,CancellationToken ct)=>s.Update(Who(h),c,ct));
        secured.MapGet("/host/profile",(HttpContext h,OwnerProfileHandler s,CancellationToken ct)=>s.Read(Who(h),ct));
        secured.MapPut("/host/profile",(HttpContext h,OwnerProfileCommand c,OwnerProfileHandler s,CancellationToken ct)=>s.Update(Who(h),c,ct));
        secured.MapGet("/admin/financial-reports",(HttpContext http,FinancialReports handler,string? owner,string? kind,
            DateOnly? from,DateOnly? to,int? page,string? view,CancellationToken ct)=>
            handler.Report(Who(http),new(from,to,owner,kind),page??1,view??"overview",ct));
        secured.MapPut("/admin/financial-reports/export",async (HttpContext http,FinancialReports handler,FinancialExport command,CancellationToken ct)=>{
            RecentAuthentication(http);
            return Results.Json(await handler.Export(Who(http),command,ct));
        });
        secured.MapGet("/admin/reconciliation",(HttpContext http,ReconciliationHandler handler,string? provider,string? state,
            DateOnly? from,DateOnly? to,int? page,CancellationToken ct)=>handler.List(Who(http),new(provider,from,to,state,page??1),ct));
        secured.MapGet("/admin/reconciliation/{id:guid}",(HttpContext http,Guid id,ReconciliationHandler handler,CancellationToken ct)=>
            handler.Detail(Who(http),id,ct));
        secured.MapPut("/admin/reconciliation/preview",async (HttpContext http,ReconciliationHandler handler,BankStatement statement,CancellationToken ct)=>{
            RecentAuthentication(http);
            return Results.Json(await handler.Preview(Who(http),statement,ct));
        });
        secured.MapPut("/admin/reconciliation",async (HttpContext http,ReconciliationHandler handler,BankCommand command,CancellationToken ct)=>{
            RecentAuthentication(http);
            await handler.Change(Who(http),command,ct);
        });
        secured.MapPut("/admin/reconciliation/export",async (HttpContext http,ReconciliationHandler handler,BankExport command,CancellationToken ct)=>{
            RecentAuthentication(http);
            return Results.Json(await handler.Export(Who(http),command,ct));
        });
        secured.MapGet("/admin/refunds",(HttpContext http,RefundHandler handler,string? q,string? status,
            DateOnly? from,DateOnly? to,int? page,CancellationToken ct)=>handler.List(Who(http),new(q,status,from,to,page??1),ct));
        secured.MapGet("/admin/refunds/{id:guid}",(HttpContext http,Guid id,bool? payment,RefundHandler handler,CancellationToken ct)=>
            handler.Detail(Who(http),id,payment==true,ct));
        secured.MapPut("/admin/refunds",async (HttpContext http,RefundHandler handler,RefundCommand command,CancellationToken ct)=>{
            RecentAuthentication(http);
            await handler.Change(Who(http),command,ct);
        });
        secured.MapPut("/admin/refunds/export",async (HttpContext http,RefundHandler handler,RefundExport command,CancellationToken ct)=>{
            RecentAuthentication(http);
            return Results.Json(await handler.Export(Who(http),command,ct));
        });
        secured.MapGet("/admin/payouts",(HttpContext http,PayoutHandler handler,string? q,string? status,string? hostId,
            DateOnly? from,DateOnly? to,int? page,CancellationToken ct)=>handler.List(Who(http),new(q,status,hostId,from,to,page??1),ct));
        secured.MapGet("/admin/payouts/{id:guid}",(HttpContext http,Guid id,PayoutHandler handler,CancellationToken ct)=>
            handler.Detail(Who(http),id,ct));
        secured.MapGet("/chats",(HttpContext h, Guid? bookingId, BookingChatHandler chat, CancellationToken ct)=>
            chat.List(Who(h),bookingId,ct));
        secured.MapGet("/chats/{bookingId:guid}",(HttpContext h, Guid bookingId, Guid? before, BookingChatHandler chat, CancellationToken ct)=>
            chat.Messages(Who(h),bookingId,before,ct));
        secured.MapPut("/chats/{bookingId:guid}",(HttpContext h, Guid bookingId, SendBookingMessage command, BookingChatHandler chat, CancellationToken ct)=>
            chat.Send(Who(h),bookingId,command,ct));
        secured.MapPut("/chats/{bookingId:guid}/read",(HttpContext h, Guid bookingId, ReadBookingMessages command, BookingChatHandler chat, CancellationToken ct)=>
            chat.Read(Who(h),bookingId,command,ct));
        static async Task<T> SerializableChange<T>(JamanDbContext db,Func<Task<T>> work,CancellationToken ct)
        {
            try
            {
                await using var tx=await db.Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
                var result=await work();
                await tx.CommitAsync(ct);
                return result;
            }
            catch(Exception e) when(e is DbUpdateConcurrencyException ||
                e.GetBaseException() is SqlException {Number:1205 or 2601 or 2627} ||
                e.GetBaseException().Message.Contains("UNIQUE constraint failed") ||
                e.GetBaseException().Message.Contains("database is locked"))
            {throw new RequestError("اطلاعات هم‌زمان تغییر کرده است. صفحه را تازه کنید.",409);}
        }
        secured.MapGet("/host/competitors",(HttpContext h,MarketHandler handler,Guid stayId,DateOnly start,int nights,int guests,string area,bool sameKind,bool similarCapacity,CancellationToken ct)=>
            handler.Read(Who(h),new(stayId,start,nights,guests,area,sameKind,similarCapacity),ct));
        secured.MapPut("/host/competitors",(HttpContext h,MarketHandler handler,SaveMarketReport input,JamanDbContext db,CancellationToken ct)=>
            SerializableChange(db,()=>handler.Save(Who(h),input,ct),ct));
        secured.MapGet("/host/checkin",(HttpContext h,VisitHandler handler,Guid? bookingId,Guid? stayId,string? state,
            string? q,int? page,CancellationToken ct)=>handler.List(Who(h),new(bookingId,stayId,state,q,page??1),ct));
        secured.MapPut("/host/checkin",(HttpContext h,VisitHandler handler,VisitChange change,JamanDbContext db,CancellationToken ct)=>
            SerializableChange(db,async ()=>{await handler.Apply(Who(h),change,ct);return true;},ct));
        secured.MapGet("/host/team",(HttpContext h,TeamHandler team,CancellationToken ct)=>team.List(Who(h),ct));
        secured.MapPut("/host/team",(HttpContext h,TeamHandler team,TeamChange c,JamanDbContext db,CancellationToken ct)=>
            SerializableChange(db,()=>team.Change(Who(h),c,ct),ct));
        secured.MapGet("/host/team/work",(HttpContext h,TeamHandler team,Guid stayId,DateOnly? start,JamanDbContext db,CancellationToken ct)=>
            SerializableChange(db,()=>team.Board(Who(h),stayId,start,ct),ct));
        secured.MapPut("/host/team/work",(HttpContext h,TeamHandler team,TeamOperation op,JamanDbContext db,CancellationToken ct)=>
            SerializableChange(db,async ()=>{await team.Work(Who(h),op,ct);return true;},ct));
        secured.MapGet("/host/wallet", (HttpContext h, OwnerWalletHandler handler, DateOnly? from, DateOnly? to,
            string? direction, int? page, CancellationToken ct) =>
            handler.Read(Who(h),new(from,to,direction,null,page??1),ct));
        secured.MapGet("/host/payouts/{id:guid}", (HttpContext h, Guid id, OwnerWalletHandler handler, CancellationToken ct) =>
            handler.Receipt(Who(h),id,ct));
        secured.MapPut("/host/payouts", (HttpContext h, OwnerWithdrawal input, OwnerWalletHandler handler, CancellationToken ct) =>
        {
            RecentAuthentication(h);
            if (h.User.Identity?.IsAuthenticated == true && !h.User.HasClaim("amr","mfa"))
                throw new RequestError("برای ثبت درخواست، ورود چندمرحله‌ای لازم است.",403);
            return handler.Request(Who(h),input,ct);
        });
        secured.MapPut("/host/payouts/cancel", (HttpContext h, OwnerCancellation input, OwnerWalletHandler handler, CancellationToken ct) =>
        {
            RecentAuthentication(h);
            if (h.User.Identity?.IsAuthenticated == true && !h.User.HasClaim("amr","mfa"))
                throw new RequestError("برای لغو درخواست، ورود چندمرحله‌ای لازم است.",403);
            return handler.Cancel(Who(h),input,ct);
        });
        secured.MapGet("/host/payouts",(HttpContext http,PayoutHandler handler,int? page,string? q,string? status,DateOnly? from,DateOnly? to,CancellationToken ct)=>
            handler.Mine(Who(http),page??1,ct,q,status,from,to));
        secured.MapPut("/admin/payouts",async (HttpContext http,PayoutHandler handler,PayoutCommand command,CancellationToken ct)=>{
            RecentAuthentication(http);
            await handler.Change(Who(http),command,ct);
        });
        secured.MapPut("/admin/payouts/export",async (HttpContext http,PayoutHandler handler,PayoutExport command,CancellationToken ct)=>{
            RecentAuthentication(http);
            return Results.Json(await handler.Export(Who(http),command,ct));
        });
        secured.MapGet("/admin/commissions",(HttpContext http,CommissionHandler handler,string? scope,string? q,string? status,
            int? page,DateOnly? from,DateOnly? to,bool? report,CancellationToken ct)=>
            handler.List(Who(http),new(scope,q,status,page??1,from,to),report==true,ct));
        secured.MapGet("/admin/commissions/preview",(HttpContext http,CommissionHandler handler,string scope,string amountIrr,
            DateOnly? day,CancellationToken ct)=>handler.Preview(Who(http),scope,amountIrr,day,ct));
        secured.MapPut("/admin/commissions/export",async (HttpContext http,CommissionHandler handler,CommissionExport command,CancellationToken ct)=>{
            RecentAuthentication(http);
            return Results.Json(await handler.Export(Who(http),command,ct));
        });
        secured.MapPut("/admin/commissions",async (HttpContext http,CommissionHandler handler,RateChange command,CancellationToken ct)=>{
            RecentAuthentication(http);
            await handler.Change(Who(http),command,ct);
        });
        secured.MapGet("/admin/wallets",(HttpContext http,WalletHandler handler,string? q,string? kind,string? status,
            string? userId,int? page,CancellationToken ct)=>handler.List(Who(http),new(q,kind,status,userId,page??1),ct));
        secured.MapGet("/admin/wallets/requests",(HttpContext http,WalletHandler handler,string? status,Guid? walletId,
            int? page,CancellationToken ct)=>handler.Queue(Who(http),status,walletId,page??1,ct));
        secured.MapGet("/admin/wallets/{id:guid}",(HttpContext http,WalletHandler handler,Guid id,DateOnly? from,
            DateOnly? to,string? direction,string? q,int? page,CancellationToken ct)=>
            handler.Detail(Who(http),id,new(from,to,direction,q,page??1),ct));
        secured.MapPut("/admin/wallets/change",async (HttpContext http,WalletHandler handler,WalletCommand command,CancellationToken ct)=>{
            RecentAuthentication(http);
            await handler.Change(Who(http),command,ct);
        });
        secured.MapPut("/admin/wallets/export",async (HttpContext http,WalletHandler handler,WalletExport command,CancellationToken ct)=>{
            RecentAuthentication(http);
            return Results.Json(await handler.Export(Who(http),command,ct));
        });
        secured.MapGet("/admin/payments",(HttpContext http,FinanceHandler handler,string? view,string? q,string? status,
            string? kind,string? review,string? provider,DateOnly? from,DateOnly? to,int? page,int? size,string? guest,CancellationToken ct)=>
            handler.List(Who(http),new(view??"payments",q,status,kind,review,provider,from,to,page??1,size??10,guest),ct));
        secured.MapGet("/admin/payments/{id:guid}",(HttpContext http,FinanceHandler handler,Guid id,CancellationToken ct)=>
            handler.Detail(Who(http),id,ct));
        secured.MapPut("/admin/payments/review",async (HttpContext http,FinanceHandler handler,ReviewPayment command,CancellationToken ct)=>{
            RecentAuthentication(http);
            await handler.Review(Who(http),command,ct);
        });
        secured.MapPut("/admin/payments/export",async (HttpContext http,FinanceHandler handler,FinanceExport command,CancellationToken ct)=>{
            RecentAuthentication(http);
            return Results.Json(await handler.Export(Who(http),command,ct));
        });
        secured.MapGet("/admin/activity",(HttpContext http,ActivityHandler handler,string? actorId,string? category,
            string? outcome,string? q,DateOnly? from,DateOnly? to,DateTimeOffset? snapshot,int? page,CancellationToken ct)=>
            handler.Report(Who(http),new(actorId,category,outcome,q,from,to,snapshot,page??1),ct));
        secured.MapPut("/admin/activity/export",async (HttpContext http,ActivityHandler handler,ActivityExport command,CancellationToken ct)=>{
            var now=DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            if(http.User.Identity?.IsAuthenticated==true &&
                (!long.TryParse(http.User.FindFirst("auth_time")?.Value,out var auth) || auth<now-600 || auth>now+30))
                throw new RequestError("برای دریافت خروجی، دوباره با احراز هویت چندمرحله‌ای وارد شوید.",403);
            return Results.Json(await handler.Export(Who(http),command,ct));
        });
        secured.MapGet("/admin/fraud",(HttpContext http,FraudHandler handler,string? userId,string? q,
            string? status,string? rule,int? priority,int? page,CancellationToken ct)=>
            handler.List(Who(http),new(userId,q,status,rule,priority,page??1),ct));
        secured.MapGet("/admin/fraud/{id:guid}",(HttpContext http,Guid id,FraudHandler handler,CancellationToken ct)=>
            handler.Detail(Who(http),id,ct));
        secured.MapPut("/admin/fraud",async (HttpContext http,ReviewCommand command,FraudHandler handler,CancellationToken ct)=>{
            if(http.User.Identity?.IsAuthenticated==true && command.Action is "confirmed" or "dismissed" or "upheld" or "overturned")
            {
                var now=DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                if(!long.TryParse(http.User.FindFirst("auth_time")?.Value,out var auth) || auth<now-600 || auth>now+30)
                    throw new RequestError("برای ثبت تصمیم، دوباره با احراز هویت چندمرحله‌ای وارد شوید.",403);
            }
            return Results.Json(await handler.Change(Who(http),command,ct));
        });
        secured.MapGet("/appeals",(HttpContext http,FraudHandler handler,CancellationToken ct)=>handler.Mine(Who(http),ct));
        secured.MapPut("/appeals",(HttpContext http,AppealCommand command,FraudHandler handler,CancellationToken ct)=>
            handler.Appeal(Who(http),command,ct));
        secured.MapGet("/admin/sessions",(HttpContext http,SecurityHandler handler,string? userId,string? q,
            string? status,string? platform,Guid? device,bool? group,int? page,CancellationToken ct)=>
            handler.List(Who(http),Current(http),new(userId,q,status,platform,device,group==true,page??1),ct));
        secured.MapPut("/admin/sessions/revoke",async (HttpContext http,SecurityHandler handler,EndSessions command,CancellationToken ct)=>{
            if(http.User.Identity?.IsAuthenticated==true)
            {
                var now=DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                if(!long.TryParse(http.User.FindFirst("auth_time")?.Value,out var auth) || auth<now-600 || auth>now+30)
                    throw new RequestError("برای لغو نشست، دوباره با احراز هویت چندمرحله‌ای وارد شوید.",403);
            }
            await handler.Revoke(Who(http),Current(http),command,ct);
        });
        foreach(var admin in new[]{true,false})
        {
            var disputes=admin?"/admin/disputes":"/disputes";
            secured.MapGet(disputes,async (HttpContext h,DisputeHandler handler,Guid? id,Guid? evidence,string? state,
                string? category,string? priority,string? scope,string? q,int? page,Guid? stayId,CancellationToken ct)=>{
                h.Response.Headers.CacheControl="no-store";
                if(evidence is Guid key)return Results.Json(await handler.Image(Who(h),admin,key,ct));
                return Results.Json(await handler.Read(Who(h),admin,new(id,state,category,priority,scope,q,page??1,stayId),ct));
            });
            secured.MapPut(disputes,(HttpContext h,DisputeHandler handler,DisputeCommand c,CancellationToken ct)=>
                handler.Save(Who(h),admin,c,ct));
            var campaigns=admin?"/admin/campaigns":"/host/campaigns";
            secured.MapGet(campaigns,(HttpContext h,CampaignHandler handler,Guid? id,CancellationToken ct)=>
                handler.Read(Who(h),admin,id,ct));
            secured.MapPut(campaigns,(HttpContext h,CampaignHandler handler,CampaignInput input,CancellationToken ct)=>
                handler.Save(Who(h),admin,input,ct));
            var path=admin?"/admin/reviews":"/reviews";
            secured.MapGet(path,(HttpContext h,GuestReviews handler,Guid? id,Guid? stayId,string? status,string? issue,
                int? rating,string? q,int? page,Guid? bookingId,CancellationToken ct)=>
                handler.Read(Who(h),admin,new(id,stayId,status,issue,rating,q,page??1,bookingId),ct));
            secured.MapPut(path,(HttpContext h,GuestReviews handler,StayReviewCommand c,CancellationToken ct)=>
                handler.Save(Who(h),admin,c,ct));
        }
        secured.MapGet("/admin/amenities",(HttpContext h,AmenityHandler handler,Guid? id,CancellationToken ct)=>
            handler.Read(Who(h),id,ct));
        secured.MapPut("/admin/amenities",(HttpContext h,AmenityHandler handler,AmenityCommand c,CancellationToken ct)=>
            handler.Save(Who(h),c,ct));
        secured.MapGet("/admin/locations",(HttpContext h,LocationHandler handler,Guid? id,string? level,CancellationToken ct)=>
            handler.Read(Who(h),id,level,ct));
        secured.MapPut("/admin/locations",(HttpContext h,LocationHandler handler,LocationCommand c,CancellationToken ct)=>
            handler.Save(Who(h),c,ct));
        secured.MapGet("/admin/roles", (HttpContext http, AdminRolesHandler handler, CancellationToken ct) =>
            handler.Read(Who(http),ct));
        secured.MapPut("/admin/roles", async (HttpContext http, RoleCommand command, AdminRolesHandler handler, CancellationToken ct) =>
        {
            if (http.User.Identity?.IsAuthenticated==true)
            {
                var now=DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                if (!long.TryParse(http.User.FindFirst("auth_time")?.Value,out var auth) || auth<now-600 || auth>now+30)
                    throw new RequestError("برای تغییر نقش، دوباره با احراز هویت چندمرحله‌ای وارد شوید.",403);
            }
            await handler.Change(Who(http),command,ct);
        });
        secured.MapGet("/admin/users/{id}", (HttpContext http, string id, int? page,string? action,string? resource, UserDetailsHandler handler, CancellationToken ct) =>
            handler.Handle(new(Who(http), id, page ?? 1,action,resource), ct));
        secured.MapGet("/admin/accounts", (HttpContext http, string? id, AccountStatusHandler handler, CancellationToken ct) =>
            handler.List(Who(http), id, ct));
        secured.MapGet("/admin/users/{id}/history", (HttpContext http, string id, AccountStatusHandler handler, CancellationToken ct) =>
            handler.History(Who(http), id, ct));
        secured.MapPut("/admin/users/{id}/status", (HttpContext http, string id, AccountChange change, AccountStatusHandler handler, CancellationToken ct) =>
            handler.Change(Who(http), id, change, ct));
        secured.MapGet("/admin/hosts", (HttpContext http, HostsHandler handler, CancellationToken ct) =>
            handler.List(Who(http), ct));
        secured.MapGet("/admin/hosts/{id}/history", (HttpContext http, string id, HostsHandler handler, CancellationToken ct) =>
            handler.History(Who(http), id, ct));
        secured.MapPut("/admin/hosts/{id}/status", (HttpContext http, string id, HostChange change, HostsHandler handler, CancellationToken ct) =>
            handler.Change(Who(http), id, change, ct));
        secured.MapGet("/admin/notifications",(HttpContext h,Guid? id,BroadcastHandler s,CancellationToken ct)=>
            s.Read(Who(h),id,ct));
        secured.MapPut("/admin/notifications",(HttpContext h,BroadcastCommand c,BroadcastHandler s,CancellationToken ct)=>
            s.Change(Who(h),c,ct));
        secured.MapGet("/notifications",(HttpContext h,int? page,bool? unread,string? q,BroadcastHandler s,CancellationToken ct)=>
            s.Inbox(Who(h),page??1,unread??false,ct,q));
        secured.MapPut("/notifications",(HttpContext h,InboxCommand c,BroadcastHandler s,CancellationToken ct)=>
            s.UpdateInbox(Who(h),c,ct));
        secured.MapGet("/admin/ai",(HttpContext h,string? feature,string? filter,int? page,AiHandler s,CancellationToken ct)=>
            s.Read(Who(h),feature,filter??"all",page??1,ct));
        secured.MapPut("/admin/ai",(HttpContext h,AiCommand c,AiHandler s,CancellationToken ct)=>{
            if(c.Action=="configure")RecentAuthentication(h);
            return s.Change(Who(h),c,ct);
        });
        secured.MapGet("/admin/backup",(HttpContext h,int? page,bool? history,Guid? source,BackupHandler s,CancellationToken ct)=>
            s.Read(Who(h),page??1,history??false,source,ct));
        secured.MapPut("/admin/backup",(HttpContext h,BackupCommand c,BackupHandler s,CancellationToken ct)=>{
            RecentAuthentication(h);
            return s.Change(Who(h),Current(h),c,ct);
        });
        secured.MapGet("/admin/monitoring",(HttpContext h,int? minutes,MonitoringHandler s,CancellationToken ct)=>{
            h.Response.Headers.CacheControl="no-store";
            return s.Read(Who(h),minutes??15,ct);
        });
        secured.MapPut("/admin/monitoring",(HttpContext h,MonitorAck c,MonitoringHandler s,CancellationToken ct)=>
            s.Acknowledge(Who(h),c,ct));
        secured.MapGet("/admin/sms",(HttpContext h,CancellationToken ct)=>{
            h.Response.Headers.CacheControl="no-store";
            return h.RequestServices.GetRequiredService<SmsService>().Read(Who(h),ct);
        });
        secured.MapPut("/admin/sms",(HttpContext h,SmsUpdate change,CancellationToken ct)=>{
            RecentAuthentication(h);
            h.Response.Headers.CacheControl="no-store";
            return h.RequestServices.GetRequiredService<SmsService>().Save(Who(h),change,ct);
        });
        secured.MapGet("/admin/integrations",(HttpContext h,string? service,string? mode,IntegrationHandler s,CancellationToken ct)=>
            s.Read(Who(h),mode??"sandbox",service,ct));
        secured.MapPut("/admin/integrations",(HttpContext h,IntegrationCommand c,IntegrationHandler s,CancellationToken ct)=>{
            if(c.Action=="rotate"||c.Mode=="production")RecentAuthentication(h);
            return s.Change(Who(h),c,ct);
        });
        api.MapPublicContent();
        secured.MapGet("/admin/blog",(HttpContext h,Guid? id,int? version,bool? audit,BlogHandler s,CancellationToken ct)=>
            audit==true?s.Audit(Who(h),ct):s.Admin(Who(h),id,version,ct));
        secured.MapPut("/admin/blog",(HttpContext h,BlogChange c,BlogHandler s,CancellationToken ct)=>
            s.Change(Who(h),c,ct));
        secured.MapGet("/admin/content",(HttpContext h,Guid? id,int? version,ContentHandler s,CancellationToken ct)=>{
            h.Response.Headers.CacheControl="no-store";
            return s.Admin(Who(h),id,version,ct);
        });
        secured.MapPut("/admin/content",(HttpContext h,ContentChange c,ContentHandler s,CancellationToken ct)=>
            s.Change(Who(h),c,ct));
        api.MapGet("/mode", () => access.Panels == null ? (object)new { demo } : new { demo, panelOtp = true });
        secured.MapGet("/workspace", async (HttpContext http, WorkspaceHandler query, CancellationToken ct) =>
        {
            var actor = Who(http);
            var data = await query.Handle(new(actor), ct);
            var people = accounts.Where(x => actor.Can("users.read") || ((actor.Can("roles.read") || actor.Can("audit.read")) && x.Role=="admin") ||
                (actor.Can("hosts.read") && x.Role=="host") || data.Tickets.Any(t=>t.Sender==x.Id) || x.Id == actor.Id ||
                data.Stays.Any(s => s.Owner == x.Id) || data.Bookings.Any(b => b.Guest == x.Id))
                .Select(x => new Actor(x.Id, x.Name, x.Role)).ToArray();
            var dynamicIds=data.Stays.Select(x=>x.Owner).Concat(data.Tickets.Select(t=>t.Sender)).Concat(data.Bookings.Select(b=>b.Guest)).Append(actor.Id).Distinct().ToArray();
            var db=http.RequestServices.GetRequiredService<JamanDbContext>();
            var enrolled=await (from u in db.Set<Users>() join h in db.Set<Jaman.Domain.HostEnrollment>() on u.Id equals h.UserId
                where h.SelfService&&(actor.Can("users.read")||actor.Can("hosts.read")||dynamicIds.Contains(u.Id))
                select new Actor(u.Id,u.DisplayName,"host")).ToArrayAsync(ct);
            var travelers=await (from u in db.Set<Users>() join g in db.Set<GuestProfiles>() on u.Id equals g.UserId
                where actor.Can("users.read") || dynamicIds.Contains(u.Id)
                select new Actor(u.Id,u.DisplayName,"guest")).ToArrayAsync(ct);
            people=travelers.Concat(people).Concat(enrolled).DistinctBy(x=>x.Id).ToArray();
            if(actor.Role=="host"&&enrolled.All(x=>x.Id!=actor.Id))
            {
                var verifiedName=await (from u in db.Set<Users>() join h in db.Set<HostProfiles>() on u.Id equals h.UserId
                    where u.Id==actor.Id&&h.VerifiedUtc!=null select u.DisplayName).SingleOrDefaultAsync(ct);
                if(verifiedName!=null)data=data with{Me=actor with{Name=verifiedName}};
            }
            if (actor.Role == "guest")
                foreach (var listing in data.Stays) listing.Reason = "";
            return data with { People = people };
        });
        secured.MapPut("/host/pricing/suggest", (HttpContext h, SmartPrices input, StayCommands handler, CancellationToken ct) =>
            handler.SuggestPrices(Who(h), input, false, ct));
        secured.MapPut("/host/pricing/confirm", (HttpContext h, SmartPrices input, StayCommands handler, JamanDbContext db, CancellationToken ct) =>
            SerializableChange(db, () => handler.SuggestPrices(Who(h), input, true, ct), ct));
        secured.MapPut("/host/pricing/preview", (HttpContext h, BulkPrices input, StayCommands handler, CancellationToken ct) =>
            handler.PriceBatch(Who(h), input, false, ct));
        secured.MapPut("/host/pricing", async (HttpContext h, BulkPrices input, StayCommands handler, JamanDbContext db, CancellationToken ct) =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
            try
            {
                var result = await handler.PriceBatch(Who(h), input, true, ct);
                await tx.CommitAsync(ct);
                return Results.Ok(result.Stamp);
            }
            catch (Exception ex) when (ex.GetBaseException() is SqlException { Number: 1205 })
            {
                throw new RequestError("قیمت‌ها هم‌زمان در حال تغییر هستند. دوباره پیش‌نمایش بگیرید.", 409);
            }
        });
        secured.MapPut("/host/calendar", async (HttpContext h, CalendarChange change, StayCommands handler, JamanDbContext db, CancellationToken ct) =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
            try
            {
                var changed = await handler.ChangeCalendar(Who(h), change, ct);
                await tx.CommitAsync(ct);
                return new { changed };
            }
            catch (Exception ex) when (ex.GetBaseException() is SqlException { Number: 1205 })
            {
                throw new RequestError("تقویم هم‌زمان در حال تغییر است. دوباره بررسی کنید.", 409);
            }
        });
        // Only expose unavailable dates, never booking identities or the host's private notes.
        secured.MapGet("/stay-calendar", async (HttpContext h, Guid stayId, DateOnly start, int guests,
            JamanDbContext db, CancellationToken ct) =>
        {
            if (Who(h).Role != "guest") throw new RequestError("دسترسی ندارید", 403);
            if (guests is < 1 or > 100 || start > DateOnly.MaxValue.AddDays(-62))
                throw new RequestError("تعداد مهمان یا تاریخ معتبر نیست");
            if (!await db.AvailableStays.AnyAsync(s => s.Id == stayId, ct))
                throw new RequestError("اقامتگاه پیدا نشد", 404);
            var end = start.AddDays(62);
            var restricted = db.Set<Jaman.Domain.NightLimit>()
                .Where(n => n.StayId == stayId && n.Night >= start && n.Night < end &&
                    (n.BlockReason != null || n.Capacity < guests)).Select(n => n.Night);
            return await db.Nights.Where(n => n.StayId == stayId && n.Night >= start && n.Night < end)
                .Select(n => n.Night).Union(restricted).OrderBy(n => n).ToArrayAsync(ct);
        });
        secured.MapGet("/unavailable", async (HttpContext h, DateOnly arrival, DateOnly departure, int? guests, JamanDbContext db, CancellationToken ct) =>
        {
            if (Who(h).Role != "guest") throw new RequestError("دسترسی ندارید", 403);
            if (departure <= arrival || departure.DayNumber - arrival.DayNumber > 90)
                throw new RequestError("بازه نامعتبر است");
            if (guests is < 1 or > 100) throw new RequestError("تعداد مهمان معتبر نیست");
            var count = guests ?? 1;
            var restricted = db.Set<Jaman.Domain.NightLimit>()
                .Where(n => n.Night >= arrival && n.Night < departure &&
                    (n.BlockReason != null || n.Capacity < count) && db.AvailableStays.Any(s => s.Id == n.StayId))
                .Select(n => n.StayId);
            return await db.Nights.Where(n => n.Night >= arrival && n.Night < departure &&
                db.AvailableStays.Any(s => s.Id == n.StayId))
                .Select(n => n.StayId).Union(restricted).ToArrayAsync(ct);
        });
        secured.MapPut("/favorites/{id:guid}", async (Guid id, bool saved, HttpContext h, JamanDbContext db, CancellationToken ct) =>
        {
            var a = Who(h);
            if (a.Role != "guest") return Results.StatusCode(403);
            var row = await db.Set<Favorites>().FindAsync([a.Id, id], ct);
            if (saved && row == null)
            {
                if (!await db.AvailableStays.AnyAsync(s => s.Id == id, ct)) return Results.NotFound();
                db.Add(new Favorites { UserId = a.Id, StayId = id, CreatedUtc = DateTime.UtcNow });
            }
            if (!saved && row != null) db.Remove(row);
            await db.Commit(ct);
            return Results.NoContent();
        });
        secured.MapPut("/stays/{id:guid}/rate", (HttpContext h, Guid id, RateCommand c, StayCommands s, CancellationToken ct) =>
            s.SetRate(Who(h), id, c, ct));
        secured.MapPost("/stays", async (HttpContext h, StayCommand c, StayCommands s, JamanDbContext db,CancellationToken ct) =>
        {
            await using var tx=await db.Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            var result=await s.Save(Who(h), null, c, ct);
            await tx.CommitAsync(ct);
            return result;
        });
        secured.MapPut("/stays/{id:guid}", async (HttpContext h, Guid id, StayCommand c, StayCommands s, JamanDbContext db,CancellationToken ct) =>
        {
            await using var tx=await db.Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            var result=await s.Save(Who(h), id, c, ct);
            await tx.CommitAsync(ct);
            return result;
        });
        secured.MapPost("/stays/{id:guid}/review", async (HttpContext h, Guid id, Decision c, StayCommands s, JamanDbContext db,CancellationToken ct) =>
        {
            await using var tx=await db.Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
            await s.Review(Who(h), id, c, ct);
            await tx.CommitAsync(ct);
        });
        secured.MapGet("/bookings/{id:guid}/payments",(HttpContext h,Guid id,GuestPaymentHandler service,CancellationToken ct)=>
            service.Read(Who(h),id,ct));
        secured.MapPost("/bookings/{id:guid}/payments",(HttpContext h,Guid id,StartPayment request,GuestPaymentHandler service,CancellationToken ct)=>
            service.Start(Who(h),id,request,ct));
        secured.MapPost("/bookings/{id:guid}/payments/verify",(HttpContext h,Guid id,VerifyPayment request,GuestPaymentHandler service,CancellationToken ct)=>
            service.Verify(Who(h),id,request,ct));
        secured.MapGet("/guest/trip-planner",(HttpContext h,TripPlanner planner,CancellationToken ct)=>planner.Read(Who(h),ct));
        secured.MapPut("/guest/trip-planner",(HttpContext h,TripCommand command,TripPlanner planner,CancellationToken ct)=>planner.Run(Who(h),command,ct));
        secured.MapGet("/guest/loyalty",(HttpContext h,LoyaltyHandler club,CancellationToken ct)=>club.Read(Who(h),ct));
        secured.MapPut("/guest/loyalty",(HttpContext h,LoyaltyCommand command,LoyaltyHandler club,CancellationToken ct)=>club.Save(Who(h),command,ct));
        secured.MapGet("/guest/price-alerts",(HttpContext h,Guid? history,PriceAlertHandler alerts,CancellationToken ct)=>
            alerts.Read(Who(h),history,ct));
        secured.MapPut("/guest/price-alerts",(HttpContext h,PriceAlertCommand command,PriceAlertHandler alerts,CancellationToken ct)=>
            alerts.Save(Who(h),command,ct));
        secured.MapGet("/guest/costs",(HttpContext h,Guid bookingId,CampaignHandler campaigns,CancellationToken ct)=>
            campaigns.Costs(Who(h),bookingId,ct));
        secured.MapGet("/guest/conditions",(HttpContext h,Guid? stayId,Guid? bookingId,DateOnly? arrival,GuestConditionsHandler service,CancellationToken ct)=>
            service.Handle(Who(h),new(stayId,bookingId,arrival),ct));
        secured.MapPut("/bookings/quote",(HttpContext h,BookingCommand c,StayCommands s,CancellationToken ct)=>
            s.Quote(Who(h),c,ct));
        secured.MapPost("/bookings", async (HttpContext h, BookingCommand c, StayCommands s, JamanDbContext db, CancellationToken ct) =>
        {
            var key = h.Request.Headers["Idempotency-Key"].ToString();
            var actor = Who(h);
            for (var attempt = 0; ; attempt++)
            {
                try
                {
                    if (await s.Replay(actor, c, key, ct) is Guid previous) return previous;
                    try
                    {
                        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
                        var id = await s.Book(actor, c, key, ct);
                        await tx.CommitAsync(ct);
                        return id;
                    }
                    catch (RequestError ex) when (ex.Code == 409)
                    {
                        db.ChangeTracker.Clear();
                        if (await s.Replay(actor, c, key, ct) is Guid replay) return replay;
                        throw;
                    }
                }
                // SQL Server rolls back the victim. Recheck the same idempotency key before retrying.
                catch (Exception ex) when (ex.GetBaseException() is SqlException { Number: 1205 })
                {
                    db.ChangeTracker.Clear();
                    if (attempt >= 3) throw new RequestError("سامانه مشغول است. درخواست را دوباره ارسال کنید.",503);
                    await Task.Delay(Random.Shared.Next(25,75) << attempt,ct);
                }
            }
        });
        secured.MapPost("/bookings/{id:guid}", (HttpContext h, Guid id, Decision c, StayCommands s, JamanDbContext db,CancellationToken ct) =>
            SerializableChange(db,async ()=>{await s.Decide(Who(h), id, c, ct);return true;},ct));
        secured.MapGet("/tickets/{id:guid}",async (HttpContext h,Guid id,Guid? attachment,StayCommands s,CancellationToken ct)=>{
            h.Response.Headers.CacheControl="no-store";
            return Results.Json(await s.ReadTicket(Who(h),id,attachment,ct));
        });
        secured.MapPost("/tickets", (HttpContext h, MessageCommand c, StayCommands s, CancellationToken ct) =>
            s.Message(Who(h), null, c, ct));
        secured.MapPost("/tickets/{id:guid}", (HttpContext h, Guid id, MessageCommand c, StayCommands s, CancellationToken ct) =>
            s.Message(Who(h), id, c, ct));
    }
}
