"use client";
import {MenuButton,PanelNavigation,type MenuLink,type MenuItem} from "../../../Web/SectionMenu";
import {matchesList} from "../../../Shared/stays";
import {useStayFilters} from "../../../Web/ListFilters";
import {RulesPreview} from "../../../Web/HouseRules";
import {Gallery} from "../../../Web/ListingGallery";
import { Amenities } from "../../../Web/Amenities";
import RolesPanel from "./admin/roles/RolesPanel";
import CommissionPanel from "./finance/commissions/CommissionPanel";
import PayoutPanel from "./admin/finance/payouts/PayoutPanel";
import RefundPanel from "./admin/finance/refunds/RefundPanel";
import BankPanel from "./admin/finance/reconciliation/BankPanel";
import VerificationQueue from "./admin/verification/VerificationQueue";
import AiPanel from "./admin/ai/AiPanel";
import BackupPanel from "./admin/backup/BackupPanel";
import MonitoringPanel from "./admin/monitoring/MonitoringPanel";
import {Activity,DatabaseBackup,BrainCircuit,ContactRound} from "lucide-react";
import SmsPanel from "./admin/integrations/SmsPanel";
import IntegrationsPanel from "./admin/integrations/IntegrationsPanel";
import {Cable} from "lucide-react";
import BroadcastPanel from "./admin/notifications/BroadcastPanel";
import {Megaphone} from "lucide-react";
import BlogPanel from "./admin/blog/BlogPanel";
import ContentPanel from "./admin/content/ContentPanel";
import {PanelsTopLeft} from "lucide-react";
import DisputePanel from "../../../Web/DisputePanel";
import CampaignPanel from "../../../Web/CampaignPanel";
import ReviewPanel from "../../../Web/ReviewPanel";
import AmenityPanel from "./admin/amenities/AmenityPanel";
import LocationsPanel from "./admin/locations/LocationsPanel";
import {
  Gavel,
  TicketPercent,
  MessageSquareText,
  ListChecks,
  MapPinned,
  FileSpreadsheet,
  Scale,
  Undo2,
  Landmark,
  Percent,
} from "lucide-react";
import WalletPanel from "./finance/wallets/WalletPanel";
import { WalletCards } from "lucide-react";
import FinancePanel from "./finance/FinancePanel";
import ActivityPanel from "./admin/activity/ActivityPanel";
import FraudPanel from "./admin/fraud/FraudPanel";
import { ShieldAlert, ScrollText } from "lucide-react";
import SecurityPanel from "./admin/security/SecurityPanel";
import { MonitorSmartphone, ShieldCheck } from "lucide-react";
import Hosts from "./admin/hosts/Hosts";
import { Eye, UserRoundCog } from "lucide-react";
import { useAccounts } from "./users/AccountControls";
import UserDetails from "./users/UserDetails";
import "./users/users.css";
import { useState, type ComponentType } from "react";
import {
  Session,
  icons,
  Photo,
  Charts,
  Modal,
  Badge,
  Empty,
  PageList,
  SearchBox,
  Reservations,
  Support,
  type Props,
} from "../../../Web/ui";
import { fa, roles, money, shift, type Stay } from "../../../Shared/stays";

