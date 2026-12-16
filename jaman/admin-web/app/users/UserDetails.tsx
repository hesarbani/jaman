import {useBookingFilters,useStayFilters,ListSearch} from "../../../../Web/ListFilters";
import {matchesList} from "../../../../Shared/stays";
import { actions } from "../admin/activity/actions";
import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowUpLeft,
  CalendarDays,
  ChartColumn,
  ChevronLeft,
  Clock3,
  ContactRound,
  House,
  LifeBuoy,
  ShieldCheck,
  Wallet,
  UserRound,
  History,
} from "lucide-react";
import { Badge, Empty, PageList, type Props } from "../../../../Web/ui";
import { date, fa, money, roles, type Role, type Booking } from "../../../../Shared/stays";

type Details = {
  id: string;
  displayName: string;
  enabled: boolean;
  createdUtc: string;
  phone: string | null;
  email: string | null;
  roles: string[];
  permissions: string[];
  businessName: string | null;
  hostVerifiedUtc: string | null;
  verificationStatus: string | null;
  submittedUtc: string | null;
  reviewedUtc: string | null;
  documents: number;
  identityVerified: boolean;
  activeSessions: number;
  favorites: number;
  reviews: number;
  wallets: number;
  bankAccounts: string[];
  payments: number;
  settlements: number;
  activityCount: number;
  pageSize: number;
  activity: { action: string; resourceId: string; atUtc: string }[];
};
const verification: Record<string, string> = {
  pending: "در انتظار بررسی",
  approved: "تأیید شده",
  rejected: "رد شده",
};
const stamp = (utc: string | null) =>
  utc
    ? new Date(utc.endsWith("Z") ? utc : utc + "Z").toLocaleString("fa-IR", {
        timeZone: "Asia/Tehran",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "ثبت نشده";
const roleName = (role: string) => roles[role as Role] || role;
function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="person-facts">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v || "ثبت نشده"}</dd>
        </div>
      ))}
    </dl>
  );
}
function ReservationList({rows,data}:{rows:Booking[];data:Props["data"]}){
  const {items,bar,key}=useBookingFilters(data,rows);
  return (
    <>
      <h3><CalendarDays/> رزروها ({fa(items.length)})</h3>
      {bar}
      <PageList key={key}
        items={items.map((b) => (
          <a className="person-record" key={b.id} href={"/reservations/" + b.id}>
            <b>{b.title}</b>
            <span>
              {date(b.arrival)} تا {date(b.departure)}
            </span>
            <strong>{money(b.totalIrr)}</strong>
            <Badge status={b.status} />
            <ChevronLeft />
          </a>
        ))}
      />
    </>
  );
}
export default function UserDetails({
  id,
  data,
  read,
  controls,
}: { id: string; controls: ReactNode } & Pick<Props, "data" | "read">) {
  const [ticketQ,findTicket]=useState("");
  const properties=useStayFilters(data,data.stays.filter(s=>s.owner===id));
  const [user, set] = useState<Details>();
  const [error, warn] = useState("");
  const [attempt, retry] = useState(0);
  const query = new URLSearchParams(location.search);
  const activityQuery=new URLSearchParams({action:query.get("action")||"",resource:query.get("resource")||""}).toString();
  const page =
    query.get("section") === "history"
      ? Math.min(1000000, Math.max(1, Math.trunc(Number(query.get("page")) || 1)))
      : 1;
  useEffect(() => {
    let active = true;
    warn("");
    set(undefined);
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) {
      warn("شناسه کاربر معتبر نیست.");
      return;
    }
    read<Details>("admin/users/" + encodeURIComponent(id) + "?page=" + page+"&"+activityQuery)
      .then((value) => {
        if (active) set(value);
      })
      .catch((e) => {
        if (active) warn(e.message);
      });
    return () => {
      active = false;
    };
  }, [id, data, attempt, page,activityQuery]);
  if (error)
    return (
      <section className="panel row" role="alert">
        {error}
        <button onClick={() => retry(attempt + 1)}>
          <History />
          تلاش دوباره
        </button>
      </section>
    );
  if (!user)
    return (
      <p className="panel" role="status">
        در حال دریافت اطلاعات کاربر…
      </p>
    );
  const host = user.roles.includes("host");
  const guest = user.roles.includes("guest");
  const stays = data.stays.filter((s) => s.owner === id);
  const owned = new Set(stays.map((s) => s.id));
  const personal = data.bookings.filter((b) => b.guest === id);
  const hosted = data.bookings.filter((b) => owned.has(b.stayId));
  const tickets = data.tickets.filter((t) => t.sender === id);
  const can = (key: string) => data.me.permissions?.includes(key);
  const tabs = [
    ["overview", "نمای کلی"],
    ...(host || stays.length
      ? [
          ["properties", "اقامتگاه‌ها"],
          ["hosted", "رزروهای میزبانی"],
        ]
      : []),
    ...(guest || personal.length ? [["bookings", "سفرهای کاربر"]] : []),
    ["reports", "گزارش عملکرد"],
    ["support", "تیکت‌ها"],
    ["history", "تاریخچه فعالیت"],
  ].filter(([key]) => {
    if (key === "history" && user.roles.includes("admin")) return can("audit.read");
    if (key === "support") return can("tickets.reply");
    if (key === "properties") return can("stays.review");
    if (["hosted", "bookings", "reports"].includes(key))
      return can("bookings.read") && (!host || can("stays.review"));
    return true;
  });
  const section = tabs.find(([key]) => key === query.get("section"))?.[0] || "overview";
  function href(key: string, n = 1) {
    const params = new URLSearchParams(query);
    params.set("section", key);
    params.set("page", String(n));
    return "?" + params;
  }
  const stats = [
    [
      host ? "اقامتگاه‌ها" : "سفرهای کاربر",
      host ? stays.length : personal.length,
      host ? House : CalendarDays,
      host ? "properties" : "bookings",
    ],
    [
      host ? "رزروهای میزبانی" : "رزرو تأییدشده",
      host ? hosted.length : personal.filter((b) => b.status === "confirmed").length,
      ChartColumn,
      "reports",
    ],
    ["تیکت‌های باز", tickets.filter((t) => !t.reply).length, LifeBuoy, "support"],
    ["فعالیت‌های ثبت‌شده", user.activityCount, History, "history"],
  ] as const;
  const groups: [string, Booking[]][] = [];
  if (host || hosted.length) groups.push(["میزبانی", hosted]);
  if (guest || personal.length) groups.push(["سفرهای شخصی", personal]);
  return (
    <div className="person-details stack">
      <section className="panel person-heading">
        <div className="person-monogram" aria-hidden="true">
          {user.displayName
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((n) => n[0])
            .join(" ")}
        </div>
        <div>
          <h2>{user.displayName}</h2>
          <p>
            {user.roles.map(roleName).join("، ") || "بدون نقش"} · شناسه <bdi>{id}</bdi>
          </p>
        </div>
        {controls}
        <div className="person-since">
          <Clock3 />
          <div>
            تاریخ عضویت<b>{stamp(user.createdUtc)}</b>
          </div>
        </div>
      </section>
      <div className="person-stats">
        {stats
          .filter(([, , , key]) => tabs.some((t) => t[0] === key))
          .map(([label, count, Icon, key]) => (
            <a key={label} href={href(key)}>
              <Icon />
              <div>
                {label}
                <b>{fa(count)}</b>
              </div>
              <ArrowUpLeft />
            </a>
          ))}
      </div>
      <nav className="person-tabs" aria-label="بخش‌های پرونده کاربر">
        {tabs.map(([key, label]) => (
          <a key={key} href={href(key)} aria-current={section === key ? "page" : undefined}>
            {label}
          </a>
        ))}
      </nav>
      {section === "overview" && (
        <div className="person-grid">
          <section className="panel">
            <h3>
              <ContactRound />
              اطلاعات حساب
            </h3>
            <Facts
              rows={[
                ["نام نمایشی", user.displayName],
                ["شماره همراه", user.phone && <bdi dir="ltr">{user.phone}</bdi>],
                ["ایمیل", user.email && <bdi dir="ltr">{user.email}</bdi>],
                ["نقش‌ها", user.roles.map(roleName).join("، ") || "بدون نقش"],
                [
                  "مجوزها",
                  user.permissions
                    .map((p) => (p.endsWith(".workspace") ? "پنل " + roleName(p.split(".")[0]) : p))
                    .join("، ") || "مجوزها قابل مشاهده نیستند",
                ],
                ...(host ? [["نام کسب‌وکار", user.businessName] as [string, ReactNode]] : []),
              ]}
            />
          </section>
          <section className="panel">
            <h3>
              <ShieldCheck />
              امنیت و احراز هویت
            </h3>
            <Facts
              rows={[
                [
                  "درخواست احراز هویت",
                  user.verificationStatus ? verification[user.verificationStatus] : "درخواستی ثبت نشده",
                ],
                ["زمان درخواست", stamp(user.submittedUtc)],
                ["زمان بررسی", stamp(user.reviewedUtc)],
                ["مدارک آخرین درخواست", fa(user.documents)],
                ...(user.roles.includes("admin") && can("audit.read")
                  ? [
                      [
                        "گزارش مدیر",
                        <a href={"/admin/activity?actorId=" + encodeURIComponent(id)}>
                          همه فعالیت‌ها <ArrowUpLeft />
                        </a>,
                      ] as [string, ReactNode],
                    ]
                  : []),
                ...(can("fraud.read") && (host || guest)
                  ? [
                      [
                        "بررسی تقلب",
                        <a href={"/admin/fraud?userId=" + encodeURIComponent(id)}>
                          پرونده‌های این حساب <ArrowUpLeft />
                        </a>,
                      ] as [string, ReactNode],
                    ]
                  : []),
                ["تأیید هویت ورود", user.identityVerified ? "تأیید شده" : "ثبت نشده"],
                [
                  "نشست‌های فعال ثبت‌شده",
                  can("sessions.read") ? (
                    <a href={"/admin/security?userId=" + encodeURIComponent(id)}>
                      {fa(user.activeSessions)} · مدیریت نشست‌ها <ArrowUpLeft />
                    </a>
                  ) : (
                    fa(user.activeSessions)
                  ),
                ],
                ...(host ? [["تأیید مالک", stamp(user.hostVerifiedUtc)] as [string, ReactNode]] : []),
              ]}
            />
          </section>
          <section className="panel">
            <h3>
              <Wallet />
              اطلاعات مالی
            </h3>
            <Facts
              rows={[
                [
                  "کیف پول‌ها",
                  can("wallets.read") ? (
                    <a href={"/finance/wallets?userId=" + encodeURIComponent(id)}>
                      {fa(user.wallets)} کیف پول <ArrowUpLeft />
                    </a>
                  ) : (
                    "دسترسی محدود"
                  ),
                ],
                [
                  "سوابق پرداخت",
                  can("payments.read") ? (
                    <a href={"/finance?guest=" + encodeURIComponent(id)}>
                      {fa(user.payments)} پرداخت <ArrowUpLeft />
                    </a>
                  ) : (
                    "دسترسی محدود"
                  ),
                ],
                [
                  "درخواست‌های تسویه",
                  can("payouts.read") ? (
                    <a href={"/admin/finance/payouts?hostId=" + encodeURIComponent(id)}>
                      {fa(user.settlements)} درخواست <ArrowUpLeft />
                    </a>
                  ) : (
                    "دسترسی محدود"
                  ),
                ],
                [
                  "حساب بانکی",
                  user.bankAccounts.length ? <bdi dir="ltr">{user.bankAccounts.join(" · ")}</bdi> : null,
                ],
              ]}
            />
          </section>
          <section className="panel">
            <h3>
              <UserRound />
              تعامل با جامان
            </h3>
            <Facts
              rows={[
                ["علاقه‌مندی‌ها", fa(user.favorites)],
                ["نظرهای ثبت‌شده", fa(user.reviews)],
                ["تیکت‌ها", fa(tickets.length)],
                [
                  "آخرین فعالیت ثبت‌شده",
                  user.roles.includes("admin") && !can("audit.read")
                    ? "دسترسی محدود"
                    : stamp(user.activity[0]?.atUtc ?? null),
                ],
              ]}
            />
          </section>
        </div>
      )}
      {section === "properties" && (
        <section className="panel">
          <h3>
            <House />
            اقامتگاه‌های مالک
          </h3>
          {properties.bar}
          <PageList key={properties.key}
            items={properties.items.map((s) => (
              <a key={s.id} className="person-record" href={"/properties/" + s.id + "/review"}>
                <b>{s.title}</b>
                <span>{s.city}</span>
                <span>{fa(s.capacity)} نفر</span>
                <Badge status={s.status} />
                <ChevronLeft />
              </a>
            ))}
          />
        </section>
      )}
      {(section === "bookings" || section === "hosted") && (
        <section className="panel">
          <ReservationList key={section} data={data} rows={section === "bookings" ? personal : hosted} />
        </section>
      )}
      {section === "reports" && (
        <div className="person-grid">
          {groups.map(([label, rows]) => (
            <section className="panel" key={label}>
              <h3>
                <ChartColumn />
                {label}
              </h3>
              <Facts
                rows={[
                  ["کل رزروها", fa(rows.length)],
                  ["در انتظار", fa(rows.filter((b) => b.status === "requested").length)],
                  ["تأییدشده", fa(rows.filter((b) => b.status === "confirmed").length)],
                  ["لغوشده", fa(rows.filter((b) => b.status === "cancelled").length)],
                  [
                    "ارزش رزروهای تأییدشده",
                    money(rows.filter((b) => b.status === "confirmed").reduce((n, b) => n + b.totalIrr, 0)),
                  ],
                ]}
              />
              <small>ارزش رزروها به معنی پرداخت یا تسویه نیست.</small>
            </section>
          ))}
          <section className="panel">
            <h3>
              <LifeBuoy />
              گزارش پشتیبانی
            </h3>
            <Facts
              rows={[
                ["کل تیکت‌ها", fa(tickets.length)],
                ["پاسخ داده شده", fa(tickets.filter((t) => t.reply).length)],
                ["بدون پاسخ", fa(tickets.filter((t) => !t.reply).length)],
              ]}
            />
          </section>
        </div>
      )}
      {section === "support" && (
        <section className="panel">
          <h3>
            <LifeBuoy />
            تیکت‌های کاربر
          </h3>
          <ListSearch value={ticketQ} onChange={findTicket} label="جست‌وجوی موضوع، متن، پاسخ یا کد تیکت"/>
          <PageList key={ticketQ}
            items={tickets.filter(t=>matchesList(ticketQ,t.id,t.subject,t.message,t.reply)).map((t) => (
              <details key={t.id} className="user-ticket">
                <summary>
                  تیکت <bdi>{t.id.slice(0, 8)}</bdi> · {t.reply ? "پاسخ داده شده" : "بدون پاسخ"}
                </summary>
                <p>{t.message}</p><a href={"/admin/support/"+t.id}>مشاهده جزئیات تیکت</a>
                {t.reply && (
                  <p>
                    <b>پاسخ پشتیبانی</b> {t.reply}
                  </p>
                )}
              </details>
            ))}
          />
        </section>
      )}
      {section === "history" && (
        <section className="panel">
          <h3>
            <History />
            تاریخچه فعالیت
          </h3>
          <form className="lf" onSubmit={e=>{
            e.preventDefault();
            const p=new URLSearchParams(href("history"));
            new FormData(e.currentTarget).forEach((value,k)=>{if(String(value).trim())p.set(k,String(value).trim());else p.delete(k)});
            location.assign("?"+p);
          }}>
            <div className="lf-fields">
              <label>نوع فعالیت<select name="action" defaultValue={query.get("action")||""}><option value="">همه فعالیت‌ها</option>{Object.entries(actions).sort((a,b)=>a[1].localeCompare(b[1],"fa")).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
              <label>شناسه مورد<input name="resource" type="search" defaultValue={query.get("resource")||""} maxLength={100}/></label>
              <button type="submit" className="primary">اعمال فیلتر</button>
              <a href="?section=history">پاک کردن فیلترها</a>
            </div>
          </form>
          {user.activity.length ? (
            user.activity.map((a) => {
              const booking = data.bookings.find((b) => b.id === a.resourceId);
              const stay = data.stays.find((s) => s.id === a.resourceId);
              const target = booking
                ? "/reservations/" + booking.id
                : stay
                  ? "/properties/" + stay.id + "/review"
                  : null;
              return (
                <div className="person-record" key={a.action + a.resourceId + a.atUtc}>
                  <b>{actions[a.action] || a.action}</b>
                  {target ? (
                    <a href={target}>
                      {booking?.title || stay?.title} <ArrowUpLeft />
                    </a>
                  ) : (
                    <bdi>{a.resourceId.slice(0, 8)}</bdi>
                  )}
                  <time>{stamp(a.atUtc)}</time>
                </div>
              );
            })
          ) : (
            <Empty />
          )}
          {(user.activityCount > user.pageSize || page > 1) && (
            <div className="row">
              {page > 1 && <a href={href("history", page - 1)}>قبلی</a>}
              <span>صفحه {fa(page)}</span>
              {page * user.pageSize < user.activityCount && <a href={href("history", page + 1)}>بعدی</a>}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
