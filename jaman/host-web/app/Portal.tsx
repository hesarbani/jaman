"use client";
import {MenuButton,PanelNavigation,type MenuLink,type MenuItem} from "../../../Web/SectionMenu";
import {Gallery} from "../../../Web/ListingGallery";
import ListingWizard from "./properties/ListingWizard";
import { useState } from "react";
import {
  Session,
  icons,
  Charts,
  Badge,
  Empty,
  SearchBox,
  Reservations,
  Support,
  type Props,
} from "../../../Web/ui";
import { fa, money, date, shift, type Stay } from "../../../Shared/stays";
import "./host.css";
import DisputePanel from "../../../Web/DisputePanel";
import CampaignEditor from "./host/campaigns/CampaignEditor";
import CampaignPanel from "../../../Web/CampaignPanel";
import ReviewPanel from "../../../Web/ReviewPanel";
import Calendar from "./calendar/Calendar";
import OwnerBanks from "./host/bank-accounts/OwnerBanks";
import Visits from "./host/checkin/Visits";
import Competitors from "./host/competitors/Competitors";
import {ChartNoAxesCombined,KeyRound} from "lucide-react";
import Team from "./host/team/Team";
import {Landmark,UsersRound} from "lucide-react";
import SmartPricing from "./host/pricing/SmartPricing";
import {Sparkles} from "lucide-react";
import Pricing from "./pricing/Pricing";

