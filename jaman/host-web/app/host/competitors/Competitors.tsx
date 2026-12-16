import {matchesList} from "../../../../../Shared/stays";
import { useEffect, useRef, useState } from "react";
import { Bookmark, ChartNoAxesCombined, Download, RefreshCw, History, ChevronLeft } from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { date, fa, shift, money } from "../../../../../Shared/stays";
import "./market.css";

const scopes = { city: "همان شهر", district: "همان منطقه", country: "کل کشور" };
type Query = {
  stayId: string;
  start: string;
  nights: number;
  guests: number;
  area: keyof typeof scopes;
  sameKind: boolean;
  similarCapacity: boolean;
};
type Offer = {
  id: string;
  title: string;
  city: string;
  kind: string;
  capacity: number;
  averageIrr: number;
  totalIrr: number;
  rating: number | null;
  reviews: number;
  amenities: string[];
};
type Point = { night: string; ownIrr: number; medianIrr: number | null };
type Snapshot = Omit<Query, "stayId"> & {
  createdUtc: string;
  sampleSize: number;
  ownIrr: number;
  medianIrr: number;
};
type Report = {
  query: Query;
  own: Offer;
  peers: Offer[];
  ownOpen: boolean;
  limited: boolean;
  medianIrr: number | null;
  series: Point[];
  history: Snapshot[];
  fingerprint: string;
  saved: boolean;
  asOfUtc: string;
};
const path = "host/competitors";
const amount = (n: number) => money(Math.round(n / 10) * 10);
const stamp = (t: string) =>
  new Date(t.endsWith("Z") ? t : t + "Z").toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "short",
    timeStyle: "short",
  });
const gap = (own: number, mid: number) =>
  own === mid
    ? "برابر با میانه"
    : fa(+Math.abs((100 * (own - mid)) / mid).toFixed(1)) + "٪ " + (own > mid ? "بالاتر" : "پایین‌تر");
