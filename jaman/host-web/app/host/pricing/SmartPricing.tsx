import { useEffect, useRef, useState } from "react";
import { Sparkles, ShieldCheck, ChartNoAxesCombined, CheckCircle2, CalendarDays } from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { date, fa, shift, money, type Stay } from "../../../../../Shared/stays";
import "../competitors/market.css";
import "./smart.css";

type Row = {
  night: string;
  before: number;
  after: number;
  anchor: number;
  source: "daily" | "season" | "base";
  result: "blocked" | "reserved" | "same" | "protected" | "change";
  market: { count: number; median: number | null };
  marketPercent: number;
  calendarPercent: number;
  strategyPercent: number;
  limited: boolean;
};
type Preview = { rows: Row[]; stamp: string; applied: number };
const label = {
  blocked: "مسدود",
  reserved: "رزرو شده",
  same: "بدون تغییر",
  protected: "نرخ روزانه محفوظ",
  change: "قابل انتخاب",
};
const source = { daily: "روزانه", season: "مناسبتی", base: "پایه" };
const signed = (n: number) => (n === 0 ? "۰٪" : fa(Math.abs(n)) + "٪ " + (n > 0 ? "افزایش" : "کاهش"));
const weekday = (d: string) =>
  new Date(d + "T12:00Z").toLocaleDateString("fa-IR", { weekday: "long", timeZone: "UTC" });
