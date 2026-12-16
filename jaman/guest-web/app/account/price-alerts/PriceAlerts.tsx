"use client";
import { useEffect, useRef, useState } from "react";
import {
  BellRing,
  TrendingDown,
  Pause,
  Play,
  Trash2,
  RefreshCw,
  History,
  CheckCircle2,
  ChevronLeft,
  Settings2,
} from "lucide-react";
import { digits, fa, date, money, nights, type Stay } from "../../../../../Shared/stays";
import type { Props } from "../../../../../Web/ui";
import "./alerts.css";
type Alert = {
  id: string;
  stayId: string;
  title: string;
  arrival: string;
  departure: string;
  guests: number;
  discountCode: string | null;
  initialIrr: number;
  targetIrr: number | null;
  lowestNotifiedIrr: number;
  currentIrr: number | null;
  status: string;
  checkedUtc: string;
  revision: number;
};
type EventRow = { kind: string; atUtc: string; amountIrr: number | null; revision: number };
type Read = Props["read"];
const path = "guest/price-alerts",
  link = "/account/price-alerts";
const labels: Record<string, string> = {
  active: "فعال",
  paused: "متوقف",
  expired: "پایان‌یافته",
  created: "ایجاد هشدار",
  target: "تغییر مبلغ هدف",
  pause: "توقف هشدار",
  resume: "فعال‌سازی دوباره",
  notified: "ارسال اعلان کاهش قیمت",
  unavailable: "قیمت در دسترس نبود",
  price: "تغییر قیمت",
};
const stamp = (time: string) =>
  new Date(time.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "medium",
    timeStyle: "short",
  });