function download(r: Report) {
  const csv = [
    ["شب", "نرخ شما (ریال)", "میانه رقبا (ریال)", "تعداد نمونه"],
    ...r.series.map((s) => [s.night, s.ownIrr, s.medianIrr, r.peers.length]),
  ]
    .map((line) => line.join(","))
    .join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  link.download = "jaman-" + r.query.start + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
function Trend({ series }: { series: Point[] }) {
  const [index, setIndex] = useState(0);
  const point = series[index] ?? series[0];
  const all = series.flatMap((x) => [x.ownIrr, x.medianIrr ?? 0]);
  const max = Math.max(...all) * 1.08,
    min = Math.min(...all) * 0.92;
  const x = (i: number) => (series.length === 1 ? 350 : 12 + (i * 676) / (series.length - 1));
  const y = (n: number) => 165 - (150 * (n - min)) / (max - min || 1);
  return (
    <section className="mk-box">
      <div className="mk-line">
        <h2>نرخ شب به شب</h2>
        <strong>{date(point.night)}</strong>
      </div>
      <div className="mk-keys">
        <span>
          شما　<b>{amount(point.ownIrr)}</b>
        </span>
        <span>
          میانه رقبا　<b>{amount(point.medianIrr!)}</b>
        </span>
      </div>
      <div className="mk-plot" dir="ltr">
        <svg viewBox="0 0 700 180" preserveAspectRatio="none" aria-hidden="true">
          {[15, 65, 115, 165].map((y) => (
            <path key={y} d={"M0 " + y + " H700"} stroke="#dbe8e6" strokeDasharray="4 5" />
          ))}
          <path d={"M" + x(index) + " 0 V180"} stroke="#83aba4" />
          {(["ownIrr", "medianIrr"] as const).map((field, j) => (
            <g key={field} stroke={j ? "#cc741b" : "#00745e"}>
              <polyline
                fill="none"
                strokeWidth="3"
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
                strokeDasharray={j ? "7 4" : undefined}
                points={series.map((p, i) => x(i) + "," + y(p[field]!)).join(" ")}
              />
              {series.map((p, i) => (
                <circle
                  key={i}
                  cx={x(i)}
                  cy={y(p[field]!)}
                  r={index === i ? 6 : 3}
                  strokeWidth="2"
                  fill="white"
                />
              ))}
            </g>
          ))}
        </svg>
        {series.map((p, i) => (
          <button
            key={i}
            type="button"
            aria-label={date(p.night)}
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
            onFocus={() => setIndex(i)}
            onMouseEnter={() => setIndex(i)}
            style={{
              left: (i === 0 ? 0 : (x(i - 1) + x(i)) / 14) + "%",
              right: (i === series.length - 1 ? 0 : 100 - (x(i) + x(i + 1)) / 14) + "%",
            }}
          />
        ))}
      </div>
      <div className="mk-line" dir="ltr">
        {series.map((p, i) =>
          i === 0 ||
          i === series.length - 1 ||
          (i % Math.ceil(series.length / 6) === 0 && i < series.length - 2) ? (
            <small key={i}>{date(p.night).split("/").slice(1).join("/")}</small>
          ) : null,
        )}
      </div>
    </section>
  );
}

function Details({ r }: { r: Report }) {
  const [text, search] = useState(""),
    [sort, order] = useState("price");
  const peers = r.peers
    .filter((s) => matchesList(text,s.city,s.title,s.kind))
    .sort((a, b) =>
      sort === "rating"
        ? (b.rating ?? 0) - (a.rating ?? 0)
        : sort === "close"
          ? Math.abs(a.totalIrr - r.own.totalIrr) - Math.abs(b.totalIrr - r.own.totalIrr)
          : a.totalIrr - b.totalIrr,
    );
  const features = [...new Set([r.own, ...r.peers].flatMap((s) => s.amenities))]
    .map((name) => ({
      name,
      has: r.own.amenities.includes(name),
      count: r.peers.filter((s) => s.amenities.includes(name)).length,
    }))
    .sort((a, b) => b.count - a.count);
  return (
    <>
      <div className="mk-pair">
        <Trend series={r.series} />
        <section className="mk-box">
          <h2>امکانات مشابه</h2>
          <p>سهم رقبا با هر امکان و وضعیت اقامتگاه شما</p>
          <div className="mk-features">
            {features.map((f) => (
              <div key={f.name}>
                <div className="mk-line">
                  <b>{f.name}</b>
                  <small>
                    {f.has ? "دارید" : "ندارید"} · {fa(Math.round((f.count * 100) / r.peers.length))}٪
                  </small>
                </div>
                <progress value={f.count} max={r.peers.length} aria-label={f.name} />
              </div>
            ))}
            {!features.length && <p>امکان عمومی برای مقایسه ثبت نشده است.</p>}
          </div>
        </section>
      </div>
      <section className="mk-box">
        <div className="mk-line">
          <h2>مقایسه اقامتگاه‌ها</h2>
          <input
            type="search"
            aria-label="جستجوی رقبا"
            placeholder="نام، شهر یا نوع اقامتگاه"
            value={text}
            onChange={(e) => search(e.target.value)}
          />
          <select aria-label="مرتب‌سازی" value={sort} onChange={(e) => order(e.target.value)}>
            <option value="price">کمترین نرخ</option>
            <option value="close">نزدیک‌ترین نرخ به شما</option>
            <option value="rating">بالاترین امتیاز</option>
          </select>
        </div>
        <div className="mk-row mk-head">
          <span>اقامتگاه</span>
          <span>ظرفیت</span>
          <span>امتیاز و نظرات</span>
          <span>میانگین هر شب</span>
          <span>جمع {fa(r.query.nights)} شب</span>
        </div>
        {[r.own, ...peers].map((s, i) => (
          <div className={"mk-row " + (!i ? "mk-own" : "")} key={s.id}>
            <div>
              <b>
                {s.title}
                {!i ? " • شما" : ""}
              </b>
              <small>
                {s.city} · {s.kind}
              </small>
            </div>
            <span>{fa(s.capacity)} نفر</span>
            <span>
              {s.reviews && s.rating != null
                ? "★ " + fa(s.rating) + " (" + fa(s.reviews) + " نظر)"
                : "بدون نظر"}
            </span>
            <b>
              <small>هر شب</small>
              {amount(s.averageIrr)}
            </b>
            <span>
              <small>جمع</small>
              {amount(s.totalIrr)}
            </span>
            {s.amenities.length > 0 && (
              <details>
                <summary>امکانات ({fa(s.amenities.length)})</summary>
                {s.amenities.join("، ")}
              </details>
            )}
          </div>
        ))}
        {!peers.length && <p>نتیجه‌ای برای این جست‌وجو پیدا نشد.</p>}
      </section>
    </>
  );
}

export default function Competitors({ data, read }: Pick<Props, "data" | "read">) {
  const [historyQ,historySearch]=useState("");
  const [q, set] = useState<Query>(() => ({
    stayId:
      data.stays.find((s) => s.id === new URLSearchParams(location.search).get("unit"))?.id ??
      data.stays[0]?.id ??
      "",
    start: data.today,
    nights: 7,
    guests: 1,
    area: "city",
    sameKind: true,
    similarCapacity: true,
  }));
  const [report, show] = useState<Report>(),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  const seq = useRef(0);
  const stay = data.stays.find((s) => s.id === q.stayId);
  const same = report && Object.entries(q).every(([k, v]) => report.query[k as keyof Query] === v);
  async function load(query: Query, save?: Report) {
    const id = ++seq.current;
    wait(true);
    warn("");
    try {
      const params = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]));
      const result = save
        ? await read<Report>(path, { query, fingerprint: save.fingerprint }, "PUT")
        : await read<Report>(path + "?" + params);
      if (id === seq.current) show(result);
    } catch (e) {
      if (id === seq.current) {
        warn(e instanceof Error ? e.message : "دریافت گزارش ناموفق بود.");
        show(undefined);
      }
    } finally {
      if (id === seq.current) wait(false);
    }
  }
  useEffect(() => {
    if (q.stayId) void load(q);
    return () => {
      seq.current++;
    };
  }, []);
  function apply(next: Query) {
    set(next);
    void load(next);
  }
  if (!stay)
    return (
      <div className="mk">
        <section className="mk-box">
          برای تحلیل رقبا ابتدا <a href="/properties/new">اقامتگاه ثبت کنید</a>.
        </section>
      </div>
    );
  const r = same ? report : undefined,
    mid = r?.medianIrr;
  const wide = q.area === "country" && !q.sameKind && !q.similarCapacity;
  return (
    <div className="mk">
      <form
        className="mk-box"
        onSubmit={(e) => {
          e.preventDefault();
          void load(q);
        }}
      >
        <div className="mk-line">
          <h2>
            <ChartNoAxesCombined /> مقایسه نرخ اقامتگاه‌ها
          </h2>
          <small>
            {stay.city} · {stay.kind} · ظرفیت {fa(stay.capacity)} نفر
          </small>
        </div>
        <fieldset disabled={busy}>
          <label>
            اقامتگاه
            <select
              value={q.stayId}
              onChange={(e) => {
                const s = data.stays.find((s) => s.id === e.target.value)!;
                set({
                  ...q,
                  stayId: s.id,
                  guests: Math.min(q.guests, s.capacity),
                  area: q.area === "district" && !s.districtId ? "city" : q.area,
                });
              }}
            >
              {data.stays.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} • {s.city}
                </option>
              ))}
            </select>
          </label>
          <label>
            تاریخ ورود
            <input
              type="date"
              required
              min={data.today}
              value={q.start}
              onChange={(e) => set({ ...q, start: e.target.value })}
            />
          </label>
          <label>
            تعداد شب
            <input
              type="number"
              min={1}
              max={30}
              required
              value={q.nights || ""}
              onChange={(e) => set({ ...q, nights: +e.target.value })}
            />
          </label>
          <label>
            مسافران
            <input
              type="number"
              min={1}
              max={Math.min(100, stay.capacity)}
              required
              value={q.guests || ""}
              onChange={(e) => set({ ...q, guests: +e.target.value })}
            />
          </label>
          <label>
            محدوده
            <select value={q.area} onChange={(e) => set({ ...q, area: e.target.value as Query["area"] })}>
              {Object.entries(scopes).map(([k, v]) => (
                <option key={k} value={k} disabled={k === "district" && !stay.districtId}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <div className="mk-line">
            <label>
              <input
                type="checkbox"
                checked={q.sameKind}
                onChange={(e) => set({ ...q, sameKind: e.target.checked })}
              />{" "}
              فقط هم‌نوع
            </label>
            <label>
              <input
                type="checkbox"
                checked={q.similarCapacity}
                onChange={(e) => set({ ...q, similarCapacity: e.target.checked })}
              />{" "}
              اختلاف ظرفیت تا ۲ نفر
            </label>
            {q.start && q.nights >= 1 && q.nights <= 30 && (
              <small>
                {date(q.start)} تا {date(shift(q.start, q.nights))}
              </small>
            )}
            <button className="mk-main">
              <RefreshCw size={16} />
              {busy ? "در حال پردازش…" : same ? "تازه‌سازی" : "نمایش تحلیل"}
            </button>
          </div>
        </fieldset>
        <p>
          فقط اقامتگاه‌های عمومی سایر مالکان جامان که در تمام شب‌های انتخابی قابل رزرو هستند بررسی می‌شوند.
          نرخ‌ها پیش از تخفیف هستند.
        </p>
      </form>
      {error && (
        <div role="alert" className="mk-note">
          {error}
        </div>
      )}
      {r && (
        <>
          <div className="mk-line">
            <h2>
              {scopes[q.area]} • {fa(r.peers.length)} رقیب
            </h2>
            <small>به‌روزرسانی {stamp(r.asOfUtc)}</small>
            {mid != null && (
              <>
                <button disabled={busy} onClick={() => download(r)}>
                  <Download size={16} /> خروجی CSV
                </button>
                <button disabled={busy || r.saved} onClick={() => load(q, r)}>
                  <Bookmark size={16} />
                  {r.saved ? "ذخیره شد" : "ذخیره گزارش"}
                </button>
              </>
            )}
          </div>
          {!r.ownOpen && (
            <div className="mk-note">
              اقامتگاه شما برای کل این بازه قابل رزرو نیست. نرخ تنظیم‌شده شما صرفاً برای مقایسه نمایش داده
              می‌شود.
            </div>
          )}
          {r.limited && (
            <div className="mk-note">۱۰۰ نمونه با اولویت شهر، نوع و نزدیک‌ترین ظرفیت انتخاب شدند.</div>
          )}
          <div className="mk-stats">
            <div>
              <small>میانگین هر شب شما</small>
              <strong>{amount(r.own.averageIrr)}</strong>
              <a href={"/host/pricing?unit=" + q.stayId}>پیشنهاد هوشمند <ChevronLeft size={15}/></a>
              <a href={"/pricing?unit=" + q.stayId}>
                مدیریت قیمت <ChevronLeft size={15} />
              </a>
            </div>
            {mid != null && (
              <>
                <div>
                  <small>میانه نرخ رقبا</small>
                  <strong>{amount(mid)}</strong>میانه میانگین‌های شبانه
                </div>
                <div>
                  <small>فاصله شما با میانه</small>
                  <strong>{gap(r.own.averageIrr, mid)}</strong>
                  {amount(Math.abs(mid - r.own.averageIrr))} در شب
                </div>
                <div>
                  <small>کمترین تا بیشترین نرخ شبانه</small>
                  <strong>
                    {fa(Math.round(r.peers[0].averageIrr / 10))} تا{" "}
                    {fa(Math.round(r.peers[r.peers.length - 1].averageIrr / 10))}
                  </strong>
                  تومان • میانگین هر اقامتگاه
                </div>
              </>
            )}
          </div>
          {(r.peers.length < 3 || q.area === "country") && (
            <div className="mk-note mk-line">
              <span>
                {!r.peers.length
                  ? "با این شرایط رقیبی پیدا نشد. تاریخ یا محدوده را تغییر دهید."
                  : r.peers.length < 3
                    ? "کمتر از سه نمونه موجود است. برای تصمیم‌گیری درباره قیمت، بازه‌های دیگر را هم بررسی کنید."
                    : "نتایج کشوری ممکن است با بازار محلی شما متفاوت باشد."}
              </span>
              {!wide && r.peers.length < 3 && (
                <button
                  disabled={busy}
                  onClick={() => apply({ ...q, area: "country", sameKind: false, similarCapacity: false })}
                >
                  کل کشور با همه انواع و ظرفیت‌ها
                </button>
              )}
            </div>
          )}
          {!!r.peers.length && <Details key={r.fingerprint} r={r} />}
          <section className="mk-box">
            <h2>
              <History /> تاریخچه گزارش‌های این اقامتگاه
            </h2>
            {!!r.history.length&&<input type="search" aria-label="جست‌وجوی سابقه رقبا" placeholder="تاریخ یا محدوده مقایسه" value={historyQ} onChange={e=>historySearch(e.target.value)}/>}
            {!r.history.length ? (
              <p>پس از ذخیره گزارش، خلاصه آن را اینجا می‌بینید.</p>
            ) : (
              r.history.filter(item=>matchesList(historyQ,stamp(item.createdUtc),date(item.start),item.start,scopes[item.area])).map(({ createdUtc, sampleSize, ownIrr, medianIrr, ...filters }, i) => (
                <div className="mk-line mk-log" key={i}>
                  <div>
                    <b>
                      {stamp(createdUtc)} · {scopes[filters.area]} · {fa(sampleSize)} نمونه
                    </b>
                    <small>
                      ورود {date(filters.start)} · {fa(filters.nights)} شب · {fa(filters.guests)} نفر{" "}
                      {filters.sameKind ? "· هم‌نوع" : ""} {filters.similarCapacity ? "· ظرفیت مشابه" : ""}
                    </small>
                  </div>
                  <div>
                    شما {amount(ownIrr)}
                    <small>میانه {amount(medianIrr)}</small>
                  </div>
                  <button
                    disabled={busy || filters.start < data.today || filters.guests > stay.capacity}
                    onClick={() => {
                      apply({ ...filters, stayId: q.stayId });
                      window.scrollTo(0, 0);
                    }}
                  >
                    مقایسه دوباره
                  </button>
                </div>
              ))
            )}
          </section>
        </>
      )}
    </div>
  );
}