const nav = [
  "داشبورد",
  "اقامتگاه‌های من",
  "رزروها",
  "تقویم و ظرفیت",
  "قیمت‌گذاری",
  "کیف پول و تسویه",
  "پشتیبانی",
  "گزارش‌ها و تحلیل",
  "تنظیمات",
  "نظرات و امتیازات",
  "کمپین‌ها و تخفیف‌ها",
  "اختلاف با مسافر",
  "ثبت‌نام و احراز هویت",
  "پروفایل من",
  "مدارک مالکیت",
];
const paths = [
  "/",
  "/properties",
  "/reservations",
  "/calendar",
  "/pricing",
  "/earnings",
  "/support",
  "/reports",
  "/settings",
  "/properties/new",
  "/host/reviews",
  "/host/campaigns",
  "/host/disputes",
  "/host/verification",
  "/host/profile",
  "/host/ownership",
  "/host/gallery",
  "/host/house-rules",
  "/host/bank-accounts",
  "/host/messages",
  "/host/team",
  "/host/checkin",
  "/host/competitors",
  "/host/pricing",
] as const;
import OwnerGallery from "./host/gallery/OwnerGallery";
import OwnerRules from "./host/house-rules/OwnerRules";
import {FileCheck2, Images, ListChecks, MapPin} from "lucide-react";
import Ownership from "./host/ownership/Ownership";
import OwnerProfile,{Portrait} from "./host/profile/OwnerProfile";
import Verification, {HostBadge} from "./host/verification/Verification";
import BookingChat from "../../../Web/BookingChat";
import {useStayFilters} from "../../../Web/ListFilters";
import OwnerWallet from "./earnings/OwnerWallet";
function Host({ data, read,run, logout, demo, refresh, section, params, step }: Props & Route) {
  const tab = paths.indexOf(section);
  const query = new URLSearchParams(location.search);
  const [days, period] = useState(30),
    [q, search] = useState(query.get("q") || ""),
    [status, filter] = useState(query.get("status") || "");
  const stay = data.stays.find((s) => s.id === params.stayId);
  const unit = query.get("unit") || "";
  const [menuOpen, toggle] = useState(false),
    [grid, layout] = useState(true);
  const { stays, bookings, today } = data;
  const listings=useStayFilters(data,stays,{value:status,change:filter},query.get("q")||"");
  const valid = bookings.filter((b) => b.status === "confirmed");
  const next = valid.filter((b) => b.arrival >= today);
  const upcoming = bookings.filter((b) => b.status === "requested" && b.arrival >= today);
  const revenue = valid
    .filter((b) => b.createdUtc.slice(0, 10) >= shift(today, 1 - days))
    .reduce((n, b) => n + b.totalIrr, 0);

  const metrics = [
    ["ارزش رزروها", money(revenue), icons.Layers, 5],
    ["اقامتگاه‌های فعال", fa(stays.filter((s) => s.status === "published").length), icons.House, 1],
    ["رزروهای پیش‌رو", fa(next.length), icons.CalendarDays, 3],
    ["درخواست‌های جدید", fa(upcoming.length), icons.MessageSquare, 2],
  ] as const;

  function go(i: number, status = "", q = "", unit = "") {
    const query = new URLSearchParams();
    if (status) query.set("status", status);
    if (q) query.set("q", q);
    if (unit) query.set("unit", unit);
    location.assign(paths[i] + (query.size ? "?" + query : ""));
  }
  if (params.stayId && !stay)
    return (
      <p role="alert">
        اقامتگاه پیدا نشد. <a href="/properties">اقامتگاه‌ها</a>
      </p>
    );
  function edit(s?: Stay) {
    location.assign(s ? "/properties/" + s.id + "/edit" : "/properties/new");
  }
  const entry=(i:number,icon:MenuLink["icon"],label=nav[i>=10?i-1:i]):MenuLink=>({
    href:paths[i],label,icon,current:tab===i
  });
  const items:MenuItem[]=[
    entry(0,icons.LayoutGrid),
    {label:"مدیریت اقامتگاه",icon:icons.House,links:[
      {...entry(1,icons.House),current:tab===1||tab===9&&!!stay},
      {...entry(9,icons.Plus,"ثبت اقامتگاه جدید"),current:tab===9&&!stay},
      entry(16,Images,"گالری تصاویر"),entry(17,ListChecks,"امکانات و قوانین"),entry(15,FileCheck2)
    ]},
    {label:"رزرو و تقویم",icon:icons.CalendarDays,links:[entry(2,icons.List),entry(3,icons.CalendarDays),entry(21,KeyRound,"ورود و خروج مسافر")]},
    {label:"قیمت و تخفیف",icon:icons.Tag,links:[entry(4,icons.Tag),entry(23,Sparkles,"پیشنهاد هوشمند قیمت"),entry(11,icons.Gem)]},
    {label:"امور مالی و گزارش‌ها",icon:icons.CreditCard,links:[
      {...entry(5,icons.Layers),current:tab===5&&params.view!=="request"},
      {label:"درخواست تسویه",icon:icons.CreditCard,href:"/host/earnings/request",current:tab===5&&params.view==="request"},
      entry(18,Landmark,"حساب‌های بانکی"),entry(7,icons.ChartColumn),entry(22,ChartNoAxesCombined,"تحلیل رقبا")
    ]},
    {label:"ارتباط با مسافران",icon:icons.MessageSquare,links:[entry(19,icons.MessageSquare,"گفتگو با مسافران"),entry(10,icons.Star),entry(12,icons.TriangleAlert),entry(6,icons.CircleHelp)]},
    {label:"حساب و همکاران",icon:icons.User,links:[entry(14,icons.User),entry(13,FileCheck2),entry(20,UsersRound,"تیم و همکاران"),entry(8,icons.Settings)]}
  ];
  return (
    <main className="shell host">
      <PanelNavigation title="پنل میزبان" items={items} open={menuOpen} close={()=>toggle(false)}
        brand={<div className="brand"><icons.House/><b>پنل میزبان</b></div>}
        profile={<div className="profile">
          <a className="op-side" href="/host/profile" aria-label="مشاهده پروفایل مالک">
            <Portrait image={data.hostAvatar} name={data.me.name}/>
            <b>{data.me.name}</b>
          </a>
          <HostBadge read={read}/>
        </div>}>
        <button className="exit" aria-label="خروج از حساب" title="خروج از حساب" onClick={logout}>
          <icons.LogOut/><span>خروج از حساب</span>
        </button>
      </PanelNavigation>
      <section className="work">
        <header className="bar">
          <MenuButton open={menuOpen} show={()=>toggle(true)}/>
          <h3>پنل میزبان</h3>
          <div className="row">
            {tab===4?<SearchBox value={q} change={search}/>:tab!==1&&tab!==2&&<form action="/properties" className="search"><input type="search" name="q" aria-label="جست‌وجو در اقامتگاه‌ها" placeholder="جست‌وجو در اقامتگاه‌ها…"/><button type="submit" aria-label="یافتن اقامتگاه"><icons.Search/></button></form>}
            <button title="تازه‌سازی" onClick={refresh}>
              <icons.RefreshCw />
            </button>
            <button aria-label="اعلان‌ها" onClick={() => location.assign("/host/notifications")}>
              <icons.Mail />{!!data.unreadNotifications&&<span className="notice-count">{fa(data.unreadNotifications)}</span>}
            </button>
            <button aria-label="رزروها" onClick={() => go(2)}>
              <icons.Bell />
            </button>
          </div>
        </header>
        <div className="workspace stack">
          <div className="row">
            <div>
              <h1>
                {tab===23?"پیشنهاد هوشمند قیمت‌گذاری":tab===22?"تحلیل رقبا":tab===21?"ورود و خروج مسافر":tab===20?(params.view==="work"?"تقویم همکاری":"تیم و همکاران"):tab===19?"گفتگو با مسافران":tab===5&&params.view==="request"?"درخواست تسویه":tab===18?"حساب‌های بانکی":tab===11&&params.view==="new"?"ایجاد تخفیف و کمپین":tab===11&&params.view==="edit"?"ویرایش کمپین":tab===17?"امکانات و قوانین اقامتگاه":tab===16?"گالری تصاویر":tab===14&&params.mode==="edit"?"ویرایش پروفایل":tab === 9
                  ? stay
                    ? "ویرایش اقامتگاه"
                    : "ثبت اقامتگاه جدید"
                  : tab
                    ? nav[tab>=10?tab-1:tab]
                    : "سلام " + data.me.name + " 👋"}
              </h1>
              {tab===9 && <p>با تکمیل مراحل زیر، اقامتگاه خود را ثبت و پس از بررسی در سایت منتشر کنید.</p>}
              {!tab && <p>خوش آمدید! اینجا می‌توانید عملکرد اقامتگاه‌های خود را مدیریت کنید.</p>}
            </div>
            {[0, 7].includes(tab) && (
              <label className="period">
                <icons.CalendarDays />
                <select value={days} onChange={(e) => period(+e.target.value)}>
                  {[7, 30, 90].map((n) => (
                    <option key={n} value={n}>
                      {fa(n)} روز گذشته
                    </option>
                  ))}
                </select>
              </label>
            )}
            {tab === 1 && (
              <button className="primary" onClick={() => edit()}>
                <icons.Plus />
                افزودن اقامتگاه
              </button>
            )}
          </div>
          {tab===1 && <ListingWizard data={data} read={read} list/>}
          {[0, 1, 7].includes(tab) && (
            <div className="metrics">
              {metrics.map(([l, n, I, i]) => (
                <button className="panel" key={l} onClick={() => go(i)}>
                  <I />
                  {l}
                  <strong>{n}</strong>
                </button>
              ))}
            </div>
          )}
          {[0, 7].includes(tab) && <Charts days={days} data={data} />}
          {!tab && (
            <>
              <div className="lower">
                <section className="panel">
                  <h3>
                    <icons.House />
                    وضعیت اقامتگاه‌ها
                  </h3>
                  {["published", "rejected", "pending"].map((s) => (
                    <button
                      className="line"
                      key={s}
                      onClick={() => {
                        go(1, s);
                      }}
                    >
                      <icons.House />
                      {fa(stays.filter((x) => x.status === s).length)}
                      <Badge status={s} />
                    </button>
                  ))}
                  <button className="link" onClick={() => go(1)}>
                    مدیریت اقامتگاه‌ها
                  </button>
                </section>
                <section className="panel">
                  <h3>
                    <icons.CalendarDays />
                    آخرین رزروها
                  </h3>
                  {bookings.slice(0, 3).map((b) => (
                    <button
                      className="line"
                      key={b.id}
                      onClick={() => {
                        location.assign("/reservations/" + b.id);
                      }}
                    >
                      <b>{b.title}</b>
                      {date(b.arrival)}
                      <Badge status={b.status} />
                    </button>
                  ))}
                  {!bookings.length && <Empty />}
                  <button className="link" onClick={() => go(2)}>
                    مشاهده همه رزروها
                  </button>
                </section>
                <section className="panel quick">
                  <h3>
                    <icons.Plus />
                    اقدامات سریع
                  </h3>
                  <button onClick={() => edit()}>
                    <icons.Plus />
                    ثبت اقامتگاه جدید
                  </button>
                  <button onClick={() => go(3)}>
                    <icons.CalendarDays />
                    مدیریت تقویم و ظرفیت
                  </button>
                  <button onClick={() => go(4)}>
                    <icons.Tag />
                    تغییر قیمت‌ها
                  </button>
                  <button onClick={() => go(6)}>
                    <icons.MessageSquare />
                    ارتباط با پشتیبانی
                  </button>
                </section>
              </div>
              <section className="panel">
                <h3>
                  <icons.Bell />
                  اعلان‌ها
                </h3>
                <div className="cards">
                  {upcoming.slice(0, 3).map((b) => (
                    <button
                      key={b.id}
                      onClick={() => {
                        location.assign("/reservations/" + b.id);
                      }}
                    >
                      درخواست رزرو {b.title} · {date(b.arrival)}
                    </button>
                  ))}
                  {data.tickets
                    .filter((t) => t.reply)
                    .slice(0, 3)
                    .map((t) => (
                      <button key={t.id} onClick={() => go(6)}>
                        {t.reply}
                      </button>
                    ))}
                </div>
                {!upcoming.length && !data.tickets.some((t) => t.reply) && <Empty />}
              </section>
            </>
          )}
          {tab === 17 && <OwnerRules data={data} read={read}/>}
          {tab === 16 && <OwnerGallery data={data} read={read}/>}
          {tab === 15 && <Ownership data={data} read={read}/>}
          {tab === 14 && <OwnerProfile data={data} read={read} edit={params.mode==="edit"}/>}
          {tab === 13 && <Verification read={read} />}
          {tab === 12 && <DisputePanel data={data} read={read} run={run} details={params.view==="details"}/>}
          {tab === 11 && (params.view==="new"||params.view==="edit"?<CampaignEditor data={data} read={read} editing={params.view==="edit"}/>:<CampaignPanel data={data} read={read} run={run} details={params.view==="details"}/>)}
          {tab === 10 && <ReviewPanel details={params.view==="details"} data={data} read={read} run={run}/>}
          {tab === 18 && <OwnerBanks read={read} data={data}/>}
          {tab === 4 && <Pricing data={data} read={read} run={run} unit={unit} search={q}/> }
          {tab === 1 && (
            <>
              <div className="row">
                <h3>فیلتر اقامتگاه‌ها</h3>
                <button onClick={() => layout(!grid)}>
                  {grid ? <icons.List /> : <icons.LayoutGrid />}تغییر نمایش
                </button>
              </div>
              {listings.bar}
              <div className={grid ? "cards" : "stack"}>
                {listings.items.map((s) => (
                  <article key={s.id} className={"panel stay " + (grid ? "" : "horizontal")}>
                    <Gallery stay={s} read={read}/>
                    <div className="stack">
                      <div className="row">
                        <h3>{s.title}</h3>
                        <Badge status={s.status} />
                      </div>
                      <p>
                        {s.city} · {fa(s.capacity)} نفر · شبی {money(s.rateIrr)}
                      </p>
                      {s.reason && <small>{s.reason}</small>}
                      <a className="link" href={"/host/campaigns/new?unit="+s.id}><icons.Tag/> ایجاد تخفیف و کمپین</a>
                      <a className="link" href={"/pricing?unit="+s.id}><icons.ChartColumn/> قیمت‌گذاری گروهی</a>
                      <a className="link" href={"/host/pricing?unit="+s.id}><Sparkles/> پیشنهاد هوشمند قیمت</a>
                      <a className="link" href={"/host/competitors?unit="+s.id}><ChartNoAxesCombined/> تحلیل رقبا</a>
                      <a className="link" href={"/properties/"+s.id+"/edit?step=2"}><MapPin size={17}/> تعیین موقعیت روی نقشه</a>
                      <a className="link" href={"/host/house-rules?stayId="+s.id}><ListChecks size={17}/> انتخاب امکانات و قوانین</a>
                      <a className="link" href={"/host/gallery?stayId="+s.id}><Images size={17}/> مدیریت گالری</a>
                      <a className="link" href={"/host/ownership?stayId="+s.id}><FileCheck2 size={17}/> مدارک مالکیت</a>
                      <div className="row">
                        <button className="primary" onClick={() => edit(s)}>
                          <icons.Pencil />
                          ویرایش
                        </button>
                        <button
                          onClick={() => {
                            go(3, "", "", s.id);
                          }}
                        >
                          <icons.CalendarDays />
                          تقویم
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
              {!listings.items.length && <Empty />}
            </>
          )}
          {tab===23 && <SmartPricing data={data} read={read} unit={unit} refresh={refresh}/>}
          {tab===22 && <Competitors data={data} read={read}/>}
          {tab===21 && <Visits data={data} read={read}/>}
          {tab===20 && <Team data={data} read={read} work={params.view==="work"}/>}
          {tab===19 && <BookingChat host read={read}/>}
          {tab === 2 && (
            <>
              <a className="link" href="/host/messages">گفتگو با مسافران</a>
              <div className="tabs">
                {["", "requested", "confirmed", "cancelled"].map((s, i) => (
                  <button key={s} className={status === s ? "primary" : ""} onClick={() => filter(s)}>
                    {["همه رزروها", "در انتظار", "تأیید شده", "لغو شده"][i]}
                  </button>
                ))}
              </div>
              <Reservations statusFilter={{value:status,change:filter}} read={read} bookingId={params.bookingId} data={data} run={run} />
            </>
          )}
          {tab === 3 && <Calendar data={data} run={run} unit={unit} />}
          {tab === 5 && <OwnerWallet data={data} read={read} demo={demo} request={params.view==="request"}/>}
          {tab === 5 && params.view!=="request" && (
            <details className="panel stack">
              <summary>گزارش ارزش رزروها در بازه انتخابی</summary>
              <label className="period">
                <icons.CalendarDays />
                <select value={days} onChange={(e) => period(+e.target.value)}>
                  {[7, 30, 90].map((n) => (
                    <option key={n} value={n}>
                      {fa(n)} روز گذشته
                    </option>
                  ))}
                </select>
              </label>
              <div className="sum">
                ارزش رزروهای تأییدشده در بازه<strong>{money(revenue)}</strong>
              </div>
              <Reservations
                data={{
                  ...data,
                  bookings: valid.filter((b) => b.createdUtc.slice(0, 10) >= shift(today, 1 - days)),
                }}
                run={run}
              />
            </details>
          )}
          {tab === 6 && <Support data={data} run={run} read={read} ticketId={params.ticketId}/>}
          {tab === 8 && (
            <div className="panel stack">
              <h3>{data.me.name}</h3>
              <a className="link" href="/host/profile">مشاهده و ویرایش پروفایل</a>
              {demo&&<a className="link" href="/host/register">ثبت‌نام مالک جدید در محیط آزمایشی</a>}
              <a className="link" href="/host/verification">ثبت‌نام و احراز هویت مالک</a>
              <button onClick={() => layout(!grid)}>
                نمایش اقامتگاه‌ها به صورت {grid ? "فهرست" : "کارت"}
              </button>
              <button onClick={logout}>خروج از حساب</button>
            </div>
          )}
          {tab === 9 && <ListingWizard stay={stay} data={data} read={read}/>}
        </div>
      </section>
    </main>
  );
}

type Route = { section: (typeof paths)[number]; params: Record<string, string>; step: number };
export default function Portal(route: Route) {
  return <Session role="host">{(p) => <Host {...p} {...route} />}</Session>;
}
