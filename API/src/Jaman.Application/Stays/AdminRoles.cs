using Jaman.Domain.Platform;

namespace Jaman.Application.Stays;

public sealed record RolePolicy(string[] Roots, string[] Admins, HostModerators Hosts, AccountModerators Accounts)
{
    public static readonly Dictionary<string,string> Catalog = new()
    {
        ["users.read"]="مشاهدهٔ کاربران و پروندهٔ کامل با مشخصات پوشیده",
        ["users.manage"]="تغییر وضعیت مسافر و مالک",
        ["admins.manage"]="تغییر وضعیت مدیران دیگر",
        ["hosts.read"]="فهرست مالکان و وضعیت احراز هویت",
        ["hosts.manage"]="تعلیق و رفع تعلیق میزبانی",
        ["notifications.read"]="مشاهده اعلان‌های گروهی و گزارش ارسال",
        ["notifications.manage"]="ایجاد و ویرایش پیش‌نویس اعلان گروهی",
        ["notifications.send"]="ارسال، زمان‌بندی و لغو اعلان گروهی",
        ["verification.read"]="مشاهده صف احراز هویت و مدارک مالکیت",
        ["ownership.inspect"]="مشاهده امن مدارک مالکیت اقامتگاه",
        ["ownership.decide"]="تأیید یا درخواست اصلاح مدارک مالکیت",
        ["verification.inspect"]="پیش‌نمایش امن مدرک هویتی",
        ["verification.decide"]="تأیید یا درخواست اصلاح مدرک مالک",
        ["ai.read"]="مشاهده قابلیت‌ها و نتایج هوش مصنوعی",
        ["ai.manage"]="تغییر مدل، بودجه و وضعیت قابلیت‌ها",
        ["ai.run"]="اجرای سناریوی ارزیابی هوش مصنوعی",
        ["ai.review"]="امتیازدهی و بررسی انسانی نتایج",
        ["backup.read"]="مشاهده نسخه‌های پشتیبان و تاریخچه",
        ["backup.full"]="ایجاد نسخه پشتیبان کامل",
        ["backup.test"]="آزمون بازیابی پشتیبان",
        ["backup.restore"]="بازیابی نسخه در دیتابیس مستقل",
        ["monitoring.read"]="مشاهده مانیتورینگ سیستم و سوابق هشدارها",
        ["monitoring.manage"]="ثبت بررسی هشدارهای سیستم",
        ["integrations.read"]="مشاهده وضعیت و سوابق سرویس‌های خارجی",
        ["integrations.test"]="آزمون اتصال سرویس‌های خارجی",
        ["integrations.manage"]="تنظیم و فعال‌سازی پایش سرویس‌های خارجی",
        ["integrations.rotate"]="چرخش کلید سرویس‌های خارجی",
        ["content.read"]="مشاهده نسخه‌ها و پیش‌نمایش محتوا",
        ["content.manage"]="تنظیم و بازیابی پیش‌نویس بنر و محتوای سایت",
        ["content.publish"]="انتشار و بایگانی محتوای سایت",
        ["disputes.read"]="مشاهده صف و گفت‌وگوی پرونده‌های اختلاف",
        ["disputes.manage"]="رسیدگی، بررسی شواهد، تصمیم و ارجاع اختلاف",
        ["disputes.finance"]="بررسی شواهد و ثبت نتیجه ارجاع مالی اختلاف",
        ["campaigns.read"]="مشاهده کمپین‌ها، کدها و مصرف بودجه",
        ["campaigns.manage"]="مدیریت کمپین‌ها و کدهای تخفیف",
        ["reviews.read"]="مشاهده نظرات و امتیازات",
        ["reviews.manage"]="بررسی نظر، پاسخ، گزارش تخلف و اعتراض",
        ["amenities.read"]="مشاهده فهرست امکانات اقامتگاه",
        ["amenities.manage"]="ثبت، ویرایش و انتشار امکانات اقامتگاه",
        ["locations.read"]="مشاهده استان‌ها، شهرها و مناطق",
        ["locations.manage"]="مدیریت و انتشار مقصدها",
        ["stays.review"]="مشاهده و بررسی اقامتگاه‌ها و محتوا",
        ["bookings.read"]="مشاهده رزروها، مبالغ و گزارش مالی",
        ["bookings.manage"]="لغو رزروها",
        ["tickets.reply"]="مشاهده و پاسخ به تیکت‌ها",
        ["financialreports.read"]="مشاهده گزارش تلفیقی مالی، مالکان و ریز اسناد",
        ["financialreports.export"]="دریافت اکسل گزارش مالی",
        ["reconciliation.read"]="مشاهده مغایرت‌های بانکی",
        ["reconciliation.import"]="ورود صورت‌حساب بانکی و گزارش درگاه",
        ["reconciliation.review"]="رسیدگی به مغایرت",
        ["reconciliation.approve"]="تأیید مستقل، بستن و بازگشایی مغایرت",
        ["reconciliation.export"]="خروجی گزارش مغایرت",
        ["refunds.read"]="مشاهده صف و جزئیات استرداد",
        ["refunds.review"]="ثبت، بررسی و توقف استرداد",
        ["refunds.approve"]="تأیید مستقل و رد استرداد",
        ["refunds.export"]="خروجی استرداد",
        ["payouts.read"]="مشاهده صف و جزئیات تسویه مالکان",
        ["payouts.review"]="کنترل اولیه، توقف و رد تسویه",
        ["payouts.approve"]="تأیید نهایی مستقل تسویه",
        ["payouts.export"]="خروجی تسویه مالکان",
        ["commissions.read"]="مشاهده قرارداد و گزارش کمیسیون",
        ["commissions.export"]="دریافت خروجی کمیسیون",
        ["commissions.manage"]="پیشنهاد نرخ کمیسیون",
        ["commissions.approve"]="تأیید یا رد مستقل نرخ کمیسیون",
        ["wallets.read"]="مشاهده کیف پول و گردش حساب",
        ["wallets.manage"]="ایجاد کیف و درخواست تغییر وضعیت",
        ["wallets.adjust"]="درخواست اصلاح مالی کیف پول",
        ["wallets.approve"]="بررسی و تأیید مستقل درخواست کیف پول",
        ["wallets.export"]="خروجی گردش کیف پول",
        ["payments.read"]="مشاهده پرداخت‌ها و تراکنش‌ها",
        ["payments.review"]="پیگیری مغایرت پرداخت",
        ["payments.export"]="دریافت خروجی مالی",
        ["audit.read"]="گزارش فعالیت مدیران",
        ["audit.export"]="دریافت خروجی گزارش مدیران",
        ["fraud.read"]="مشاهدهٔ هشدارها و شواهد تقلب",
        ["fraud.review"]="بررسی و تصمیم دربارهٔ پرونده و اعتراض",
        ["sessions.read"]="مشاهدهٔ نشست‌ها و دستگاه‌ها",
        ["sessions.manage"]="لغو نشست و خروج از دستگاه‌ها",
        ["roles.read"]="مشاهده نقش‌ها، اعضا و تاریخچه مجوزها",
        ["roles.manage"]="تغییر نقش‌ها و عضویت مدیران"
    };
    public static readonly Dictionary<string,string> Requires = new()
    {
        ["notifications.manage"]="notifications.read", ["notifications.send"]="notifications.read",
        ["ownership.inspect"]="verification.read", ["ownership.decide"]="ownership.inspect",
        ["verification.inspect"]="verification.read", ["verification.decide"]="verification.inspect",
        ["ai.manage"]="ai.read", ["ai.run"]="ai.read", ["ai.review"]="ai.read",
        ["backup.full"]="backup.read", ["backup.test"]="backup.read", ["backup.restore"]="backup.read",
        ["monitoring.manage"]="monitoring.read",
        ["integrations.test"]="integrations.read", ["integrations.manage"]="integrations.read",
        ["integrations.rotate"]="integrations.read",
        ["content.manage"]="content.read", ["content.publish"]="content.read",
        ["disputes.manage"]="disputes.read", ["disputes.finance"]="disputes.read",
        ["campaigns.manage"]="campaigns.read",
        ["reviews.manage"]="reviews.read",
        ["amenities.manage"]="amenities.read",
        ["locations.manage"]="locations.read",
        ["financialreports.export"]="financialreports.read",
        ["reconciliation.import"]="reconciliation.read", ["reconciliation.approve"]="reconciliation.read",
        ["reconciliation.review"]="reconciliation.read", ["reconciliation.export"]="reconciliation.read",
        ["refunds.review"]="refunds.read", ["refunds.approve"]="refunds.read", ["refunds.export"]="refunds.read",
        ["payouts.review"]="payouts.read", ["payouts.approve"]="payouts.read", ["payouts.export"]="payouts.read",
        ["commissions.export"]="commissions.read",
        ["commissions.manage"]="commissions.read", ["commissions.approve"]="commissions.read",
        ["wallets.manage"]="wallets.read", ["wallets.adjust"]="wallets.read",
        ["wallets.approve"]="wallets.read", ["wallets.export"]="wallets.read",
        ["payments.review"]="payments.read", ["payments.export"]="payments.read",
        ["audit.export"]="audit.read",
        ["fraud.review"]="fraud.read",
        ["sessions.manage"]="sessions.read", ["users.manage"]="users.read", ["admins.manage"]="users.read",
        ["hosts.manage"]="hosts.read", ["bookings.manage"]="bookings.read"
    };
    public static readonly RoleView[] Templates = [
        new("support","پشتیبانی",["tickets.reply","disputes.read"],[]),
        new("content","محتوا",["stays.review","locations.read","amenities.read","reviews.read","campaigns.read","content.read","content.manage"],[]),
        new("verification","احراز هویت",["hosts.read"],[]),
        new("finance","مالی",["bookings.read","payments.read","wallets.read","commissions.read","payouts.read","refunds.read","reconciliation.read","financialreports.read"],[]),
        new("security","امنیت",["roles.read","users.read","users.manage","hosts.read","hosts.manage"],[])
    ];
    public bool Root(string id) => Roots.Contains(id);
    public string[] Effective(string id, IEnumerable<string> grants)
    {
        var set = Root(id) ? Catalog.Keys.ToHashSet() :
            grants.Where(x => Catalog.ContainsKey(x) && x != "roles.manage").ToHashSet();
        if (!Hosts.Ids.Contains(id)) set.Remove("hosts.manage");
        if (!Accounts.Ids.Contains(id)) set.Remove("users.manage");
        if (!Accounts.AdminIds.Contains(id)) set.Remove("admins.manage");
        foreach (var (key, required) in Requires)
            if (!set.Contains(required)) set.Remove(key);
        return set.Order().ToArray();
    }
}

