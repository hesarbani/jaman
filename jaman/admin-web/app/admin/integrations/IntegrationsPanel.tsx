"use client";
import { useEffect, useRef, useState } from "react";
import {
  Cable,
  Activity,
  KeyRound,
  Cloud,
  MessageSquare,
  MapPin,
  Bell,
  Mail,
  WalletCards,
  RefreshCw,
  ShieldCheck,
  ChevronLeft,
  Clock,
  History,
  Settings2,
  TriangleAlert,
} from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { fa } from "../../../../../Shared/stays";
import "../../../../../Web/review-panel.css";
import "./integrations.css";
type Labels = Record<string, string>;
const services: Record<string, [string, string, typeof Cloud]> = {
  sms: ["پیامک", "کد ورود و پیام‌های خدماتی", MessageSquare],
  payment: ["درگاه پرداخت", "اتصال به ارائه‌دهنده پرداخت", WalletCards],
  map: ["نقشه و مسیریابی", "موقعیت و راهنمای مسیر", MapPin],
  storage: ["فضای ذخیره‌سازی", "نگهداری تصاویر و فایل‌ها", Cloud],
  push: ["پوش موبایل", "اعلان دستگاه‌های همراه", Bell],
  email: ["ایمیل", "نامه‌ها و رسیدهای الکترونیکی", Mail],
};
const configs: Labels = {
  ready: "آماده آزمون",
  missing: "پیکربندی نشده",
  invalid: "نشانی نامعتبر",
  keyMissing: "کلید موجود نیست",
  locked: "محیط قفل است",
};
const results: Labels = {
  saved: "ثبت شد",
  ok: "اتصال موفق",
  unknown: "آزمون نشده",
  timeout: "پایان مهلت پاسخ",
  network: "خطای ارتباط",
  redirect: "تغییر مسیر مسدود شد",
  unexpected: "پاسخ غیرمنتظره",
  denied: "کلید پذیرفته نشد",
  limited: "محدودیت درخواست",
  unavailable: "سرویس در دسترس نیست",
};
const actions: Labels = {
  configure: "تنظیم پایش",
  test: "تست اتصال",
  enable: "فعال‌سازی پایش",
  disable: "توقف پایش",
  rotate: "چرخش کلید",
  monitor: "پایش دوره‌ای",
};
const explanations: Labels = {
  test: "یک درخواست بررسی سلامت با کلید جاری ارسال می‌شود.",
  enable: "پس از آزمون موفق، سرور در فاصله‌های تعیین‌شده اتصال را بررسی می‌کند.",
  disable: "بررسی دوره‌ای متوقف می‌شود. کلید و سوابق حفظ می‌شوند.",
  rotate: "کلید جایگزین روی سرور آزمایش می‌شود. فقط در صورت موفقیت، کلید فعال تغییر می‌کند.",
  configure: "زمان انتظار پاسخ و فاصله بین دو بررسی دوره‌ای را تعیین کنید.",
};
type Row = {
  service: string;
  mode: string;
  revision: number;
  enabled: boolean;
  slot: string;
  alternateReady: boolean;
  timeoutSeconds: number;
  intervalMinutes: number;
  configuration: string;
  result: string;
  failures: number;
  latencyMs?: number;
  checkedUtc?: string;
  retryUtc?: string;
  rotatedUtc?: string;
};
type Entry = {
  id: string;
  action: string;
  actorId?: string;
  result: string;
  latencyMs?: number;
  reason: string;
  revision: number;
  atUtc: string;
  slot: string;
};
type Page = { rows: Row[]; history: Entry[]; now: string };
const route = "/admin/integrations",
  api = "admin/integrations";
