"use client";
import {ListSearch} from "../../../../Web/ListFilters";
import {matchesList} from "../../../../Shared/stays";
import { useState, useRef } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  House,
  Layers,
  Eye,
  Check,
  SlidersHorizontal,
} from "lucide-react";
import { date, fa, money, quote, shift, type Workspace } from "../../../../Shared/stays";
import type { Props } from "../../../../Web/ui";
import { first, horizon, monthName, num, period, weekday, weekdays } from "../calendar/dates";
import Rates from "../Rates";
import "./pricing.css";

type Panel = Pick<Props, "data" | "read" | "run"> & { unit: string; search: string };
const results = {
  reserved: "رزرو شده",
  blocked: "مسدود",
  protected: "نرخ محفوظ",
  same: "بدون تغییر",
  change: "تغییر نرخ",
};
const sources = { daily: "روزانه", season: "مناسبتی", base: "پایه" };
type Line = {
  stayId: string;
  night: string;
  before: number;
  after: number;
  source: keyof typeof sources;
  result: keyof typeof results;
  limited: boolean;
};
type Preview = { rows: Line[]; stamp: string };
const all = [0, 1, 2, 3, 4, 5, 6];
const digits = (s: string) =>
  s.replace(/[۰-۹٠-٩]/g, (x) => String(x.charCodeAt(0) % 16)).replace(/[٬,\s]/g, "");