const nav = [
  "داشبورد",
  "کاربران",
  "اقامتگاه‌ها",
  "رزروها",
  "پرداخت‌ها و تراکنش‌ها",
  "گزارش‌ها و تحلیل",
  "مدیریت محتوا",
  "تیکت‌های پشتیبانی",
  "تنظیمات سامانه",
  "مدیریت مدیران",
  "مالکان",
  "نقش‌ها و مجوزها",
  "نشست‌ها و دستگاه‌ها",
  "تشخیص و بررسی تقلب",
  "گزارش فعالیت مدیران",
  "مدیریت کیف پول",
  "تعیین کمیسیون جامان",
  "تأیید تسویه مالکان",
  "مدیریت استرداد وجه",
  "مغایرت‌گیری بانکی",
  "گزارش مالی و اکسل",
  "استان‌ها، شهرها و مناطق",
  "امکانات اقامتگاه",
  "نظرات و امتیازات",
  "کمپین‌ها و تخفیف‌ها",
  "اختلاف مالک و مسافر",
  "بنرها و محتوای سایت",
  "ارسال اعلان گروهی",
  "سرویس‌های خارجی",
  "مانیتورینگ سیستم",
  "پشتیبان‌گیری و بازیابی",
  "قابلیت‌های هوش مصنوعی",
  "احراز هویت کاربران",
  "وبلاگ",
  "برگه‌های سایت",
];
const glyph = [
  icons.House,
  icons.User,
  icons.House,
  icons.CalendarDays,
  icons.CreditCard,
  icons.ChartColumn,
  icons.List,
  icons.MessageSquare,
  icons.Settings,
  icons.User,
  UserRoundCog,
  ShieldCheck,
  MonitorSmartphone,
  ShieldAlert,
  ScrollText,
  WalletCards,
  Percent,
  Landmark,
  Undo2,
  Scale,
  FileSpreadsheet,
  MapPinned,
  ListChecks,
  MessageSquareText,
  TicketPercent,
  Gavel,
  PanelsTopLeft,
  Megaphone,
  Cable,
  Activity,
  DatabaseBackup,
  BrainCircuit,
  ContactRound,
  ScrollText,
  PanelsTopLeft,
];
const paths = [
  "/",
  "/users",
  "/properties",
  "/reservations",
  "/finance",
  "/reports",
  "/content",
  "/support",
  "/settings",
  "/roles",
  "/admin/hosts",
  "/admin/roles",
  "/admin/security",
  "/admin/fraud",
  "/admin/activity",
  "/finance/wallets",
  "/finance/commissions",
  "/admin/finance/payouts",
  "/admin/finance/refunds",
  "/admin/finance/reconciliation",
  "/admin/finance/reports",
  "/admin/locations",
  "/admin/amenities",
  "/admin/reviews",
  "/admin/campaigns",
  "/admin/disputes",
  "/admin/content",
  "/admin/notifications",
  "/admin/integrations",
  "/admin/monitoring",
  "/admin/backup",
  "/admin/ai",
  "/admin/verification",
  "/admin/blog",
  "/admin/pages",
] as const;
function Admin({ data, read, run, logout, demo, refresh, section, params, step, reportPanel: ReportPanel }: Props & Route) {
  const tab = paths.indexOf(section);
  const query = new URLSearchParams(location.search);
  const [days, period] = useState(30),
    [q, search] = useState(query.get("q") || ""),
    [status, filter] = useState(query.get("status") || "");
  const stay = data.stays.find((s) => s.id === params.stayId);
  const reviewed = tab === 2 && !stay ? data.stays.find(s => s.id === query.get("reviewed")) : undefined;
  const [reason, why] = useState(""),
    [menuOpen, toggle] = useState(false);
  const { stays, people, tickets, bookings } = data;
  const profileLink = (id: string) =>
    "/users/" +
    encodeURIComponent(id) +
    "?" +
    new URLSearchParams({ q, status, from: tab === 9 ? "roles" : "users" });
  const hosts = people.filter((p) => p.role === "host"),
    guests = people.filter((p) => p.role === "guest");
  const pending = stays.filter((p) => p.status === "pending"),
    open = tickets.filter((t) => t.state === 'open' || t.state === 'active');
  const since = shift(data.today, 1 - days);
  const recent = bookings.filter((b) => b.createdUtc.slice(0, 10) >= since);
  const total = recent.filter((b) => b.status === "confirmed").reduce((n, b) => n + b.totalIrr, 0);
  const stats = [
    ["کاربران", guests.length, "نفر", icons.Users, 1, "guest"],
    ["مالکان", hosts.length, "نفر", UserRoundCog, 10, ""],
    ["اقامتگاه‌ها", stays.length, "مورد", icons.House, 2, ""],
    ["رزروها", recent.length, "رزرو", icons.CalendarDays, 3, ""],
    ["درخواست تأیید", pending.length, "اقامتگاه", icons.CircleCheck, 2, "pending"],
    ["تیکت‌های باز", open.length, "مورد", icons.MessageSquare, 7, ""],
    [
      "رد شده",
      stays.filter((s) => s.status === "rejected").length,
      "اقامتگاه",
      icons.TriangleAlert,
      2,
      "rejected",
    ],
  ] as const;

  function go(i: number, status = "", q = "", unit = "") {
    const query = new URLSearchParams();
    if (status) query.set("status", status);
    if (q) query.set("q", q);
    if (unit) query.set("unit", unit);
    location.assign(paths[i] + (query.size ? "?" + query : ""));
  }
  const can = (key: string) => !!data.me.permissions?.includes(key);
  const gates = [
    "",
    "users.read",
    "stays.review",
    "bookings.read",
    "payments.read",
    "bookings.read",
    "stays.review",
    "tickets.reply",
    "",
    "users.read",
    "hosts.read",
    "roles.read",
    "sessions.read",
    "fraud.read",
    "audit.read",
    "wallets.read",
    "commissions.read",
    "payouts.read",
    "refunds.read",
    "reconciliation.read",
    "financialreports.read",
    "locations.read",
    "amenities.read",
    "reviews.read",
    "campaigns.read",
    "disputes.read",
    "content.read",
    "notifications.read",
    "integrations.read",
    "monitoring.read",
    "backup.read",
    "ai.read",
    "verification.read",
    "content.read",
    "content.read",
  ];
  const allowed = (i: number) => !gates[i] || can(gates[i]);
  const listings=useStayFilters(data,stays,{value:status,change:filter},query.get("q")||"");
  const accounts = useAccounts(
    { data, read, run },
    can("users.read") && (tab === 1 || tab === 9 || !!params.userId),
  );
  if (!allowed(tab))
    return (
      <div className="workspace panel" role="alert">
        اجازهٔ مشاهدهٔ این بخش را ندارید. <a href="/">بازگشت به داشبورد</a>
      </div>
    );
  if (params.stayId && !stay)
    return (
      <p role="alert">
        اقامتگاه پیدا نشد. <a href="/properties">اقامتگاه‌ها</a>
      </p>
    );
  function show(s: Stay) {
    location.assign("/properties/" + s.id + "/review");
  }
  async function review(status: string) {
    if (stay && (await run("stays/" + stay.id + "/review", { status, reason, version: stay.version })))
      location.replace("/properties?reviewed=" + encodeURIComponent(stay.id));
  }


  const directory = people.filter((p) =>
    matchesList(q,p.name,p.id)&&(tab === 9 ? p.role === "admin" : p.role !== "admin" && (!status || status === p.role)),
  );
  const counters =
    tab === 2
      ? ([
          ["همه اقامتگاه‌ها", "", stays.length],
          ["فعال", "published", stays.filter((s) => s.status === "published").length],
          ["در انتظار بررسی", "pending", pending.length],
          ["رد شده", "rejected", stays.filter((s) => s.status === "rejected").length],
        ] as const)
      : tab === 3
        ? ([
            ["کل رزروها", "", bookings.length],
            ["تأیید شده", "confirmed", bookings.filter((b) => b.status === "confirmed").length],
            ["در انتظار", "requested", bookings.filter((b) => b.status === "requested").length],
            ["لغو شده", "cancelled", bookings.filter((b) => b.status === "cancelled").length],
          ] as const)
        : [];
  const finance = (
    <article className="panel stack">
      <h3>
        <icons.Layers />
        ارزش رزروها
      </h3>
      <div className="sum">
        ارزش رزروهای تأییدشده<strong>{money(total)}</strong>
      </div>
      <div className="row">
        در انتظار تأیید
        <b>{money(recent.filter((b) => b.status === "requested").reduce((n, b) => n + b.totalIrr, 0))}</b>
      </div>
      <small>مبالغ رزرو دریافتی قطعی نیستند.</small>
      {allowed(4) && <a href="/finance">مشاهدهٔ پرداخت‌ها و تراکنش‌ها</a>}
    </article>
  );
  const ownership = query.get("type")==="ownership";
  const entry=(i:number):MenuLink=>({
    href:paths[i],label:nav[i],icon:glyph[i],
    current:tab===i && !(i===33&&["categories","seo"].includes(params.view)) && !(i===32&&ownership)
  });
  const links=(...ids:number[])=>ids.filter(allowed).map(entry);
  const items:MenuItem[]=[
    entry(0),
    {label:"کاربران و امنیت",icon:icons.Users,links:[...links(1,10,32,9,11,12,13,14)]},
    {label:"اقامتگاه و رزرو",icon:icons.House,links:[
      ...links(2,3,21,22),
      ...(allowed(32)&&can("ownership.read")?[{label:"مدارک مالکیت",icon:ContactRound,href:"/admin/verification?type=ownership",current:tab===32&&ownership}]:[])
    ]},
    {label:"مدیریت مالی",icon:WalletCards,links:links(4,15,16,17,18,19,20)},
    {label:"محتوا و وبلاگ",icon:PanelsTopLeft,links:[
      ...links(6,33),
      ...(allowed(33)?[{label:"دسته‌های وبلاگ",icon:icons.Layers,href:"/admin/blog/categories",current:tab===33&&params.view==="categories"}]:[]),
      ...links(34,26),
      ...(allowed(33)?[{label:"ابزارهای سئو",icon:icons.Search,href:"/admin/blog/seo",current:tab===33&&params.view==="seo"}]:[])
    ]},
    {label:"بازاریابی و ارتباطات",icon:Megaphone,links:links(24,27,23)},
    {label:"پشتیبانی و اختلافات",icon:icons.MessageSquare,links:links(7,25)},
    {label:"گزارش‌ها و سامانه",icon:icons.Settings,links:links(5,28,29,30,31,8)}
  ];
  return (
    <main className="shell admin">
      <PanelNavigation items={items} title="پنل مدیریت" open={menuOpen} close={()=>toggle(false)}
        brand={<div className="brand">
          <icons.Mountain />
          <div><b>پنل مدیریت</b><small>سامانه اقامتگاه‌های گردشگری</small></div>
        </div>}/>
      <section className="work">
        <header className="bar">
          <MenuButton open={menuOpen} show={()=>toggle(true)}/>
          <button title="تازه‌سازی" onClick={params.userId ? () => location.reload() : refresh}>
            <icons.RefreshCw />
            {process.env.NODE_ENV === "development" && demo ? "نسخه آزمایشی" : ""}
          </button>
          <div className="row">
            <button aria-label="اعلان‌ها" onClick={() => location.assign("/notifications")}>
              <icons.Bell />
              {fa(data.unreadNotifications??0)}
            </button>
            <button onClick={() => go(8)}>
              <div>
                {data.me.name}
                <small>{can("roles.manage") ? "مدیرکل" : "مدیر"}</small>
              </div>
              <i className="avatar" />
            </button>
          </div>
        </header>
        <div className="workspace stack">
          {tab !== 4 && tab !== 7 &&
            tab !== 15 &&
            tab !== 16 &&
            tab !== 17 &&
            tab !== 18 &&
            tab !== 19 &&
            tab !== 20 &&
            tab !== 21 &&
            tab !== 22 &&
            tab !== 23 &&
            tab !== 24 && tab !== 25 && tab !== 26 && tab !== 27 && tab !== 28 && tab !== 29 && tab !== 30 && tab !== 31 && tab !== 32 && tab !== 33 && tab !== 34 && (
              <div className="row">
                <h1>
                  {params.userId
                    ? "جزئیات کاربر"
                    : tab
                      ? tab === 14
                        ? nav[tab]
                        : ("مدیریت " + nav[tab]).replace("مدیریت مدیریت", "مدیریت")
                      : "داشبورد مدیر"}
                </h1>
                {params.userId ? (
                  <a
                    className="back-users"
                    href={
                      query.get("from") === "hosts"
                        ? "/admin/hosts"
                        : query.get("from") === "roles"
                          ? "/roles"
                          : "/users?" + new URLSearchParams({ q, status })
                    }
                  >
                    بازگشت به فهرست <icons.ChevronLeft />
                  </a>
                ) : [0, 5].includes(tab) ? (
                  <label className="period">
                    <icons.CalendarDays />
                    <select value={days} onChange={(e) => period(+e.target.value)}>
                      {[7, 30, 90].map((n) => (
                        <option key={n} value={n}>
                          {fa(n)} روز اخیر
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  tab !== 8 &&
                  tab !== 10 &&
                  tab !== 11 &&
                  tab !== 12 &&
                  tab !== 14 &&
                  ![2,3,6,7,8,13].includes(tab) && <SearchBox value={q} change={search} />
                )}
              </div>
            )}
          {(tab===33||tab===34)&&<BlogPanel data={data} read={read} kind={tab===33?"post":"page"} view={params.view}/>}
          {tab === 32 && <VerificationQueue data={data} read={read}/>}
          {tab === 31 && <AiPanel data={data} read={read}/>}
          {tab === 30 && <BackupPanel data={data} read={read}/>}
          {tab === 29 && <MonitoringPanel data={data} read={read} run={run}/>}
          {tab === 28 && (params.view==="sms" ? <SmsPanel data={data} read={read} demo={demo}/> : <><a className="back-users" href="/admin/integrations/sms">مدیریت پیامک کاوه‌نگار و الگوها</a><IntegrationsPanel data={data} read={read} run={run} details={params.view==="details"}/></>)}
          {tab === 27 && <BroadcastPanel data={data} read={read} run={run} details={params.view==="details"}/>}
          {tab === 26 && <ContentPanel data={data} read={read} run={run} details={params.view==="details"}/>}
          {tab === 25 && <DisputePanel data={data} read={read} run={run} details={params.view==="details"}/>}
          {tab === 24 && (
            <CampaignPanel data={data} read={read} run={run} details={params.view === "details"} />
          )}
          {tab === 23 && (
            <ReviewPanel data={data} read={read} run={run} details={params.view === "details"} />
          )}
          {tab === 22 && (
            <AmenityPanel
              data={data}
              read={read}
              run={run}
              demo={demo}
              details={params.view === "details"}
            />
          )}
          {tab === 21 && (
            <LocationsPanel
              data={data}
              read={read}
              run={run}
              demo={demo}
              details={params.view === "details"}
            />
          )}
          {tab === 20 && ReportPanel && (
            <ReportPanel data={data} read={read} run={run} demo={demo} view={params.view || "overview"} />
          )}
          {tab === 19 && (
            <BankPanel data={data} read={read} run={run} demo={demo} view={params.view || "list"} />
          )}
          {tab === 18 && (
            <RefundPanel
              data={data}
              read={read}
              run={run}
              demo={demo}
              details={params.view === "details"}
            />
          )}
          {tab === 17 && (
            <PayoutPanel
              data={data}
              read={read}
              run={run}
              demo={demo}
              details={params.view === "details"}
            />
          )}
          {tab === 16 && (
            <CommissionPanel data={data} read={read} run={run} demo={demo} view={params.view || "rules"} />
          )}
          {tab === 15 && (
            <WalletPanel data={data} read={read} run={run} demo={demo} view={params.view || "wallets"} />
          )}
          {tab === 14 && <ActivityPanel data={data} read={read} run={run} />}
          {tab === 13 && <FraudPanel data={data} read={read} run={run} />}
          {tab === 12 && <SecurityPanel data={data} read={read} run={run} logout={logout} />}
          {tab === 11 && <RolesPanel data={data} read={read} run={run} />}
          {tab === 9 && can("roles.read") && (
            <a href="/admin/roles" className="back-users">
              <ShieldCheck />
              نقش‌ها و مجوزها
            </a>
          )}
          {tab === 10 && can("verification.read") && <a className="back-users" href="/admin/verification"><ContactRound/>بررسی مدارک مسافران و مالکان</a>}
          {tab === 10 && <Hosts data={data} read={read} run={run} />}
          {reviewed && (
            <div className="panel row" role="status">
              <strong>وضعیت فعلی «{reviewed.title}»</strong>
              <Badge status={reviewed.status} />
              <a className="link" href="/properties">بستن پیام</a>
            </div>
          )}
          {counters.length > 0 && (
            <div className="stats counters">
              {counters.map(([label, code, n], i) => {
                const Icon = [icons.Layers, icons.CircleCheck, icons.CalendarDays, icons.TriangleAlert][i];
                return (
                  <button aria-pressed={status === code} key={label} onClick={() => filter(code)}>
                    <Icon />
                    {label}
                    <strong>{fa(n)}</strong>
                  </button>
                );
              })}
            </div>
          )}
          {tab === 0 && (
            <div className="stats">
              {!allowed(11) && !stats.some((s) => allowed(s[4])) && (
                <p className="panel">برای این حساب هنوز دسترسی عملیاتی تعریف نشده است.</p>
              )}
              {stats
                .filter((s) => allowed(s[4]))
                .map(([l, n, u, I, t, s]) => (
                  <button key={l} onClick={() => go(t, s)}>
                    <I />
                    {l}
                    <strong>{fa(n)}</strong>
                    <span>{u}</span>
                  </button>
                ))}
            </div>
          )}
          {allowed(5) && (tab === 0 || tab === 5) && <Charts days={days} data={data} />}
          {tab === 0 && (
            <div className="lower">
              {allowed(3) && finance}
              {allowed(2) && (
                <article className="panel">
                  <div className="row">
                    <h3>
                      <icons.House />
                      درخواست‌های تأیید اقامتگاه
                    </h3>
                    <button className="link" onClick={() => go(2, "pending")}>
                      مشاهده همه
                    </button>
                  </div>
                  {pending.slice(0, 3).map((s) => (
                    <button key={s.id} className="line" onClick={() => show(s)}>
                      <Gallery stay={s} read={read}/>
                      <b>
                        {s.title}
                        <small>{s.city}</small>
                      </b>
                      <Badge status="pending" />
                    </button>
                  ))}
                  {!pending.length && <Empty />}
                </article>
              )}
              {allowed(7) && (
                <article className="panel">
                  <div className="row">
                    <h3>
                      <icons.MessageSquare />
                      تازه‌ترین تیکت‌های پشتیبانی
                    </h3>
                    <button className="link" onClick={() => go(7)}>
                      مشاهده همه
                    </button>
                  </div>
                  {tickets.slice(0, 3).map((t) => (
                    <button className="line" key={t.id} onClick={() => location.assign("/admin/support/"+t.id)}>
                      <b>
                        {t.message}
                        <small>{people.find((p) => p.id === t.sender)?.name}</small>
                      </b>
                      <Badge status={t.state==="closed"?"مختومه":t.state==="waiting"?"پاسخ داده شده":t.state==="active"?"در حال رسیدگی":"جدید"} />
                    </button>
                  ))}
                  {!tickets.length && <Empty />}
                </article>
              )}
            </div>
          )}
          {accounts.panel}
          {params.userId && (
            <UserDetails
              controls={accounts.controls(params.userId)}
              id={params.userId}
              data={data}
              read={read}
            />
          )}
          {!params.userId && (tab === 1 || tab === 9) && (
            <section className="panel">
              {tab === 1 && (
                <div className="tabs">
                  {["", "guest", "host"].map((k, i) => (
                    <button key={k} className={status === k ? "primary" : ""} onClick={() => filter(k)}>
                      {["همه کاربران", "مسافران", "مالکان"][i]}
                    </button>
                  ))}
                </div>
              )}
              {accounts.filters(directory)}
              <PageList key={JSON.stringify([q,status,directory.filter(p=>accounts.match(p.id)).map(p=>p.id)])}
                items={directory
                  .filter((p) => accounts.match(p.id))
                  .map((p) => (
                    <div className="line person-row" key={p.id}>
                      <a href={profileLink(p.id)}>
                        <i>{p.name.trim()[0]}</i>
                        <div>
                          <b>{p.name}</b>
                          <small dir="ltr">{p.id}</small>
                        </div>
                      </a>
                      <span>{roles[p.role]}</span>
                      {p.role === "admin" && allowed(11) && (
                        <a href={"/admin/roles?manager=" + encodeURIComponent(p.id)}>
                          <ShieldCheck />
                          دسترسی‌ها
                        </a>
                      )}
                      {p.role === "host" && allowed(2) ? (
                        <button
                          className="link"
                          onClick={() => {
                            go(2, "", p.name);
                          }}
                        >
                          {fa(stays.filter((s) => s.owner === p.id).length)} اقامتگاه
                        </button>
                      ) : p.role === "guest" && allowed(3) ? (
                        <button
                          className="link"
                          onClick={() => {
                            go(3, "", p.name);
                          }}
                        >
                          {fa(bookings.filter((b) => b.guest === p.id).length)} رزرو
                        </button>
                      ) : null}
                      {p.role === "admin" && can("audit.read") && (
                        <a
                          className="view-user"
                          href={"/admin/activity?actorId=" + encodeURIComponent(p.id)}
                        >
                          <ScrollText />
                          فعالیت
                        </a>
                      )}
                      {accounts.controls(p.id)}
                      <a className="view-user" aria-label={"جزئیات " + p.name} href={profileLink(p.id)}>
                        <Eye />
                        جزئیات
                      </a>
                    </div>
                  ))}
              />
            </section>
          )}
          {tab === 6 && can("ai.read") && <a className="back-users" href="/admin/ai"><BrainCircuit/>مدیریت قابلیت‌های هوش مصنوعی</a>}
          {tab === 6 && can("backup.read") && <a className="back-users" href="/admin/backup"><DatabaseBackup/>پشتیبان‌گیری و بازیابی</a>}
          {tab === 6 && can("monitoring.read") && <a className="back-users" href="/admin/monitoring"><Activity/>مانیتورینگ سیستم</a>}
          {tab === 6 && can("integrations.read") && <a className="back-users" href="/admin/integrations"><Cable/>مدیریت سرویس‌های خارجی</a>}
          {tab === 6 && can("notifications.read") && <a className="back-users" href="/admin/notifications"><Megaphone/>ارسال اعلان گروهی</a>}
          {tab===6&&can("content.read")&&<div className="row"><a href="/admin/blog">نوشته‌های وبلاگ</a><a href="/admin/blog/categories">دسته‌بندی‌ها</a><a href="/admin/pages">برگه‌های سایت</a><a href="/admin/blog/seo">ابزارهای سئو</a></div>}
          {tab === 6 && can("content.read") && <a className="back-users" href="/admin/content"><PanelsTopLeft/>بنرها و محتوای سایت</a>}
          {tab === 6 && can("disputes.read") && <a className="back-users" href="/admin/disputes"><Gavel/>رسیدگی به اختلاف مالک و مسافر</a>}
          {tab === 6 && can("campaigns.read") && (
            <a className="back-users" href="/admin/campaigns">
              <TicketPercent />
              کمپین‌ها و کدهای تخفیف
            </a>
          )}
          {tab === 6 && can("reviews.read") && (
            <a className="back-users" href="/admin/reviews">
              <MessageSquareText />
              نظرات و امتیازات
            </a>
          )}
          {tab === 6 && can("amenities.read") && (
            <a className="back-users" href="/admin/amenities">
              <ListChecks />
              امکانات اقامتگاه
            </a>
          )}
          {tab === 6 && can("locations.read") && (
            <a className="back-users" href="/admin/locations">
              <MapPinned />
              استان‌ها، شهرها و مناطق
            </a>
          )}
          {(tab === 2 || tab === 6) && (
            <section className="panel">
              {tab === 6 && (
                <div className="tabs">
                  {["", "published", "pending", "rejected"].map((k, i) => (
                    <button key={k} className={status === k ? "primary" : ""} onClick={() => filter(k)}>
                      {["همه اقامتگاه‌ها", "فعال", "در انتظار", "رد شده"][i]}
                    </button>
                  ))}
                </div>
              )}
              {listings.bar}
              <div className="line headings">
                <strong>اقامتگاه</strong>
                <span>مالک</span>
                <span>نوع و ظرفیت</span>
                <span>وضعیت</span>
                <span>عملیات</span>
              </div>
              <PageList key={listings.key}
                items={listings.items.map((s) => (
                    <button key={s.id} className="line" onClick={() => show(s)}>
                      <Gallery stay={s} read={read}/>
                      <b>
                        {s.title}
                        <small>{s.city}</small>
                      </b>
                      <span>{people.find((p) => p.id === s.owner)?.name}</span>
                      <span>
                        {s.kind} · {fa(s.capacity)} نفر
                      </span>
                      <Badge status={s.status} />
                      <icons.Eye />
                    </button>
                  ))}
              />
            </section>
          )}
          {tab === 3 && <Reservations statusFilter={{value:status,change:filter}} bookingId={params.bookingId} data={data} run={run} />}
          {tab === 4 && (
            <FinancePanel data={data} read={read} run={run} demo={demo} view={params.view || "payments"} />
          )}
          {tab === 5 && can("financialreports.read") && (
            <a className="back-users" href="/admin/finance/reports">
              <FileSpreadsheet />
              گزارش مالی و خروجی اکسل
            </a>
          )}
          {tab === 5 && (
            <section className="panel">
              <h3>رزرو به تفکیک اقامتگاه</h3>
              {stays.map((s) => (
                <div key={s.id} className="line">
                  <b>{s.title}</b>
                  {fa(recent.filter((b) => b.stayId === s.id).length)} رزرو
                </div>
              ))}
            </section>
          )}
          {tab === 7 && <Support data={data} run={run} read={read} ticketId={params.ticketId}/>}
          {tab === 8 && (
            <section className="panel stack">
              <h3>حساب مدیر</h3>
              <p>{data.me.name}</p>
              <label>
                بازه گزارش{" "}
                <select onChange={(e) => period(+e.target.value)} value={days}>
                  {[7, 30, 90].map((n) => (
                    <option value={n} key={n}>
                      {fa(n)} روز
                    </option>
                  ))}
                </select>
              </label>
              <button className="danger" onClick={logout}>
                خروج از حساب
              </button>
            </section>
          )}
        </div>
      </section>
      {stay && (
        <Modal title="بررسی اقامتگاه" close={() => location.replace("/properties")}>
          <Gallery key={stay.id} stay={stay} read={read} full/>
          <h3>
            {stay.title}
            <Badge status={stay.status} />
          </h3>
          <p>
            {stay.city} · {fa(stay.capacity)} نفر · شبی {money(stay.rateIrr)}
          </p>
          <p>{stay.description}</p>
          <Amenities items={data.amenities} selected={stay.amenityIds} />
              <RulesPreview rules={stay.houseRules}/>
          <p>{stay.reason}</p>
          <textarea
            maxLength={500}
            placeholder="دلیل تصمیم"
            value={reason}
            onChange={(e) => why(e.target.value)}
          />
          <div className="row">
            {stay.status !== "published" && (
              <button className="primary" disabled={!reason.trim()} onClick={() => review("published")}>
                تأیید و انتشار
              </button>
            )}
            {stay.status !== "rejected" && (
              <button className="danger" disabled={!reason.trim()} onClick={() => review("rejected")}>
                رد و توقف انتشار
              </button>
            )}
          </div>
        </Modal>
      )}
    </main>
  );
}

type ReportView = ComponentType<Pick<Props, "data" | "read" | "run" | "demo"> & { view: string }>;
type Route = { params: Record<string, string>; step: number } & (
  | { section: "/admin/finance/reports"; reportPanel: ReportView }
  | { section: Exclude<(typeof paths)[number], "/admin/finance/reports">; reportPanel?: never }
);
export default function Portal(route: Route) {
  return <Session role="admin">{(p) => <Admin {...p} {...route} />}</Session>;
}