public record RoleView(string Id, string Name, string[] Permissions, string[] Members);
public record RoleState(int Revision, RoleView[] Roles, string[] Admins);
public record RoleCommand(int? Revision, string Operation, string? Id, string? Name, string[]? Permissions,
    string[]? Members, string Reason);
public interface IAdminRoleStore
{
    Task<RoleState> Snapshot(CancellationToken ct);
    Task<RoleChange[]> History(CancellationToken ct);
    Task<string[]> Grants(string id, CancellationToken ct);
    Task Save(RoleChange log, RoleView? before, RoleView? after, CancellationToken ct);
}
public sealed class AdminRolesHandler(IAdminRoleStore store, RolePolicy policy, TimeProvider time)
{
    static RequestError Denied() => new("اجازه مدیریت این نقش را ندارید",403);
    public async Task<object> Read(Actor actor, CancellationToken ct)
    {
        if (!actor.Can("roles.read")) throw Denied();
        var state = await store.Snapshot(ct);
        var admins = state.Admins.Where(policy.Admins.Contains).ToArray();
        var root = new RoleView("super-admin","مدیرکل",RolePolicy.Catalog.Keys.ToArray(),admins.Where(policy.Root).ToArray());
        var roles = state.Roles.Append(root).ToArray();
        return new {
            state.Revision, Roles=roles, Permissions=RolePolicy.Catalog, Requires=RolePolicy.Requires,
            CanManage=actor.Can("roles.manage"),
            Admins=admins.Select(id=>new { Id=id, Protected=policy.Root(id), Effective=policy.Effective(id,
                state.Roles.Where(r=>r.Members.Contains(id)).SelectMany(r=>r.Permissions)) }),
            History=await store.History(ct)
        };
    }