const limits = (s?: Stay) => ({
  minToman: Math.max(1, Math.floor((s?.rateIrr ?? 10) * 0.08)),
  maxToman: Math.min(1e10, Math.ceil((s?.rateIrr ?? 10) * 0.12)),
});
function reasons(r: Row) {
  if (r.result !== "change" && r.result !== "same") return label[r.result];
  const items = [
    r.market.median != null
      ? "میانه " +
        fa(r.market.count) +
        " گزینه " +
        money(r.market.median) +
        " (" +
        signed(r.marketPercent) +
        ")"
      : "نمونه محلی ناکافی",
  ];
  if (r.calendarPercent)
    items.push(
      (r.calendarPercent === 1
        ? "آخر هفته و نزدیکی ورود"
        : r.calendarPercent > 0
          ? "آخر هفته"
          : "ورود نزدیک") +
        " • " +
        signed(r.calendarPercent),
    );
  if (r.strategyPercent) items.push("راهبرد • " + signed(r.strategyPercent));
  if (r.limited)
    items.push(
      "اعمال " +
        (r.after > (r.anchor * (100 + r.marketPercent + r.calendarPercent + r.strategyPercent)) / 100
          ? "کف"
          : "سقف") +
        " قیمت",
    );
  return items.join("، ");
}
export default function SmartPricing({
  data,
  read,
  refresh,
  unit,
}: Pick<Props, "data" | "read" | "refresh"> & { unit: string }) {
  const initial = unit ? data.stays.find((s) => s.id === unit) : data.stays[0];
  const [q, set] = useState(() => ({
    stayId: initial?.id ?? "",
    start: data.today,
    nights: 7,
    strategy: "balanced",
    keepDaily: true,
    ...limits(initial),
  }));
  const [outcome,setOutcome]=useState("");
  const [preview, show] = useState<Preview>(),
    [selected, select] = useState<string[]>([]),
    [agreed, agree] = useState(false),
    [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [done, finish] = useState(0);
  const seq = useRef(0);
  const stay = data.stays.find((s) => s.id === q.stayId);
  function update(p: Partial<typeof q>) {
    set({ ...q, ...p });
    show(undefined);
    agree(false);
    warn("");
    finish(0);
  }
  function pick(days: string[]) {
    select(days);
    agree(false);
  }
  async function request(apply = false) {
    const id = ++seq.current;
    wait(true);
    warn("");
    finish(0);
    try {
      const result = await read<Preview>(
        "host/pricing/" + (apply ? "confirm" : "suggest"),
        apply ? { ...q, selected, stamp: preview?.stamp, confirm: agreed } : q,
        "PUT",
      );
      if (id !== seq.current) return;
      if (apply) {
        finish(result.applied);
        show(undefined);
        pick([]);
        refresh();
      } else {
        show(result);
        pick(result.rows.filter((x) => x.result === "change").map((x) => x.night));
      }
    } catch (e) {
      if (id === seq.current) {
        show(undefined);
        warn(e instanceof Error ? e.message : "خطا در دریافت پیشنهاد. دوباره تلاش کنید.");
      }
    } finally {
      if (id === seq.current) wait(false);
    }
  }
  useEffect(() => {
    if (q.stayId) void request();
    return () => {
      seq.current++;
    };
  }, []);
  if (!stay)
    return (
      <div className="mk">
        <section className="mk-box">
          اقامتگاه پیدا نشد. <a href="/properties">اقامتگاه‌های من</a>
        </section>
      </div>
    );
  const rows = preview?.rows ?? [],
    available = rows.filter((r) => r.result === "change"),
    chosen = available.filter((r) => selected.includes(r.night));
  const visible=rows.filter(r=>!outcome||r.result===outcome);
  const changes=visible.filter(r=>r.result==="change").map(r=>r.night);
  const sum = (field: "before" | "after") => chosen.reduce((total, row) => total + row[field], 0);
  const before = sum("before"),
    after = sum("after"),
    max = Math.max(1, ...rows.flatMap((r) => [r.before, r.after]));
  const missing = rows.filter(
    (r) => r.market.median == null && ["change", "same"].includes(r.result),
  ).length;
  return (
    <div className="mk sp">
      <form
        className="mk-box"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.minToman > q.maxToman) {
            warn("کف قیمت نباید بیشتر از سقف باشد.");
            return;
          }
          void request();
        }}
      >
        <div className="mk-line">
          <h2>
            <Sparkles /> تنظیم پیشنهاد شبانه
          </h2>
          <a href={"/host/competitors?unit=" + stay.id}>
            <ChartNoAxesCombined size={17} /> تحلیل رقبا
          </a>
        </div>
        <fieldset disabled={busy}>
          <label>
            اقامتگاه
            <select
              value={q.stayId}
              onChange={(e) => {
                const s = data.stays.find((s) => s.id === e.target.value)!;
                update({ stayId: s.id, ...limits(s) });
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
            شروع بازه
            <input
              type="date"
              required
              min={data.today}
              value={q.start}
              onChange={(e) => update({ start: e.target.value })}
            />
          </label>
          <label>
            تعداد شب
            <input
              required
              type="number"
              min={1}
              max={30}
              value={q.nights || ""}
              onChange={(e) => update({ nights: +e.target.value })}
            />
          </label>
          <label>
            راهبرد
            <select value={q.strategy} onChange={(e) => update({ strategy: e.target.value })}>
              <option value="balanced">متعادل</option>
              <option value="occupancy">جذب رزرو بیشتر (۵٪ کاهش)</option>
              <option value="premium">نرخ بالاتر (۵٪ افزایش)</option>
            </select>
          </label>
          {(["minToman", "maxToman"] as const).map((k) => (
            <label key={k}>
              {k === "minToman" ? "کف" : "سقف"} هر شب (تومان)
              <input
                required
                type="number"
                min={1}
                max={1e10}
                value={q[k] || ""}
                onChange={(e) => update({ [k]: +e.target.value })}
              />
              <small>{fa(q[k])} تومان</small>
            </label>
          ))}
          <div className="mk-line">
            <label>
              <input
                type="checkbox"
                checked={q.keepDaily}
                onChange={(e) => update({ keepDaily: e.target.checked })}
              />{" "}
              حفظ نرخ‌های روزانه قبلی
            </label>
            <small>نرخ پایه {money(stay.rateIrr)}</small>
            <button className="mk-main">
              <Sparkles size={16} />
              {busy ? "در حال پردازش…" : "دریافت پیشنهاد"}
            </button>
          </div>
        </fieldset>
        {!q.keepDaily && (
          <p className="mk-note">
            با تأیید شما نرخ روزانه شب‌های انتخابی جایگزین می‌شود. محاسبه از نرخ مناسبتی یا پایه شروع
            می‌شود.
          </p>
        )}
        <details>
          <summary>پیشنهادها چگونه محاسبه می‌شوند؟</summary>
          <p>
            مبنای محاسبه نرخ مناسبتی یا در نبود آن نرخ پایه است. از میان حداکثر ۱۰۰ اقامتگاه هم‌نوع در همین
            شهر با اختلاف ظرفیت تا دو نفر، فقط گزینه‌های قابل رزرو هر شب بررسی می‌شوند. اگر حداقل سه نمونه
            موجود باشد، ۳۵٪ از فاصله نسبی تا میانه، حداکثر ۱۲٪ در هر جهت، در نرخ اثر دارد.
          </p>
          <p>
            پنجشنبه و جمعه بدون نرخ مناسبتی ۶٪ افزایش و از امروز تا دو روز آینده ۵٪ کاهش دارند. اثر راهبرد
            با این درصدها جمع و سپس کف و سقف شما اعمال می‌شود. حدود اولیه ۸۰٪ و ۱۲۰٪ نرخ پایه‌اند. این قواعد
            محلی پیش از تخفیف محاسبه می‌شوند و تضمین رزرو نیستند.
          </p>
        </details>
      </form>
      {error && (
        <div role="alert" className="mk-note">
          {error}
        </div>
      )}
      {!!done && (
        <section role="status" className="mk-box mk-line">
          <h2>
            <CheckCircle2 /> نرخ {fa(done)} شب ثبت شد.
          </h2>
          <a href={"/calendar?unit=" + stay.id}>
            <CalendarDays size={18} /> مشاهده تقویم
          </a>
          <a href={"/pricing?unit=" + stay.id}>مدیریت نرخ‌های روزانه</a>
        </section>
      )}
      {preview && (
        <>
          <div className="mk-line">
            <h2>
              <CalendarDays /> {date(q.start)} تا {date(shift(q.start, q.nights))}
            </h2>
            <small>خروج در روز آخر • قیمت‌ها به تومان</small>
          </div>
          <div className="mk-stats">
            <div>
              <small>جمع نرخ پیشنهادی</small>
              <strong>{money(after)}</strong>برای {fa(chosen.length)} شب انتخابی
            </div>
            <div>
              <small>جمع نرخ فعلی</small>
              <strong>{money(before)}</strong>پیش از تخفیف
            </div>
            <div>
              <small>اختلاف کل</small>
              <strong>{money(Math.abs(after - before))}</strong>
              {before ? signed(+(((after - before) * 100) / before).toFixed(1)) : "بدون انتخاب"}
            </div>
            <div>
              <small>شب‌های قابل تغییر</small>
              <strong>
                {fa(available.length)} از {fa(rows.length)} شب
              </strong>
              {fa(rows.filter((r) => r.limited).length)} مورد با اعمال حدود قیمت
            </div>
          </div>
          {!!missing && (
            <div className="mk-note">
              برای {fa(missing)} شب کمتر از سه نمونه مشابه وجود دارد. قیمت رقبا در پیشنهاد این شب‌ها اثری
              ندارد.
            </div>
          )}
          <section className="mk-box">
            <div className="mk-line">
              <h2>بررسی شب‌ها</h2>
              <select aria-label="نتیجه پیشنهاد قیمت" value={outcome} onChange={e=>setOutcome(e.target.value)}>
                <option value="">همه نتایج</option>{Object.entries(label).map(([v,n])=><option key={v} value={v}>{n}</option>)}
              </select>
              <label>
                <input
                  type="checkbox"
                  disabled={busy || !changes.length}
                  checked={!!changes.length&&changes.every(x=>selected.includes(x))}
                  onChange={e=>pick(e.target.checked?[...new Set([...selected,...changes])]:selected.filter(d=>!changes.includes(d)))}
                />{" "}
                انتخاب همه تغییرات
              </label>
            </div>
            {!visible.length&&<p>شبی با این مشخصات پیدا نشد.</p>}
            {visible.map((r) => (
              <label className={"sp-row " + (selected.includes(r.night) ? "sp-on" : "")} key={r.night}>
                <span>
                  <input
                    type="checkbox"
                    aria-label={"انتخاب " + date(r.night)}
                    checked={selected.includes(r.night)}
                    disabled={busy || r.result !== "change"}
                    onChange={(e) =>
                      pick(
                        e.target.checked ? [...selected, r.night] : selected.filter((d) => d !== r.night),
                      )
                    }
                  />
                  <b>
                    {weekday(r.night)}
                    <small>{date(r.night)}</small>
                  </b>
                </span>
                <div>
                  <small>فعلی • {source[r.source]}</small>
                  {fa(r.before / 10)}
                  <i style={{ width: (r.before / max) * 100 + "%" }} />
                </div>
                <div>
                  <small>پیشنهادی</small>
                  <b>{fa(r.after / 10)}</b>
                  <i style={{ width: (r.after / max) * 100 + "%" }} />
                </div>
                <div className="sp-reason">
                  <b>
                    {r.result === "change"
                      ? signed(+(((r.after - r.before) * 100) / r.before).toFixed(1))
                      : label[r.result]}
                  </b>
                  {["same", "change"].includes(r.result) && (
                    <small>
                      {r.source === "daily" ? "مبنا " + money(r.anchor) + "، " : ""}
                      {reasons(r)}
                    </small>
                  )}
                </div>
              </label>
            ))}
            {!available.length ? (
              <p>در این بازه نرخی برای تغییر وجود ندارد. بازه یا راهبرد را بررسی کنید.</p>
            ) : (
              <div className="mk-line sp-confirm">
                <label>
                  <input
                    type="checkbox"
                    disabled={!chosen.length || busy}
                    checked={agreed}
                    onChange={(e) => agree(e.target.checked)}
                  />
                  تغییر نرخ {fa(chosen.length)} شب انتخابی «{stay.title}» را تأیید می‌کنم.
                </label>
                <button
                  className="mk-main"
                  disabled={!agreed || busy || !chosen.length}
                  onClick={() => request(true)}
                >
                  <ShieldCheck size={18} />
                  ثبت نرخ‌های انتخابی
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
