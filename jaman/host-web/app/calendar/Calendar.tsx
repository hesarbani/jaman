"use client";
import { useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  House,
  Users,
  LockKeyhole,
  CalendarCheck,
  CalendarClock,
  CalendarPlus,
  X,
} from "lucide-react";
import { Badge, type Props } from "../../../../Web/ui";
import { date, fa, money, nights, quote, shift, type Stay } from "../../../../Shared/stays";
import "./calendar.css";

type Panel = Pick<Props, "data" | "run">;
import { monthName, num, first, weekday, period, weekdays, horizon } from "./dates";
const actions = {
  block: "مسدود کردن",
  open: "رفع مسدودی",
  capacity: "تعیین ظرفیت",
  default: "ظرفیت پیش‌فرض",
  reset: "حذف همه محدودیت‌ها",
};
type Action = keyof typeof actions;
const states = { free: "آزاد", blocked: "مسدود", confirmed: "قطعی", requested: "در انتظار" };
export default function Calendar({ data, run, unit }: Panel & { unit: string }) {
  const stay = unit ? data.stays.find((s) => s.id === unit) : data.stays[0];
  if (!stay)
    return (
      <section className="panel stack">
        <p>{unit ? "این اقامتگاه در فهرست شما نیست." : "برای مدیریت تقویم، ابتدا اقامتگاه ثبت کنید."}</p>
        <a className="link" href={unit ? "/calendar" : "/properties/new"}>
          {unit ? "تقویم اقامتگاه‌ها" : "ثبت اقامتگاه"}
        </a>
      </section>
    );
  return <OwnerMonth key={stay.id} stay={stay} data={data} run={run} />;
}
function OwnerMonth({ data, run, stay }: Panel & { stay: Stay }) {
  const { today } = data;
  const end = horizon(today);
  const [month, go] = useState(first(today)),
    [selection, select] = useState<string[]>([]),
    [range, toggle] = useState(true),
    [anchor, begin] = useState(""),
    [action, act] = useState<Action>("block"),
    [reason, note] = useState(""),
    [cap, limit] = useState(String(stay.capacity)),
    [busy, wait] = useState(false),
    [message, report] = useState(""),
    [error, fail] = useState("");
  const next = first(shift(month, 31)),
    days = period(month, shift(next, -1));
  const rules = new Map(
    (data.nightLimits || []).filter((r) => r.stayId === stay.id).map((r) => [r.night, r]),
  );
  const bookings = data.bookings.filter(
    (b) => b.stayId === stay.id && ["confirmed", "requested"].includes(b.status),
  );
  const reserved = (d: string) => bookings.find((b) => b.arrival <= d && d < b.departure);
  const status = (d: string) =>
    reserved(d)?.status === "confirmed"
      ? "confirmed"
      : reserved(d)
        ? "requested"
        : rules.get(d)?.blockReason
          ? "blocked"
          : "free";
  const capacity = (d: string) => Math.min(stay.capacity, rules.get(d)?.capacity ?? stay.capacity);
  const valid = (d: string) => d >= today && d < end;
  const groups: { start: string; last: string; reason?: string | null; capacity?: number | null }[] = [];
  for (const d of [...rules.keys()].filter(valid).sort()) {
    const rule = rules.get(d)!;
    const tail = groups.at(-1);
    if (
      tail &&
      shift(tail.last, 1) === d &&
      tail.reason === rule.blockReason &&
      tail.capacity === rule.capacity
    )
      tail.last = d;
    else groups.push({ start: d, last: d, reason: rule.blockReason, capacity: rule.capacity });
  }
  const visible = days.filter(valid),
    editable = visible.filter((d) => !reserved(d));
  const conflicts = selection.filter(reserved),
    blocked = selection.filter((d) => rules.get(d)?.blockReason);
  const single = selection.length === 1 ? selection[0] : null;
  const changed = selection.filter((d) => {
    const r = rules.get(d);
    return action === "block"
      ? reason.trim() !== r?.blockReason
      : action === "open"
        ? !!r?.blockReason
        : action === "capacity"
          ? Number(cap) !== r?.capacity
          : action === "default"
            ? r?.capacity != null
            : !!r;
  });
  function set(list: string[], start = "") {
    select([...new Set(list)].sort());
    begin(start);
    report("");
    fail("");
  }
  function pick(d: string) {
    if (!range) return set(selection.includes(d) ? selection.filter((x) => x !== d) : [...selection, d]);
    if (!anchor) return set([d], d);
    set(anchor < d ? period(anchor, d) : period(d, anchor));
  }
  const ready =
    changed.length > 0 &&
    !conflicts.length &&
    !busy &&
    (action !== "block" || !!reason.trim()) &&
    (action !== "capacity" || (Number.isInteger(+cap) && +cap >= 1 && +cap <= stay.capacity));
  async function save() {
    if (!ready) return;
    wait(true);
    fail("");
    report("");
    const ok = await run(
      "host/calendar",
      {
        stayId: stay.id,
        version: stay.version,
        days: selection.map((night) => ({ night, revision: rules.get(night)?.revision ?? null })),
        action,
        reason: action === "block" ? reason.trim() : null,
        capacity: action === "capacity" ? Number(cap) : null,
      },
      "PUT",
      undefined,
      fail,
    );
    wait(false);
    if (ok) {
      set([]);
      note("");
      report("تغییرات " + fa(changed.length) + " شب ذخیره شد.");
    }
  }
  return (
    <div className="hc stack" dir="rtl">
      <section className="panel hc-top">
        <span className="hc-icon">
          <House />
        </span>
        <label>
          انتخاب اقامتگاه
          <select
            aria-label="انتخاب اقامتگاه"
            value={stay.id}
            disabled={busy}
            onChange={(e) => location.assign("/calendar?unit=" + e.target.value)}
          >
            {data.stays.map((s, i) => (
              <option key={s.id} value={s.id}>
                {fa(i + 1)}. {s.title} · {s.city}
              </option>
            ))}
          </select>
        </label>
        <Badge status={stay.status} />
        <span>
          <Users /> حداکثر {fa(stay.capacity)} نفر
        </span>
        <a href={"/pricing?unit=" + stay.id}>مدیریت قیمت‌ها</a>
        <a href={"/properties/" + stay.id + "/edit?step=3"}>ویرایش ظرفیت کل</a>
      </section>
      {stay.status !== "published" && <p role="status">تا انتشار آگهی، شب‌های آزاد هم قابل رزرو نیستند.</p>}
      <div className="hc-stats">
        {(
          [
            ["free", CalendarPlus],
            ["confirmed", CalendarCheck],
            ["requested", CalendarClock],
            ["blocked", LockKeyhole],
          ] as const
        ).map(([key, Icon]) => (
          <div key={key} className={"panel " + key}>
            <i>
              <Icon />
            </i>
            <div>
              <small>{states[key]}</small>
              <b>{fa(visible.filter((d) => status(d) === key).length)} شب</b>
            </div>
          </div>
        ))}
      </div>
      <div className="hc-layout">
        <section className="panel hc-month">
          <div className="hc-line">
            <h3>
              <CalendarDays />
              {monthName.format(new Date(month))}
            </h3>
            <div>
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
          <div className="hc-line hc-tools">
            <div>
              {["بازه", "تکی و پراکنده"].map((label, i) => (
                <button
                  key={i}
                  aria-pressed={range === !i}
                  onClick={() => {
                    toggle(!i);
                    begin("");
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div>
              {["کل ماه", "پنجشنبه و جمعه", "مسدودها"].map((label, i) => (
                <button
                  key={label}
                  disabled={busy}
                  onClick={() =>
                    set(
                      editable.filter(
                        (d) => !i || (i === 1 ? weekday(d) >= 5 : !!rules.get(d)?.blockReason),
                      ),
                    )
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <small>
            {range
              ? "شب اول و آخر را انتخاب کنید. هر دو شب در بازه حساب می‌شوند."
              : "هر شب را برای انتخاب یا حذف آن لمس کنید."}{" "}
            میان‌برهای ماه، رزروها را کنار می‌گذارند.
          </small>
          <div className="hc-grid">
            {weekdays.map((w) => (
              <strong key={w}>
                <span>{w}</span>
                <abbr title={w}>{w[0]}</abbr>
              </strong>
            ))}
            {Array.from({ length: weekday(month) }, (_, i) => (
              <span key={i} />
            ))}
            {days.map((d) => {
              const booked = reserved(d),
                state = status(d),
                price = quote(data, stay, d, shift(d, 1)),
                active = valid(d);
              const text =
                date(d) +
                "، " +
                states[state] +
                "، " +
                fa(booked?.guests ?? capacity(d)) +
                " نفر، " +
                money(price);
              return (
                <button
                  key={d}
                  data-day={d}
                  title={active ? text : date(d)}
                  aria-label={active ? text : date(d)}
                  aria-current={d === today ? "date" : undefined}
                  aria-pressed={selection.includes(d)}
                  disabled={!active || busy}
                  className={active ? state : "past"}
                  onClick={() => pick(d)}
                >
                  <b>
                    {fa(num(d))}
                    {active && <i />}
                  </b>
                  {active && (
                    <>
                      <span>{state === "free" ? fa(capacity(d)) + " نفر" : states[state]}</span>
                      <small>{state === "blocked" ? "—" : fa(price / 10)}</small>
                    </>
                  )}
                </button>
              );
            })}
          </div>
          <small>مبالغ به تومان هستند. آمار ماه از امروز به بعد محاسبه می‌شود.</small>
        </section>
        <section className="panel hc-side stack">
          <div className="hc-line">
            <h3>مدیریت شب‌ها</h3>
            <button disabled={!selection.length || busy} onClick={() => set([])}>
              <X />
              پاک کردن
            </button>
          </div>
          <div className="hc-summary">
            <b>{selection.length ? fa(selection.length) + " شب انتخاب شده" : "شبی انتخاب نشده است"}</b>
            {selection.length > 0 && (
              <small>
                {date(selection[0])}
                {!single && " تا " + date(selection[selection.length - 1])} · {fa(blocked.length)} مسدود
              </small>
            )}
            {single && (
              <>
                <span>
                  {states[status(single)]} · سقف {fa(capacity(single))} نفر
                </span>
                <span>نرخ شب ‌{money(quote(data, stay, single, shift(single, 1)))}</span>
                {rules.get(single)?.blockReason && (
                  <span>دلیل مسدودی‌ ‌{rules.get(single)?.blockReason}</span>
                )}
              </>
            )}
            {selection.length > 1 && (
              <details>
                <summary>مشاهده شب‌ها</summary>
                {selection.map((d) => (
                  <div key={d}>
                    {date(d)} · {states[status(d)]} · {fa(capacity(d))} نفر
                  </div>
                ))}
              </details>
            )}
          </div>
          {conflicts.length > 0 && (
            <div className="hc-warn stack" role="alert">
              برای {fa(conflicts.length)} شب رزرو ثبت شده است.
              {[...new Set(conflicts.map(reserved))].map(
                (b) =>
                  b && (
                    <a key={b.id} href={"/reservations/" + b.id}>
                      رزرو {date(b.arrival)} · {fa(b.guests)} نفر
                    </a>
                  ),
              )}
              <button onClick={() => set(selection.filter((d) => !reserved(d)))}>
                حذف شب‌های رزرو از انتخاب
              </button>
            </div>
          )}
          <label>
            عملیات
            <select
              name="operation"
              value={action}
              disabled={busy}
              onChange={(e) => {
                act(e.target.value as Action);
                fail("");
                report("");
              }}
            >
              {Object.entries(actions).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {action === "block" && (
            <label>
              دلیل مسدودی (خصوصی)
              <textarea
                maxLength={200}
                disabled={busy}
                value={reason}
                onChange={(e) => note(e.target.value)}
                placeholder="مثلاً تعمیرات یا استفاده شخصی"
                rows={3}
              />
            </label>
          )}
          {action === "capacity" && (
            <label>
              حداکثر مهمان در هر شب
              <select name="capacity" disabled={busy} value={cap} onChange={(e) => limit(e.target.value)}>
                {Array.from({ length: stay.capacity }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {fa(i + 1)} نفر
                  </option>
                ))}
              </select>
            </label>
          )}
          <small>
            {action === "reset"
              ? "مسدودی و ظرفیت اختصاصی هر دو حذف می‌شوند."
              : action === "block"
                ? "دلیل جدید جایگزین دلیل قبلی می‌شود. ظرفیت شب حفظ می‌شود."
                : action === "open"
                  ? "ظرفیت اختصاصی با باز شدن شب حفظ می‌شود."
                  : "تغییر ظرفیت، شب مسدود را باز نمی‌کند."}
          </small>
          <button className="primary hc-save" disabled={!ready} onClick={save}>
            {busy
              ? "در حال ذخیره…"
              : "اعمال تغییرات" + (selection.length ? " برای " + fa(changed.length) + " شب" : "")}
          </button>
          {message && <strong role="status">{message}</strong>}
          {error && (
            <div role="alert">
              {error} <button onClick={() => location.reload()}>تازه‌سازی</button>
            </div>
          )}
        </section>
      </div>
      {groups.length > 0 && (
        <section className="panel hc-list">
          <h3>محدودیت‌های ثبت‌شده در همه ماه‌ها</h3>
          <div>
            {groups.map((g) => (
              <article key={g.start}>
                <div>
                  <b>
                    {date(g.start)}
                    {g.start !== g.last && " تا " + date(g.last)}
                  </b>
                  <small>
                    {fa(nights(g.start, g.last) + 1)} شب · سقف {fa(capacity(g.start))} نفر
                  </small>
                </div>
                <span>{g.reason ? "مسدود · " + g.reason : "ظرفیت اختصاصی"}</span>
                <button
                  disabled={busy}
                  onClick={() => {
                    go(first(g.start));
                    set(period(g.start, g.last));
                    act(g.reason ? "open" : "default");
                    document.querySelector(".hc-layout")?.scrollIntoView({ block: "start" });
                  }}
                >
                  انتخاب بازه
                </button>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
