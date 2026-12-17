"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  BedDouble,
  Bath,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Heart,
  House,
  MapPin,
  Minus,
  Plus,
  Scale,
  Search,
  Share2,
  ShieldCheck,
  Users,
  Wallet,
  Clock,
  Star,
} from "lucide-react";
import { fa, date, money, type Stay } from "../../../../Shared/stays";
import type { Props } from "../../../../Web/ui";
import { AmenityIcon } from "../../../../Web/Amenities";
import ReviewPanel, { StayRating } from "../../../../Web/ReviewPanel";
import GuestGallery, { GuestCover } from "../GuestGallery";
import { position, useCenters, type Point } from "../search/locations";
import GuestMenu from "../GuestMenu";
import StayCalendar, { type Dates } from "./StayCalendar";
import "leaflet/dist/leaflet.css";
import "./property.css";

type Options = Dates &
  Pick<Props, "data" | "read" | "run" | "demo" | "refresh" | "logout"> & {
    stay: Stay;
    favorite: () => void;
    back: string;
    destination: (path: string) => string;
    compare: ReactNode;
    count: (n: number) => void;
    price: ReactNode;
    conditions: ReactNode;
    warning: string;
    book: () => void;
    ready: boolean;
    total?: number;
  };
function AreaMap({ point }: { point: Point }) {
  const container = useRef<HTMLDivElement>(null);
  const [failed, fail] = useState(false);
  const [loading, wait] = useState(true);
  const { lat, lng, cityOnly } = point;
  useEffect(() => {
    let alive = true,
      map: import("leaflet").Map | undefined;
    const el = container.current!;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        const timeout = window.setTimeout(() => {
          if (alive) fail(true);
        }, 8000);
        import("leaflet")
          .then((L) => {
            if (!alive) return;
            map = L.map(el, { scrollWheelZoom: false, maxZoom: 16 }).setView([lat, lng], cityOnly ? 11 : 13);
            L.tileLayer(
              process.env.NEXT_PUBLIC_MAP_TILES || "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
              {
                attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
                referrerPolicy: "origin",
              },
            )
              .on("tileerror", () => alive && fail(true))
              .on("tileload", () => {
                clearTimeout(timeout);
                if (alive) {
                  wait(false);
                  fail(false);
                }
              })
              .addTo(map);
            if (!cityOnly)
              L.circle([lat, lng], { radius: 450, color: "#15191f", fillOpacity: 0.16, weight: 1.5 }).addTo(
                map,
              );
          })
          .catch(() => alive && fail(true));
      },
      { rootMargin: "300px" },
    );
    observer.observe(el);
    return () => {
      alive = false;
      observer.disconnect();
      map?.remove();
    };
  }, [lat, lng, cityOnly]);
  return (
    <>
      <div className="pd-map-frame">
        <div
          className="pd-map"
          dir="ltr"
          ref={container}
          aria-label={cityOnly ? "مرکز شهر" : "محدوده تقریبی اقامتگاه"}
        />
        {loading && <span>{failed ? "دریافت نقشه ممکن نشد" : "در حال دریافت نقشه…"}</span>}
      </div>
      {failed && (
        <a
          href={"https://www.openstreetmap.org/#map=13/" + lat + "/" + lng}
          target="_blank"
          rel="noopener noreferrer"
        >
          مشاهده محدوده در نقشه
        </a>
      )}
      <p>
        {cityOnly
          ? "فقط مرکز شهر نمایش داده شده است. موقعیت اقامتگاه ثبت نشده است."
          : "نقشه فقط محدودهٔ تقریبی اقامتگاه را نشان می‌دهد."}
      </p>
    </>
  );
}
function Rail({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  function move(dir: number) {
    const el = ref.current!;
    el.scrollBy({ left: el.clientWidth * dir, behavior: "smooth" });
  }
  return (
    <section className="pd-section pd-rail">
      <div className="pd-row">
        <h2>{title}</h2>
        <button aria-label="قبلی" onClick={() => move(1)}>
          <ChevronRight />
        </button>
        <button aria-label="بعدی" onClick={() => move(-1)}>
          <ChevronLeft />
        </button>
      </div>
      <div ref={ref}>{children}</div>
    </section>
  );
}
export default function PropertyPage(p: Options) {
  const { data, read, run, stay: s, demo, guests, arrival, departure, count, setDates } = p;
  const point: Point | null | undefined = position(s, useCenters(!s.details?.mapPoint));
  const d = s.details,
    host = data.people.find((h) => h.id === s.owner)?.name || "میزبان جامان",
    kind = s.kind || "اقامتگاه",
    area = [s.province, s.city, s.district].filter(Boolean).join("، ");
  const [shared, notice] = useState(""),
    [more, expand] = useState(false),
    [full, show] = useState(false);
  const saved = data.favorites.includes(s.id);
  const amenities = data.amenities?.filter((a) => s.amenityIds?.includes(a.id)) || [];
  const related = data.stays.filter((x) => x.id !== s.id);
  const score = (x: Stay) => Number(x.city === s.city) * 2 + Number(x.kind === kind);
  related.sort((a, b) => score(b) - score(a));
  const own = related.filter((x) => x.owner === s.owner);
  const link = (x: Stay) => p.destination("/properties/" + x.id);
  const search = (q: string) =>
    "/search?" + new URLSearchParams({ q, guests: String(guests), arrival, departure });
  const actions = (
    <div className="pd-actions">
      <button
        onClick={async () => {
          const url = location.origin + location.pathname;
          try {
            if (navigator.share) await navigator.share({ title: s.title, url });
            else {
              await navigator.clipboard.writeText(url);
              notice("پیوند کپی شد");
            }
          } catch (e) {
            if ((e as Error).name !== "AbortError") window.prompt("پیوند اقامتگاه", url);
          }
        }}
      >
        <Share2 />
        {shared || "اشتراک‌گذاری"}
      </button>
      <button aria-pressed={saved} onClick={p.favorite}>
        <Heart fill={saved ? "#e63f54" : "none"} />
        {saved ? "حذف از علاقه‌مندی‌ها" : "افزودن به علاقه‌مندی‌ها"}
      </button>
    </div>
  );
  function dates() {
    document.getElementById("dates")?.focus();
  }
  const chosen = arrival && departure;
  const cta = (
    <button className="pd-book" disabled={!!chosen && !p.ready} onClick={chosen ? p.book : dates}>
      {chosen ? "ادامه رزرو" : arrival ? "انتخاب تاریخ خروج" : "انتخاب تاریخ رزرو"}
    </button>
  );
  const label = p.total ? "مبلغ کل" : "شروع از";
  const facts: [typeof House, string, string][] = [
    [House, "درباره " + kind, [d?.subtype || kind, area].join(" · ")],
    [
      Users,
      "ظرفیت",
      (d?.baseCapacity ? "ظرفیت پایه " + fa(d.baseCapacity) + " نفر · " : "") +
        "حداکثر " +
        fa(s.capacity) +
        " نفر",
    ],
    ...(d?.baseCapacity
      ? ([
          [BedDouble, "سرویس‌های خواب", fa(d.bedrooms) + " اتاق · " + fa(d.beds) + " تخت"],
          [Bath, "سرویس‌های بهداشتی", fa(d.baths) + " سرویس"],
        ] as [typeof House, string, string][])
      : []),
  ];
  return (
    <main className="pd" dir="rtl">
      <header className="pd-top">
        <div className="pd-wrap pd-row">
          <a href="/" className="pd-logo">
            جامان<small>اجاره ویلا و اقامتگاه در سراسر ایران</small>
          </a>
          <div className="pd-find">
            <a href={p.destination("/search")}>مقصد</a>
            <button onClick={dates}>تاریخ</button>
            <a href="#guests">{fa(guests)} مسافر</a>
            <a href={p.destination("/search")} aria-label="جستجو">
              <Search />
            </a>
          </div>
          <div className="pd-row">
            <GuestMenu current="/search" destination={p.destination} logout={data.me.id?p.logout:undefined} refresh={p.refresh} />
            {data.me.id ? <><a href="/account/profile">حساب کاربری</a>
            <a className="pd-black" href="/account/bookings">
              سفرهای من
            </a></> : <a className="pd-black" href={"/auth/login?returnTo="+encodeURIComponent(location.pathname+location.search)}>ورود یا ثبت‌نام</a>}
          </div>
        </div>
      </header>
      <div className="pd-wrap">
        <div className="pd-title pd-row">
          <div>
            <h1>{s.title}</h1>
            <div className="pd-meta">
              <a href="#reviews">{s.reviewCount ? <StayRating stay={s} /> : "بدون نظر"}</a>
              <a href="#location">
                <MapPin />
                {area}
              </a>
              <a href="#rules">قوانین اقامت</a>
            </div>
          </div>
          {actions}
        </div>
        <GuestGallery
          key={s.id + s.version}
          stay={s}
          read={read}
          demo={demo}
          mosaic
          actions={actions}
          host={host}
        />
        <div className="pd-layout">
          <article>
            <section className="pd-section pd-row">
              <div>
                <h2>{kind}</h2>
                <p>
                  اجاره {kind} در {s.city} به میزبانی {host}
                </p>
              </div>
              <a className="pd-avatar" href="#host">
                {host[0]}
              </a>
            </section>
            <div className="pd-benefits">
              <div>
                <Wallet />
                <b>قیمت هر شب</b>
                <small>از {money(s.rateIrr)}</small>
              </div>
              <div>
                <Clock />
                <b>درخواست رزرو</b>
                <small>با تأیید میزبان</small>
              </div>
              <div>
                <ShieldCheck />
                <b>پرداخت آنلاین</b>
                <small>پس از تأیید رزرو</small>
              </div>
            </div>
            <div className="pd-extra">
              <a href={p.back}>
                <ArrowRight />
                بازگشت به {p.back.startsWith("/compare") ? "مقایسه" : "نتایج جستجو"}
              </a>
              {p.compare}
            </div>
            <section className="pd-section">
              <h2>مشخصات کلی {kind}</h2>
              {facts.map(([Icon, title, value]) => {
                return (
                  <div className="pd-fact" key={title}>
                    <Icon />
                    <div>
                      <b>{title}</b>
                      <small>{value}</small>
                    </div>
                  </div>
                );
              })}
            </section>
            <section className="pd-section">
              <h2>توضیحات {kind}</h2>
              <p className={full ? "pd-text" : "pd-text pd-short"}>
                {s.description || "توضیحی ثبت نشده است."}
              </p>
              {(s.description.length > 110 || s.description.split("\n").length > 4) && (
                <button aria-expanded={full} onClick={() => show(!full)}>
                  {full ? "نمایش کمتر" : "توضیحات بیشتر"}
                  <ChevronLeft />
                </button>
              )}
              <h2 className="pd-space">امکانات مهم {kind}</h2>
              <div className="pd-amenities">
                {amenities.slice(0, more ? undefined : 8).map((a) => (
                  <div key={a.id}>
                    {a.name}
                    <AmenityIcon icon={a.icon} />
                  </div>
                ))}
              </div>
              {!amenities.length && <small>امکاناتی ثبت نشده است.</small>}
              {amenities.length > 8 && (
                <button className="pd-muted" aria-expanded={more} onClick={() => expand(!more)}>
                  {more ? "نمایش کمتر" : "مشاهده همه امکانات (" + fa(amenities.length) + " مورد)"}
                </button>
              )}
            </section>
            <StayCalendar {...{ data, read, stay: s, arrival, departure, setDates, guests }} />
            <section className="pd-section" id="location">
              <h2>موقعیت مکانی</h2>
              {point ? (
                <AreaMap point={point} />
              ) : (
                <p>
                  <MapPin /> {area}
                </p>
              )}
            </section>
            <section className="pd-section pd-near">
              <h2>اطلاعات مراکز نزدیک</h2>
              <small>
                برای بررسی فاصله و مسیر پیاده یا با خودرو، مقصد را روی نقشه انتخاب کنید. مبنای جستجو{" "}
                {point && !point.cityOnly ? "محدودهٔ تقریبی اقامتگاه" : "شهر " + s.city} است.
              </small>
              {["مراکز تفریحی", "مرکز خرید", "سوپرمارکت", "نانوایی", "رستوران", "داروخانه"].map((place) => (
                <a
                  key={place}
                  target="_blank"
                  rel="noopener noreferrer"
                  href={
                    "https://www.google.com/maps/search/?api=1&query=" +
                    encodeURIComponent(
                      place + " نزدیک " + (point && !point.cityOnly ? point.lat + "," + point.lng : area),
                    )
                  }
                >
                  {place}
                  <span>
                    مشاهده روی نقشه <ChevronLeft />
                  </span>
                </a>
              ))}
            </section>
            <section className="pd-section" id="rules">
              <h2>قوانین و مقررات {kind}</h2>
              {s.houseRules && (
                <div className="pd-times">
                  <div>
                    <Clock />
                    ساعت ورود<bdi>{s.houseRules.arrival}</bdi>
                  </div>
                  <div>
                    <Clock />
                    ساعت خروج<bdi>{s.houseRules.departure}</bdi>
                  </div>
                </div>
              )}
              {p.conditions}
            </section>
            <section className="pd-section" id="reviews">
              <h2>
                <Star /> امتیاز کلی اقامتگاه {s.reviewCount ? fa(s.rating ?? 0) + " از ۵" : ""}
              </h2>
              {data.me.id ? <ReviewPanel data={data} read={read} run={run} stay={s} /> : <StayRating stay={s}/>}
            </section>
            <section className="pd-section" id="host">
              <h2>
                <span className="pd-avatar">{host[0]}</span>
                {host}
              </h2>
              {s.owner && <><p>میزبان {fa(own.length + 1)} اقامتگاه در جامان</p>
              <details>
                <summary>مشاهده پروفایل میزبان</summary>
                {[s, ...own].map((x) => (
                  <a key={x.id} className="pd-host" href={link(x)}>
                    {x.title} · {x.city}
                    <StayRating stay={x} />
                  </a>
                ))}
              </details></>}
            </section>
          </article>
          <div role="complementary" aria-label="درخواست رزرو" id="guests" className="pd-side">
            <details>
              <summary>
                <Scale />
                قیمت هر شب
              </summary>
              <p>
                قیمت پایه {money(s.rateIrr)} است. نرخ هر شب را در تقویم و مجموع هزینه را پس از انتخاب تاریخ
                ببینید.
              </p>
            </details>
            <div className="pd-card">
              <div className="pd-row">
                <div>
                  <small>{label}</small>
                  <b>{money(p.total ?? s.rateIrr)}</b> {!p.total && " / هر شب"}
                </div>
                <StayRating stay={s} />
              </div>
              <div className="pd-fields">
                <div className="detail">
                  <button
                    onClick={() => {
                      setDates("", "");
                      dates();
                    }}
                  >
                    <CalendarDays />
                    {arrival ? date(arrival) : "تاریخ ورود"}
                  </button>
                  <button
                    onClick={() => {
                      setDates(arrival, "");
                      dates();
                    }}
                  >
                    <CalendarDays />
                    {departure ? date(departure) : "تاریخ خروج"}
                  </button>
                </div>
                <div className="pd-row">
                  <Users />
                  <div>
                    تعداد مسافران<b>{fa(guests)} نفر</b>
                  </div>
                  <button
                    aria-label="افزایش تعداد مسافر"
                    disabled={guests >= s.capacity}
                    onClick={() => count(guests + 1)}
                  >
                    <Plus />
                  </button>
                  {fa(guests)}
                  <button
                    aria-label="کاهش تعداد مسافر"
                    disabled={guests <= 1}
                    onClick={() => count(guests - 1)}
                  >
                    <Minus />
                  </button>
                </div>
              </div>
              {p.warning && <p role="alert">{p.warning}</p>}
              <div className="pd-row">
                <button
                  className="pd-reset"
                  disabled={!arrival && !departure}
                  onClick={() => setDates("", "")}
                >
                  پاک کردن
                </button>
                {cta}
              </div>
              <small>ارسال درخواست رزرو برای شما هزینه‌ای ندارد</small>
              {p.price}
            </div>
          </div>
        </div>
        {!!related.length && (
          <Rail title={kind + "‌های مشابه"}>
            {related.slice(0, 12).map((x) => (
              <div key={x.id} className="pd-other">
                <GuestCover stay={x} read={read} demo={demo} visit={() => location.assign(link(x))} />
                <StayRating stay={x} />
                <a href={link(x)}>{x.title}</a>
                <small>
                  {x.city} · تا {fa(x.capacity)} نفر
                </small>
                شروع از <b>{money(x.rateIrr)}</b> / هر شب
              </div>
            ))}
          </Rail>
        )}
        <Rail title="جستجوی مشابه">
          {[
            ...new Set([
              kind,
              s.city,
              s.province,
              s.district,
              ...related.map((x) => x.city),
              ...related.map((x) => x.kind),
            ]),
          ]
            .filter(Boolean)
            .slice(0, 15)
            .map((q) => (
              <a key={q} href={search(q!)}>
                اجاره {q === kind ? kind : "اقامتگاه در " + q}
              </a>
            ))}
        </Rail>
        <nav className="pd-crumb">
          <a href="/">جامان</a> ‹ <a href={search(kind)}>اجاره {kind}</a> ‹{" "}
          <a href={search(s.city)}>{s.city}</a> ‹ {s.title}
        </nav>
      </div>
      <footer>
        <div className="pd-wrap">
          <div>
            <h3>رزرو اقامتگاه</h3>
            <a href="/search">جستجوی اقامتگاه</a>
            <a href="#dates">انتخاب تاریخ</a>
            <a href="#rules">شرایط لغو رزرو</a>
          </div>
          <div>
            <h3>خدمات مشتریان</h3>
            <a href="/support">پشتیبانی</a>
            <a href="/account/bookings">پیگیری رزرو</a>
            <a href="/account/messages">پیام‌ها</a>
          </div>
          <div>
            <h3>با جامان</h3>
            <a href="/blog">مجله سفر</a>
            <a href="/trip-planner">برنامه‌ریز سفر</a>
            <a href="/account/loyalty">باشگاه مسافران</a>
          </div>
          <a href="/" className="pd-logo">
            جامان<small>اجاره ویلا و اقامتگاه در سراسر ایران</small>
          </a>
        </div>
      </footer>
      <div className="pd-bottom">
        <a href="#guests">
          {money(p.total ?? s.rateIrr)}
          <small>{p.total ? "مبلغ کل" : "هر شب · " + fa(guests) + " مسافر"}</small>
        </a>
        {chosen && !p.ready ? (
          <a className="pd-book" href="#guests">
            بررسی جزئیات رزرو
          </a>
        ) : (
          cta
        )}
      </div>
    </main>
  );
}