const instant = (v: string) => new Date(v.replace(/Z?$/, "Z"));
const stamp = (v?: string) =>
  v
    ? instant(v).toLocaleString("fa-IR", {
        timeZone: "Asia/Tehran",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";
const latency = (ms?: number) => (ms == null ? "—" : fa(ms) + " میلی‌ثانیه");
function Status({ r }: { r: Row }) {
  const ready = r.configuration === "ready";
  return (
    <span
      className={
        "rv-badge " +
        (!ready
          ? r.configuration === "invalid"
            ? "rejected"
            : ""
          : r.result === "ok"
            ? "published"
            : r.result === "unknown"
              ? "pending"
              : "rejected")
      }
    >
      {ready && r.result !== "unknown" ? results[r.result] : configs[r.configuration]}
    </span>
  );
}
function Service({ r }: { r: Row }) {
  const [title, subtitle, Icon] = services[r.service];
  return (
    <div className="int-name">
      <span className={"int-icon int-" + r.service}>
        <Icon />
      </span>
      <div>
        <h2>{title}</h2>
        <small>{subtitle}</small>
      </div>
    </div>
  );
}
export default function IntegrationsPanel({
  data,
  read,
  run,
  details,
}: Pick<Props, "data" | "read" | "run"> & { details: boolean }) {
  const params = new URLSearchParams(location.search);
  const mode = params.get("mode") === "production" ? "production" : "sandbox";
  const service = details ? params.get("service") || "sms" : "";
  const [page, set] = useState<Page>(),
    [error, fail] = useState(""),
    [tick, refresh] = useState(0),
    [filter, select] = useState(""),
    [action, choose] = useState("");
  const [saved, notice] = useState("");
  const can = (p: string) => data.me.permissions?.includes("integrations." + p);
  const path = api + "?mode=" + mode + (service ? "&service=" + encodeURIComponent(service) : "");
  useEffect(() => {
    let live = true;
    fail("");
    read<Page>(path).then(
      (r) => {
        if (live) set(r);
      },
      (e) => {
        if (live) fail(e.message);
      },
    );
    return () => {
      live = false;
    };
  }, [tick, path, data]);
  const rows = page?.rows ?? [],
    item = details ? rows[0] : undefined;
  const shown = rows.filter(
    (r) =>
      !filter ||
      (filter === "enabled"
        ? r.enabled
        : filter === "ready"
          ? r.configuration === "ready"
          : filter === "failed"
            ? !["ok", "unknown"].includes(r.result)
            : r.configuration !== "ready"),
  );
  const metrics = [
    [Cable, "کل سرویس‌ها", rows.length],
    [ShieldCheck, "اتصال موفق", rows.filter((r) => r.result === "ok").length],
    [Activity, "پایش فعال", rows.filter((r) => r.enabled).length],
    [TriangleAlert, "خطای اتصال", rows.filter((r) => !["ok", "unknown"].includes(r.result)).length],
    [Settings2, "آماده آزمون", rows.filter((r) => r.configuration === "ready").length],
  ] as const;
  const url = (env: string) =>
    route + (service ? "/details?service=" + encodeURIComponent(service) + "&" : "?") + "mode=" + env;
  const paused = item?.retryUtc && page && instant(item.retryUtc) > instant(page.now);
  const entry = page?.history.find((e) => e.id === saved);
  return (
    <div dir="rtl" className="rv int">
      <div className="rv-bar">
        <div>
          <small>مدیریت محتوایی و عملیاتی / یکپارچه‌سازی</small>
          <h1>{details ? "جزئیات اتصال و کلیدها" : "مدیریت سرویس‌های خارجی"}</h1>
        </div>
        <div className="rv-tools">
          {details && <a href={route + "?mode=" + mode}>فهرست سرویس‌ها</a>}
          <button
            onClick={() => {
              notice("");
              refresh((t) => t + 1);
            }}
          >
            <RefreshCw />
            به‌روزرسانی
          </button>
        </div>
      </div>
      <div className="rv-bar int-bar">
        <div className="rv-tools">
          <a href={url("sandbox")} className={mode === "sandbox" ? "rv-primary" : ""}>
            محیط آزمایشی
          </a>
          <a href={url("production")} className={mode === "production" ? "rv-primary" : ""}>
            محیط عملیاتی
          </a>
        </div>
        {!details && (
          <select aria-label="فیلتر وضعیت" value={filter} onChange={(e) => select(e.target.value)}>
            <option value="">همه وضعیت‌ها</option>
            <option value="ready">آماده آزمون</option>
            <option value="enabled">پایش فعال</option>
            <option value="failed">خطای اتصال</option>
            <option value="missing">نیازمند تنظیمات</option>
          </select>
        )}
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !page ? (
        <p role="status">دریافت وضعیت سرویس‌ها…</p>
      ) : !details ? (
        <>
          <div className="rv-stats">
            {metrics.map(([Icon, label, count]) => (
              <div key={label}>
                <span>
                  <Icon />
                  {label}
                </span>
                <b>{fa(count)}</b>
              </div>
            ))}
          </div>
          <div className="int-grid">
            {shown.map((r) => (
              <article key={r.service} className="rv-box int-card">
                <Service r={r} />
                <div className="rv-bar">
                  <Status r={r} />
                  <small>{r.enabled ? "پایش فعال" : "پایش خاموش"}</small>
                </div>
                <div className="int-facts">
                  <span>
                    آخرین بررسی<b>{stamp(r.checkedUtc)}</b>
                  </span>
                  <span>
                    زمان پاسخ<b>{latency(r.latencyMs)}</b>
                  </span>
                </div>
                <a href={route + "/details?service=" + r.service + "&mode=" + mode}>
                  جزئیات و تنظیمات
                  <ChevronLeft />
                </a>
              </article>
            ))}
          </div>
          {!shown.length && <p>سرویسی با این وضعیت پیدا نشد.</p>}
          <small>
            وضعیت اتصال، نتیجه آخرین درخواست سلامت است. فعال‌سازی پایش تراکنش یا پیام واقعی ایجاد نمی‌کند.
          </small>
        </>
      ) : (
        item && (
          <>
            {entry && (
              <div className="rv-box" role={["ok", "saved"].includes(entry.result) ? "status" : "alert"}>
                {actions[entry.action]} · {results[entry.result]}{" "}
                {entry.action === "rotate" && entry.result !== "ok" && "· کلید جاری حفظ شد."}
              </div>
            )}
            <section className="rv-box">
              <div className="rv-bar">
                <Service r={item} />
                <Status r={item} />
              </div>
              <div className="rv-meta">
                <span>
                  شناسه ·{" "}
                  <bdi>
                    {item.service} / {mode}
                  </bdi>
                </span>
                <span>نسخه {fa(item.revision)}</span>
                <span>آخرین آزمون · {stamp(item.checkedUtc)}</span>
                <span>زمان پاسخ · {latency(item.latencyMs)}</span>
                <span>خطاهای پیاپی · {fa(item.failures)}</span>
              </div>
              {item.configuration !== "ready" && (
                <p>
                  {item.configuration === "locked"
                    ? "محیط عملیاتی فقط در استقرار عملیاتی API در دسترس است."
                    : "برای آزمون، آدرس بررسی سلامت و کلید معتبر باید روی سرور تنظیم شوند."}
                </p>
              )}
              {paused && (
                <p role="alert">پس از خطاهای پیاپی، بررسی اتصال تا {stamp(item.retryUtc)} متوقف است.</p>
              )}
              <div className="rv-tools int-actions">
                {can("test") && (
                  <button
                    disabled={item.configuration !== "ready" || !!paused}
                    onClick={() => choose("test")}
                    className="rv-primary"
                  >
                    <Activity />
                    تست اتصال
                  </button>
                )}
                {can("manage") && (
                  <>
                    <button onClick={() => choose("configure")}>
                      <Settings2 />
                      تنظیم پایش
                    </button>
                    <button
                      disabled={!item.enabled && (item.configuration !== "ready" || !!paused)}
                      className={item.enabled ? "rv-danger" : ""}
                      onClick={() => choose(item.enabled ? "disable" : "enable")}
                    >
                      {item.enabled ? "توقف پایش" : "فعال‌سازی پایش"}
                    </button>
                  </>
                )}
              </div>
            </section>
            <div className="int-pair">
              <section className="rv-box">
                <h3>
                  <Clock />
                  پایش سلامت
                </h3>
                <dl>
                  <dt>پایش دوره‌ای</dt>
                  <dd>{item.enabled ? "فعال" : "خاموش"}</dd>
                  <dt>مهلت پاسخ</dt>
                  <dd>{fa(item.timeoutSeconds)} ثانیه</dd>
                  <dt>فاصله بررسی</dt>
                  <dd>{fa(item.intervalMinutes)} دقیقه</dd>
                </dl>
                <small>پس از سه خطای متوالی، آزمون کلید جاری پنج دقیقه متوقف می‌شود.</small>
              </section>
              <section className="rv-box">
                <h3>
                  <KeyRound />
                  مدیریت کلید
                </h3>
                <dl>
                  <dt>جایگاه جاری</dt>
                  <dd>
                    <bdi>{item.slot}</bdi>
                  </dd>
                  <dt>کلید جایگزین</dt>
                  <dd>{item.alternateReady ? "آماده آزمون" : "آماده نیست"}</dd>
                  <dt>آخرین چرخش</dt>
                  <dd>{stamp(item.rotatedUtc)}</dd>
                </dl>
                {can("rotate") && (
                  <button disabled={!item.alternateReady} onClick={() => choose("rotate")}>
                    <KeyRound />
                    چرخش کلید
                  </button>
                )}
              </section>
            </div>
            <details className="rv-box int-help">
              <summary>راهنمای راه‌اندازی روی سرور</summary>
              <p>
                نشانی HTTPS بررسی سلامت فقط‌خواندنی و کلیدهای دسترسی را در تنظیمات امن API قرار دهید. نشانی
                باید هدر Bearer را بررسی کند و در موفقیت ۲۰۰ یا ۲۰۴ برگرداند. کلیدها را در توضیحات اقدام
                ننویسید.
              </p>
              {["HealthUrl", "KeyA", "KeyB"].map((k) => (
                <code dir="ltr" key={k}>
                  Integrations__{item.service}__{mode}__{k}
                </code>
              ))}
              <p>
                کلید تازه را در جایگاه غیرفعال قرار دهید. پس از تأیید چرخش، کلید قدیمی را نزد ارائه‌دهنده
                لغو کنید. این تنظیمات برای آزمون اتصال و پایش سلامت هستند.
              </p>
            </details>
            <section className="rv-box">
              <h3>
                <History />
                سوابق اتصال و تغییرات
              </h3>
              {!page.history.length && <p>هنوز اقدامی ثبت نشده است.</p>}
              {page.history.map((h) => (
                <article key={h.id} className="rv-post">
                  <div className="rv-bar">
                    <b>
                      {actions[h.action]} · جایگاه {h.slot}
                    </b>
                    <span
                      className={
                        "rv-badge " +
                        (h.result === "ok" ? "published" : h.result === "saved" ? "" : "rejected")
                      }
                    >
                      {results[h.result]}
                    </span>
                  </div>
                  <p>{h.reason}</p>
                  <small>
                    {h.actorId || "سامانه"} · {stamp(h.atUtc)} · نسخه {fa(h.revision)}{" "}
                    {h.latencyMs != null && " · " + latency(h.latencyMs)}
                  </small>
                </article>
              ))}
            </section>
            {action && (
              <Confirm
                {...{ run, action, item }}
                close={(id) => {
                  choose("");
                  if (id) {
                    notice(id);
                    refresh((t) => t + 1);
                  }
                }}
              />
            )}
          </>
        )
      )}
    </div>
  );
}

function Confirm({
  action,
  item,
  run,
  close,
}: {
  action: string;
  item: Row;
  run: Props["run"];
  close: (id?: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, lock] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={actions[action]}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const fields = new FormData(e.currentTarget);
          lock(true);
          fail("");
          const ok = await run(
            api,
            {
              action,
              service: item.service,
              mode: item.mode,
              revision: item.revision,
              reason: fields.get("reason"),
              confirm: true,
              ...(action === "configure"
                ? {
                    timeoutSeconds: Number(fields.get("timeout")),
                    intervalMinutes: Number(fields.get("interval")),
                  }
                : {}),
            },
            "PUT",
            close,
            fail,
          );
          if (!ok) lock(false);
        }}
      >
        <h2>
          {actions[action]} · {services[item.service][0]}
        </h2>
        <b>{item.mode === "production" ? "محیط عملیاتی" : "محیط آزمایشی"}</b>
        <p>{explanations[action]}</p>
        {action === "configure" && (
          <>
            <label>
              مهلت پاسخ به ثانیه (۱ تا ۱۵)
              <input
                name="timeout"
                required
                type="number"
                min={1}
                max={15}
                defaultValue={item.timeoutSeconds}
              />
            </label>
            <label>
              فاصله بررسی به دقیقه (۵ تا ۱۴۴۰)
              <input
                name="interval"
                required
                type="number"
                min={5}
                max={1440}
                defaultValue={item.intervalMinutes}
              />
            </label>
          </>
        )}
        {action === "rotate" && (
          <b>
            از جایگاه {item.slot} به {item.slot === "A" ? "B" : "A"}
          </b>
        )}
        <label>
          دلیل اقدام
          <textarea
            name="reason"
            placeholder="بدون کلید و اطلاعات محرمانه"
            required
            minLength={3}
            maxLength={500}
          />
        </label>
        <label className="rv-check">
          <input name="confirm" required type="checkbox" />
          این اقدام را تأیید می‌کنم
        </label>
        {error && <div role="alert">{error}</div>}
        <div className="rv-tools">
          <button className="rv-primary" disabled={busy} type="submit">
            {busy ? "در حال بررسی…" : "تأیید و ثبت"}
          </button>
          <button type="button" disabled={busy} onClick={() => close()}>
            انصراف
          </button>
        </div>
      </form>
    </dialog>
  );
}