function Target({
  initial,
  target,
  busy,
  save,
}: {
  initial: number;
  target?: number | null;
  busy: boolean;
  save: (value: number | null) => void;
}) {
  const [specific, choose] = useState(!!target),
    [value, type] = useState(target ? String(target / 10) : "");
  const irr = Number(value) * 10,
    invalid = specific && (!Number.isSafeInteger(irr) || irr <= 0 || irr >= initial);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!invalid && !busy) save(specific ? irr : null);
      }}
    >
      <div className="pa-choice">
        <button type="button" aria-pressed={!specific} onClick={() => choose(false)}>
          هر کاهش قیمت
        </button>
        <button type="button" aria-pressed={specific} onClick={() => choose(true)}>
          مبلغ دلخواه
        </button>
      </div>
      {specific && (
        <label>
          حداکثر قیمت کل سفر به تومان
          <input
            inputMode="numeric"
            name="target"
            autoComplete="off"
            placeholder={"کمتر از " + money(initial)}
            value={value}
            onChange={(e) => {
              const s = digits(e.target.value).replace(/[,،٬\s]/g, "");
              if (/^\d{0,13}$/.test(s)) type(s);
            }}
          />
          <small>
            {invalid ? "مبلغی مثبت و کمتر از قیمت اولیه بنویسید." : "اعلان در " + money(irr) + " یا کمتر"}
          </small>
        </label>
      )}
      <button className="primary" disabled={busy || invalid}>
        {busy ? "در حال ذخیره…" : target === undefined ? "فعال‌سازی هشدار" : "ذخیره تغییرات"}
      </button>
    </form>
  );
}
export function WatchPrice({
  stay,
  arrival,
  departure,
  guests,
  total,
  code,
  read,
}: {
  stay: Stay;
  arrival: string;
  departure: string;
  guests: number;
  total?: number;
  code?: string | null;
  read: Read;
}) {
  const [open, toggle] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [saved, done] = useState(false);
  async function create(targetIrr: number | null) {
    wait(true);
    fail("");
    try {
      await read(
        path,
        {
          action: "create",
          trip: {
            stayId: stay.id,
            version: stay.version,
            arrival,
            departure,
            guests,
            expectedIrr: total,
            discountCode: code,
          },
          targetIrr,
        },
        "PUT",
      );
      done(true);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="pa pa-create">
      {saved ? (
        <strong role="status">
          <CheckCircle2 />
          هشدار این سفر فعال شد.
        </strong>
      ) : (
        <button className="pa-trigger" aria-expanded={open} onClick={() => toggle(!open)}>
          <BellRing />
          هشدار کاهش قیمت
          <ChevronLeft />
        </button>
      )}
      {open &&
        !saved &&
        (total ? (
          <>
            <p>
              قیمت کل {fa(nights(arrival, departure))} شب برای {fa(guests)} نفر · <b>{money(total)}</b>
            </p>
            <small>
              کاهش قیمت را در اعلان‌های جامان به شما خبر می‌دهیم.{" "}
              {code ? "کد تخفیف اعمال‌شده نیز برای این هشدار ذخیره می‌شود." : ""}
            </small>
            <Target initial={total} busy={busy} save={create} />
            {error && <p role="alert">{error}</p>}
          </>
        ) : (
          <small>
            برای فعال‌سازی، تاریخ ورود و خروج و تعداد مهمان‌ها را انتخاب کنید تا قیمت قابل رزرو نمایش داده
            شود.
          </small>
        ))}
      <a href={link}>مدیریت هشدارها</a>
    </section>
  );
}
function Events({ id, read }: { id: string; read: Read }) {
  const [rows, set] = useState<EventRow[]>(),
    [error, fail] = useState("");
  const reader = useRef(read);
  useEffect(() => {
    let live = true;
    reader
      .current<EventRow[]>(path + "?history=" + id)
      .then((x) => {
        if (live) set(x);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [id]);
  return (
    <div className="pa-events">
      <b>تاریخچه هشدار</b>
      {error ? (
        <p role="alert">{error}</p>
      ) : !rows ? (
        "دریافت تاریخچه…"
      ) : (
        rows.map((e) => (
          <div key={e.revision}>
            <span>
              {labels[e.kind]}
              <small>{stamp(e.atUtc)}</small>
            </span>
            <b>{e.amountIrr == null ? "—" : money(e.amountIrr)}</b>
          </div>
        ))
      )}
    </div>
  );
}
function Card({
  item: a,
  guest,
  read,
  refresh,
}: {
  item: Alert;
  guest: string;
  read: Read;
  refresh: () => void;
}) {
  const [mode, show] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [notice, tell] = useState("");
  const active = a.status === "active",
    expired = a.status === "expired",
    drop = a.currentIrr == null ? 0 : a.initialIrr - a.currentIrr;
  const href =
    "/properties/" +
    a.stayId +
    "?arrival=" +
    a.arrival +
    "&departure=" +
    a.departure +
    "&guests=" +
    a.guests;
  async function change(action: string, targetIrr?: number | null) {
    if (busy) return;
    wait(true);
    fail("");
    tell("");
    try {
      await read(path, { action, id: a.id, revision: a.revision, targetIrr }, "PUT");
      show("");
      tell(action === "check" ? "قیمت بررسی شد." : "تغییرات ذخیره شد.");
      refresh();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <article className="pa-card">
      <div className="pa-row">
        <h3>{a.title}</h3>
        <span className={"pa-status " + a.status}>{labels[a.status]}</span>
      </div>
      <p>
        {date(a.arrival)} تا {date(a.departure)} · {fa(nights(a.arrival, a.departure))} شب · {fa(a.guests)}{" "}
        نفر
      </p>
      <div className="pa-numbers">
        <span>
          قیمت اولیه<b>{money(a.initialIrr)}</b>
          <meter
            aria-label="قیمت اولیه به ریال"
            min={0}
            max={Math.max(a.initialIrr, a.currentIrr ?? 0)}
            value={a.initialIrr}
          />
        </span>
        <span>
          آخرین قیمت کل<b>{a.currentIrr == null ? "ناموجود" : money(a.currentIrr)}</b>
          {a.currentIrr != null && (
            <meter
              aria-label="آخرین قیمت به ریال"
              min={0}
              max={Math.max(a.initialIrr, a.currentIrr)}
              value={a.currentIrr}
            />
          )}
        </span>
      </div>
      {drop > 0 && (
        <strong className="pa-drop">
          <TrendingDown />
          {money(drop)} کاهش نسبت به ابتدا
        </strong>
      )}
      {a.currentIrr == null && (
        <small>
          ظرفیت، شرایط رزرو یا اعتبار تخفیف را بررسی کنید. برای قیمت ناموجود اعلانی ارسال نمی‌شود.
        </small>
      )}
      <p className="pa-condition">
        شرط اعلان · {a.targetIrr ? money(a.targetIrr) + " یا کمتر" : "هر کاهش قیمت"}
        {a.discountCode && " · با کد تخفیف"}
      </p>
      {a.lowestNotifiedIrr < a.initialIrr && (
        <small>آخرین مبلغ اعلام‌شده · {money(a.lowestNotifiedIrr)}</small>
      )}
      <small>آخرین بررسی به وقت تهران · {stamp(a.checkedUtc)}</small>
      <div className="pa-actions">
        {!expired && (
          <>
            <a
              className="primary"
              href={href}
              onClick={(e) => {
                try {
                  const k = ["jaman.discount", guest, a.stayId, a.arrival, a.departure, a.guests].join("/");
                  if (a.discountCode) sessionStorage.setItem(k, a.discountCode);
                  else sessionStorage.removeItem(k);
                } catch {
                  e.preventDefault();
                  fail("ذخیره تنظیمات سفر در مرورگر ممکن نشد.");
                }
              }}
            >
              مشاهده اقامتگاه
            </a>
            {active && (
              <button disabled={busy} onClick={() => change("check")}>
                <RefreshCw />
                بررسی قیمت
              </button>
            )}
            <button disabled={busy} onClick={() => change(active ? "pause" : "resume")}>
              {active ? (
                <>
                  <Pause />
                  توقف
                </>
              ) : (
                <>
                  <Play />
                  فعال‌سازی مجدد
                </>
              )}
            </button>
            <button
              disabled={busy}
              aria-expanded={mode === "edit"}
              onClick={() => show(mode === "edit" ? "" : "edit")}
            >
              <Settings2 />
              ویرایش هدف
            </button>
          </>
        )}
        <button
          aria-expanded={mode === "history"}
          onClick={() => show(mode === "history" ? "" : "history")}
        >
          <History />
          تاریخچه
        </button>
        <button className="pa-delete" disabled={busy} onClick={() => show("delete")}>
          <Trash2 />
          حذف
        </button>
      </div>
      {mode === "history" && <Events id={a.id} read={read} key={a.revision} />}
      {mode === "edit" && (
        <Target initial={a.initialIrr} target={a.targetIrr} busy={busy} save={(v) => change("target", v)} />
      )}
      {mode === "delete" && (
        <div className="pa-row">
          <p>هشدار و تاریخچه آن حذف شوند؟</p>
          <button disabled={busy} className="pa-delete" onClick={() => change("delete")}>
            تأیید حذف
          </button>
          <button onClick={() => show("")}>انصراف</button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <small role="status">{notice}</small>}
    </article>
  );
}
export default function PriceAlerts({ read, guest }: { read: Read; guest: string }) {
  const [items, set] = useState<Alert[]>(),
    [error, fail] = useState(""),
    [tick, reload] = useState(0),
    [filter, pick] = useState("");
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  const refresh = () => reload((t) => t + 1);
  useEffect(() => {
    let live = true;
    fail("");
    reader
      .current<Alert[]>(path)
      .then((data) => {
        if (live) set(data);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [tick]);
  useEffect(() => {
    const update = () => {
      if (!document.hidden) refresh();
    };
    const timer = setInterval(update, 60000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const list = items?.filter((x) => !filter || x.status === filter);
  return (
    <section className="pa pa-page">
      <div className="pa-intro">
        <BellRing />
        <div>
          <h3>قیمت کل سفر را دنبال کنید</h3>
          <p>
            قیمت تا روز ورود، حدود هر ۵ دقیقه بررسی می‌شود. بعد از هر اعلان، فقط مبلغ پایین‌تر از آخرین قیمت
            اعلام‌شده را خبر می‌دهیم.
          </p>
          <small>هشدار ظرفیت یا قیمت را تضمین نمی‌کند. قیمت نهایی را هنگام رزرو بررسی کنید.</small>
        </div>
        <a href="/account/notifications">اعلان‌های من</a>
      </div>
      <div className="pa-row">
        <div className="pa-actions">
          {["", "active", "paused", "expired"].map((s) => (
            <button key={s} aria-pressed={filter === s} onClick={() => pick(s)}>
              {labels[s] || "همه"} {items && fa(items.filter((i) => !s || i.status === s).length)}
            </button>
          ))}
        </div>
        <button onClick={refresh}>
          <RefreshCw />
          تازه‌سازی
        </button>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !list ? (
        <p>دریافت هشدارها…</p>
      ) : list.length ? (
        <div className="pa-grid">
          {list.map((a) => (
            <Card key={a.id} item={a} guest={guest} read={read} refresh={refresh} />
          ))}
        </div>
      ) : (
        <div className="pa-empty">
          <TrendingDown />
          <h3>{items?.length ? "در این بخش هشداری ندارید." : "هنوز هشداری ثبت نکرده‌اید."}</h3>
          <p>در صفحه اقامتگاه، تاریخ و تعداد مهمان‌ها را انتخاب کنید و «هشدار کاهش قیمت» را بزنید.</p>
          <a className="primary" href="/search">
            جستجوی اقامتگاه
          </a>
        </div>
      )}
    </section>
  );
}