function Amount({
  label,
  name,
  value,
  change,
}: {
  label: string;
  name: string;
  value: string;
  change: (v: string) => void;
}) {
  return (
    <label>
      {label}
      <input
        type="text"
        inputMode="numeric"
        name={name}
        dir="ltr"
        value={value}
        onChange={(e) => {
          const s = digits(e.target.value);
          if (/^\d{0,11}$/.test(s)) change(s);
        }}
        placeholder="۰"
      />
      {value && (
        <small>
          {fa(+value)} {name === "percent" ? "درصد" : "تومان"}
        </small>
      )}
    </label>
  );
}
export default function Pricing({ data, unit, run, read, search }: Panel) {
  const { stays, today } = data;
  const initial = unit ? stays.find((s) => s.id === unit) : stays[0];
  const [manual, tab] = useState(false),
    [primary, choose] = useState(initial?.id || ""),
    [ids, pick] = useState(initial ? [initial.id] : []);
  const [month, go] = useState(first(today)),
    [dates, select] = useState<string[]>([]),
    [anchor, begin] = useState(""),
    [multi, toggle] = useState(false),
    [week, filter] = useState(all);
  const [mode, act] = useState("fixed"),
    [amount, enter] = useState(""),
    [min, floor] = useState(""),
    [max, ceil] = useState(""),
    [keep, protect] = useState(false);
  const [preview, show] = useState<Preview>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [saved, report] = useState("");
  const previewRef = useRef<HTMLDivElement>(null);
  if (!initial)
    return (
      <section className="panel stack">
        <p>{unit ? "این ملک در فهرست اقامتگاه‌های شما نیست." : "ابتدا یک اقامتگاه ثبت کنید."}</p>
        <a className="link" href={unit ? "/pricing" : "/properties/new"}>
          {unit ? "همه اقامتگاه‌ها" : "ثبت اقامتگاه"}
        </a>
      </section>
    );
  const stay = stays.find((s) => s.id === primary) || initial;
  const next = first(shift(month, 31)),
    days = period(month, shift(next, -1)),
    end = horizon(today);
  const valid = (d: string) => d >= today && d < end;
  const selected = dates.filter((d) => week.includes(weekday(d)));
  const units = stays.filter((s) => ids.includes(s.id));
  const visible = stays.filter(
    (s) => matchesList(search,s.title,s.city,s.id),
  );
  const single = units.length === 1 ? units[0] : null;
  const reset = mode === "reset",
    pct = mode.startsWith("percent"),
    count = ids.length * selected.length;
  const amountValid = reset || (+amount > 0 && +amount <= (pct ? (mode.endsWith("-") ? 99 : 1000) : 1e10));
  const problem =
    ids.length > 100 || count > 2048
      ? "در هر نوبت تا ۱۰۰ ملک و ۲٬۰۴۸ ترکیب ملک و شب انتخاب کنید."
      : !reset && ((min && +min < 1) || (max && +max > 1e10) || +(min || 1) > +(max || 1e10))
        ? "کف و سقف قیمت را بررسی کنید."
        : !amountValid && amount
          ? "مبلغ یا درصد خارج از محدوده است."
          : "";
  const payload = {
    stayIds: ids,
    nights: selected,
    mode: reset || mode === "fixed" ? mode : mode.slice(0, -1),
    value: reset ? null : +amount * (mode.endsWith("-") ? -1 : 1),
    minToman: reset || !min ? null : +min,
    maxToman: reset || !max ? null : +max,
    keepDaily: !reset && keep,
  };
  const prices = single
    ? selected.map((d) => quote(data, single, d, shift(d, 1))).sort((a, b) => a - b)
    : [];
  const mid = Math.floor(prices.length / 2);
  const suggestion = prices.length ? Math.round((prices[mid] + prices[prices.length - 1 - mid]) / 20) : 0;
  function clear() {
    show(undefined);
    report("");
    fail("");
  }
  function set(list: string[], start = "") {
    select(list.sort());
    begin(start);
    clear();
  }
  function pickDate(d: string) {
    if (multi) return set(dates.includes(d) ? dates.filter((x) => x !== d) : [...dates, d]);
    if (!anchor) return set([d], d);
    set(anchor < d ? period(anchor, d) : period(d, anchor));
  }
  async function review() {
    wait(true);
    clear();
    try {
      const result = await read<Preview>("host/pricing/preview", payload, "PUT");
      show(result);
      requestAnimationFrame(() => previewRef.current?.scrollIntoView({ block: "start" }));
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function apply() {
    if (!preview || busy) return;
    wait(true);
    fail("");
    const ok = await run("host/pricing", { ...payload, stamp: preview.stamp }, "PUT", undefined, fail);
    if (ok) {
      const changes = preview.rows.filter((r) => r.result === "change");
      set([]);
      enter("");
      report(
        "قیمت " +
          fa(changes.length) +
          " شب در " +
          fa(new Set(changes.map((r) => r.stayId)).size) +
          " اقامتگاه به‌روزرسانی شد.",
      );
    }
    show(undefined);
    wait(false);
  }
  return (
    <div dir="rtl" className="bp stack">
      <div className="bp-tabs">
        {["قیمت‌گذاری گروهی", "روزانه و مناسبتی"].map((t, i) => (
          <button
            key={i}
            disabled={busy}
            aria-pressed={manual === !!i}
            onClick={() => {
              tab(!!i);
              clear();
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {manual ? (
        <>
          <label>
            اقامتگاه برای قیمت‌گذاری
            <select value={stay.id} onChange={(e) => choose(e.target.value)}>
              {stays.map((s, i) => (
                <option key={s.id} value={s.id}>
                  {fa(i + 1)}. {s.title} · {s.city}
                </option>
              ))}
            </select>
          </label>
          <Rates key={stay.id} stay={stay} data={data} run={run} />
        </>
      ) : (
        <>
          {saved && (
            <p className="bp-success" role="status">
              <Check />
              {saved}
            </p>
          )}
          <fieldset disabled={busy} className="bp-layout" onChange={clear}>
            <section className="panel bp-properties">
              <div className="bp-head">
                <h3>
                  <House />
                  اقامتگاه‌ها
                </h3>
                <b>{fa(ids.length)} انتخاب</b>
              </div>
              <div className="bp-actions">
                <button
                  onClick={() => {
                    pick([...new Set([...ids,...visible.map((s) => s.id)])]);
                    clear();
                  }}
                >
                  انتخاب همه
                </button>
                <button
                  onClick={() => {
                    pick([]);
                    clear();
                  }}
                >
                  پاک کردن
                </button>
              </div>
              <div className="bp-choices">
                {visible.map((s) => (
                  <label key={s.id} className={ids.includes(s.id) ? "on" : ""}>
                    <input
                      type="checkbox"
                      name="unit"
                      value={s.id}
                      checked={ids.includes(s.id)}
                      onChange={() =>
                        pick(ids.includes(s.id) ? ids.filter((x) => x !== s.id) : [...ids, s.id])
                      }
                    />
                    <span>
                      {s.title}
                      <small>
                        {s.city} · پایه {money(s.rateIrr)}
                      </small>
                    </span>
                  </label>
                ))}
              </div>
              {single && <a href={"/calendar?unit=" + single.id}>تقویم ظرفیت و مسدودی</a>}
            </section>
            <section className="panel bp-calendar">
              <div className="bp-head">
                <h3>
                  <CalendarDays />
                  {monthName.format(new Date(month))}
                </h3>
                <div className="bp-actions">
                  <button
                    aria-label="ماه قبل"
                    disabled={month <= today}
                    onClick={() => go(first(shift(month, -1)))}
                  >
                    <ChevronRight />
                  </button>
                  <button onClick={() => go(first(today))}>امروز</button>
                  <button aria-label="ماه بعد" disabled={next >= end} onClick={() => go(next)}>
                    <ChevronLeft />
                  </button>
                </div>
              </div>
              <div className="bp-actions">
                {["بازه", "پراکنده"].map((x, i) => (
                  <button
                    key={x}
                    aria-pressed={multi === !!i}
                    onClick={() => {
                      toggle(!!i);
                      begin("");
                    }}
                  >
                    {x}
                  </button>
                ))}
                <button onClick={() => set(days.filter(valid))}>کل ماه</button>
                <button onClick={() => set([])}>حذف انتخاب</button>
              </div>
              <small>
                {multi
                  ? "شب‌های دلخواه را انتخاب کنید."
                  : "شب اول و آخر را انتخاب کنید. هر دو شب در بازه حساب می‌شوند."}
              </small>
              <div className="bp-grid">
                {weekdays.map((w) => (
                  <strong key={w} title={w}>
                    {w[0]}
                  </strong>
                ))}
                {Array.from({ length: weekday(month) }, (_, i) => (
                  <span key={i} />
                ))}
                {days.map((d) => (
                  <button
                    key={d}
                    data-day={d}
                    aria-label={date(d)}
                    disabled={!valid(d)}
                    aria-current={d === today ? "date" : undefined}
                    aria-pressed={selected.includes(d)}
                    className={dates.includes(d) && !selected.includes(d) ? "filtered" : ""}
                    onClick={() => pickDate(d)}
                  >
                    {fa(num(d))}
                  </button>
                ))}
              </div>
              <div className="bp-actions">
                <b>روزهای هفته</b>
                <button
                  aria-pressed={week.length === 7}
                  onClick={() => {
                    filter(all);
                    clear();
                  }}
                >
                  همه روزها
                </button>
                <button
                  aria-pressed={week.length === 2 && week.includes(5) && week.includes(6)}
                  onClick={() => {
                    filter([5, 6]);
                    clear();
                  }}
                >
                  پنجشنبه و جمعه
                </button>
              </div>
              <div className="bp-week">
                {weekdays.map((w, i) => (
                  <button
                    key={w}
                    aria-pressed={week.includes(i)}
                    onClick={() => {
                      filter(week.includes(i) ? week.filter((x) => x !== i) : [...week, i]);
                      clear();
                    }}
                  >
                    {w}
                  </button>
                ))}
              </div>
              <div className="bp-info">
                {selected.length
                  ? fa(selected.length) +
                    " شب · " +
                    date(selected[0]) +
                    (selected.length > 1 ? " تا " + date(selected[selected.length - 1]) : "")
                  : dates.length
                    ? "با این فیلتر شبی باقی نمانده است."
                    : "هنوز شبی انتخاب نشده است."}
              </div>
            </section>
            <section className="panel bp-settings">
              <h3>
                <SlidersHorizontal />
                تنظیم نرخ
              </h3>
              <label>
                نوع تغییر
                <select
                  name="mode"
                  value={mode}
                  onChange={(e) => {
                    act(e.target.value);
                    enter("");
                  }}
                >
                  <option value="fixed">مبلغ ثابت برای هر شب</option>
                  <option value="percent+">افزایش درصدی</option>
                  <option value="percent-">کاهش درصدی</option>
                  <option value="amount+">افزایش مبلغ</option>
                  <option value="amount-">کاهش مبلغ</option>
                  <option value="reset">حذف نرخ روزانه</option>
                </select>
              </label>
              {reset ? (
                <p>نرخ روزانه حذف می‌شود و نرخ مناسبتی یا پایه جای آن را می‌گیرد.</p>
              ) : (
                <>
                  <Amount
                    name={pct ? "percent" : "amount"}
                    label={pct ? "درصد تغییر (عدد صحیح)" : "مبلغ هر شب به تومان"}
                    value={amount}
                    change={enter}
                  />
                  {mode === "fixed" && !!suggestion && (
                    <div className="bp-tip">
                      <small>پیشنهاد بر اساس میانه نرخ فعلی شب‌های انتخابی این ملک</small>
                      <button
                        onClick={() => {
                          enter(String(suggestion));
                          clear();
                        }}
                      >
                        استفاده از {money(suggestion)}
                      </button>
                    </div>
                  )}
                  {mode !== "fixed" && (
                    <small>تغییر بر نرخ فعلی هر شب اعمال و به نزدیک‌ترین تومان گرد می‌شود.</small>
                  )}
                  <div className="bp-pair">
                    <Amount name="min" label="کف (تومان)" value={min} change={floor} />
                    <Amount name="max" label="سقف (تومان)" value={max} change={ceil} />
                  </div>
                  <label className="bp-check">
                    <input type="checkbox" checked={keep} onChange={(e) => protect(e.target.checked)} />
                    حفظ نرخ‌های روزانه قبلی
                  </label>
                </>
              )}
              <small>شب‌های مسدود و رزروشده تغییر نمی‌کنند. نرخ روزانه بر نرخ مناسبتی اولویت دارد.</small>
              {problem && <p role="alert">{problem}</p>}
              <button
                className="primary bp-review"
                disabled={!count || !amountValid || !!problem || busy}
                onClick={review}
              >
                <Eye />
                پیش‌نمایش تغییرات
              </button>
              {error && <p role="alert">{error}</p>}
            </section>
          </fieldset>
          {preview && (
            <div ref={previewRef} className="bp-preview">
              <Review
                key={preview.stamp}
                data={data}
                preview={preview}
                apply={apply}
                busy={busy}
                cancel={clear}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Review({
  data,
  preview,
  apply,
  busy,
  cancel,
}: {
  data: Workspace;
  preview: Preview;
  apply: () => void;
  busy: boolean;
  cancel: () => void;
}) {
  const [page, go] = useState(0),
    [filter, set] = useState("");
  const [query,searchRows]=useState("");
  const names = new Map(data.stays.map((s, i) => [s.id, fa(i + 1) + ". " + s.title + " · " + s.city]));
  const rows = preview.rows,
    changes = rows.filter((r) => r.result === "change"),
    visible = rows.filter((r) => (!filter || r.result === filter)&&matchesList(query,names.get(r.stayId),r.night,date(r.night)));
  const pages = Math.max(1, Math.ceil(visible.length / 12));
  return (
    <section className="panel stack">
      <div className="bp-head">
        <h3>
          <Layers />
          پیش‌نمایش قیمت‌ها
        </h3>
        <ListSearch value={query} onChange={v=>{go(0);searchRows(v)}} label="نام ویلا، شهر یا تاریخ شب"/>
        <select
          aria-label="فیلتر نتیجه"
          value={filter}
          onChange={(e) => {
            set(e.target.value);
            go(0);
          }}
        >
          <option value="">همه نتایج</option>
          {Object.entries(results).map(([v, t]) => (
            <option key={v} value={v}>
              {t} ({fa(rows.filter((r) => r.result === v).length)})
            </option>
          ))}
        </select>
      </div>
      <div className="bp-info">
        {fa(changes.length)} تغییر · {fa(rows.length - changes.length)} بدون تغییر ·{" "}
        {fa(rows.filter((r) => r.limited).length)} مورد با اعمال کف یا سقف
      </div>
      <div className="bp-scroll">
        <table>
          <thead>
            <tr>
              {["اقامتگاه", "شب", "نرخ فعلی", "مبلغ فعلی", "مبلغ جدید", "نتیجه"].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.slice(page * 12, page * 12 + 12).map((r) => (
              <tr key={r.stayId + r.night}>
                <td>{names.get(r.stayId)}</td>
                <td>{date(r.night)}</td>
                <td>{sources[r.source]}</td>
                <td>{money(r.before)}</td>
                <td>
                  <b>{money(r.after)}</b>
                </td>
                <td>
                  {results[r.result]}
                  {r.limited && " · محدود شده"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length && <p>موردی برای این فیلتر نیست.</p>}
      </div>
      {pages > 1 && (
        <div className="bp-actions">
          <button disabled={!page} onClick={() => go(page - 1)}>
            قبلی
          </button>
          {fa(page + 1)} از {fa(pages)}
          <button disabled={page + 1 >= pages} onClick={() => go(page + 1)}>
            بعدی
          </button>
        </div>
      )}
      <div className="bp-head">
        <small>تأیید، همه تغییرات پیش‌نمایش را در تمام صفحات و فیلترها ثبت می‌کند.</small>
        <div className="bp-actions">
          <button disabled={busy} onClick={cancel}>
            انصراف
          </button>
          <button disabled={busy || !changes.length} className="primary bp-apply" onClick={apply}>
            <Check />
            {busy ? "در حال ثبت…" : "تأیید و ثبت " + fa(changes.length) + " تغییر"}
          </button>
        </div>
      </div>
    </section>
  );
}