    public async Task Change(Actor actor, RoleCommand cmd, CancellationToken ct)
    {
        if (!actor.Can("roles.manage") || !policy.Root(actor.Id)) throw Denied();
        var reason = cmd.Reason?.Trim();
        if (reason is not {Length: >=5 and <=500} || cmd.Revision is null ||
            cmd.Operation is not ("create" or "edit" or "members" or "delete"))
            throw new RequestError("نوع تغییر و دلیل ۵ تا ۵۰۰ نویسه‌ای لازم است");
        var state = await store.Snapshot(ct);
        if (state.Revision != cmd.Revision) throw new RequestError("فهرست نقش‌ها تغییر کرده است. صفحه را تازه کنید.",409);
        bool create = cmd.Operation=="create";
        var before = state.Roles.SingleOrDefault(r=>r.Id==cmd.Id);
        if (create ? cmd.Id!=null : before==null) throw Denied();
        if (!create && cmd.Operation!="members" && !before!.Id.StartsWith("custom-")) throw Denied();
        var id = before?.Id ?? "custom-"+Guid.NewGuid().ToString("N");
        RoleView? after = null;
        if (cmd.Operation=="delete")
        {
            if (before!.Members.Length>0) throw new RequestError("ابتدا اعضای این نقش را حذف کنید",409);
        }
        else if (cmd.Operation=="members")
        {
            var members = cmd.Members;
            if (members==null || members.Distinct().Count()!=members.Length ||
                members.Any(u=>!state.Admins.Contains(u) || !policy.Admins.Contains(u) || policy.Root(u) || u==actor.Id))
                throw Denied();
            after=before! with {Members=members.Order().ToArray()};
        }
        else
        {
            var name=cmd.Name?.Trim();
            var keys=cmd.Permissions;
            if (name is not {Length: >=2 and <=100} || name.Any(char.IsControl) ||
                keys is not {Length: >0} || keys.Any(k=>k==null || !RolePolicy.Catalog.ContainsKey(k) || k=="roles.manage") ||
                keys.Distinct().Count()!=keys.Length || RolePolicy.Requires.Any(x=>keys.Contains(x.Key)&&!keys.Contains(x.Value)))
                throw new RequestError("نام یا مجوزهای نقش معتبر نیست");
            if (name is "مدیرکل" or "مسافر" or "مالک" or "مدیر" ||
                state.Roles.Any(r=>r.Id!=id && string.Equals(r.Name,name,StringComparison.OrdinalIgnoreCase)))
                throw new RequestError("نام نقش تکراری است",409);
            after=new(id,name,keys.Order().ToArray(),before?.Members??[]);
        }
        if (before!=null && after!=null && before.Name==after.Name && before.Members.ToHashSet().SetEquals(after.Members)
            && before.Permissions.ToHashSet().SetEquals(after.Permissions)) throw new RequestError("تغییری ثبت نشده است");
        var log = new RoleChange { Revision=checked(state.Revision+1), ActorId=actor.Id, Operation=cmd.Operation,
            RoleId=id, Name=after?.Name??before!.Name, Reason=reason, AtUtc=time.GetUtcNow().UtcDateTime,
            Changes=System.Text.Json.JsonSerializer.Serialize(new {before,after}) };
        await store.Save(log,before,after,ct);
    }
}
