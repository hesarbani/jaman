"use client";
import {ListSearch} from "../../../../../Web/ListFilters";
import {matchesList} from "../../../../../Shared/stays";
import { useState, useRef, useEffect } from "react";
import {
  Activity,
  RefreshCw,
  Clock,
  Server,
  Layers,
  TriangleAlert,
  Bell,
  Database,
  Timer,
  Radio,
  CheckCircle2,
} from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { fa } from "../../../../../Shared/stays";
import "../../../../../Web/review-panel.css";
import "./monitoring.css";

type Incident = {
  id: string;
  code: string;
  openedUtc: string;
  resolvedUtc?: string;
  acknowledgedUtc?: string;
  actorId?: string;
  note?: string;
  revision: number;
};
type Point = { atUtc: string; requests: number; clientErrors: number; serverErrors: number };
type Snapshot = {
  now: string;
  started: string;
  lastScan?: string;
  minutes: number;
  memoryMb: number;
  traffic: {
    requests: number;
    clientErrors: number;
    serverErrors: number;
    p95Ms?: number;
    points: Point[];
    errors: { atUtc: string; route: string; method: string; status: number; ms: number }[];
  };
  workers: { code: string; state: string; intervalSeconds: number; lastUtc?: string }[];
  services: { service: string; mode: string; state: string; ms?: number; checkedUtc?: string }[];
  db: {
    ready: boolean;
    ms: number;
    queues: { due: number; future: number; expired: number; tickets: number; overdue: number };
  };
  incidents: Incident[];
};
const labels: Record<string, string> = {
  expiration: "انقضای درخواست رزرو",
  fraud: "بررسی تقلب",
  integration: "پایش سرویس‌های خارجی",
  broadcast: "ارسال اعلان گروهی",
  http: "خطای سرور در پنج دقیقه اخیر",
  latency: "تأخیر صدک ۹۵ به یک ثانیه رسیده است",
  database: "پاسخ کند یا ارتقای معوق دیتابیس",
  external: "اختلال در سرویس‌های خارجی",
  disputes: "مهلت رسیدگی به اختلاف گذشته است",
  queue: "انباشت در صف اعلان یا رزرو",
  ok: "سالم",
  late: "با تأخیر",
  failed: "خطا",
  waiting: "در انتظار",
  unknown: "نامشخص",
  sms: "پیامک",
  payment: "درگاه پرداخت",
  map: "نقشه",
  storage: "ذخیره‌سازی",
  push: "اعلان موبایل",
  email: "ایمیل",
};
const instant = (s: string) => new Date(s.replace(/Z?$/, "Z"));
const stamp = (s?: string, short = false) =>
  s
    ? instant(s).toLocaleString("fa-IR", {
        timeZone: "Asia/Tehran",
        dateStyle: short ? undefined : "short",
        timeStyle: short ? "short" : "medium",
      })
    : "—";
const ms = (n?: number) => (n == null ? "—" : fa(n) + " میلی‌ثانیه");
function Badge({ state }: { state: string }) {
  return (
    <span
      className={"rv-badge " + (state === "ok" ? "published" : state === "failed" ? "rejected" : "pending")}
    >
      {labels[state]}
    </span>
  );
}
function Chart({ points, started }: { points: Point[]; started: string }) {
  const [index, focus] = useState<number>();
  const max = Math.max(1, ...points.map((x) => x.requests));
  const p = points[index ?? -1] ?? points[points.length - 1];
  const before = (x: Point) => instant(x.atUtc).getTime() + 60000 <= instant(started).getTime();
  return (
    <div className="rv-box mon-chart">
      <div className="rv-bar">
        <h3>
          <Activity /> درخواست در دقیقه
        </h3>
        <small>اوج ترافیک ‌ {fa(max === 1 && !points.some((x) => x.requests) ? 0 : max)}</small>
      </div>
      <div className="mon-bars" dir="ltr">
        {points.map((x, i) => (
          <button
            type="button"
            key={x.atUtc}
            aria-label={
              stamp(x.atUtc, true) + " · " + (before(x) ? "پیش از شروع" : fa(x.requests) + " درخواست")
            }
            onFocus={() => focus(i)}
            onClick={() => focus(i)}
            onMouseEnter={() => focus(i)}
            aria-pressed={x === p}
            disabled={before(x)}
          >
            <span style={{ height: (100 * x.requests) / max + "%" }}>
              <i
                style={{
                  height: x.requests ? (100 * (x.clientErrors + x.serverErrors)) / x.requests + "%" : "0%",
                }}
              />
            </span>
          </button>
        ))}
      </div>
      <div dir="ltr" className="rv-bar">
        <small>{stamp(points[0].atUtc, true)}</small>
        <small>{stamp(points[points.length - 1].atUtc, true)}</small>
      </div>
      <div className="mon-key">
        <b>{stamp(p.atUtc, true)}</b> <span>{fa(p.requests)} درخواست</span>
        <span>{fa(p.clientErrors + p.serverErrors)} خطا</span>
      </div>
    </div>
  );
}
type PanelProps = Pick<Props, "data" | "read" | "run">;
const api = "admin/monitoring";
export default function MonitoringPanel({ data, read, run }: PanelProps) {
  const [page, set] = useState<Snapshot>(),
    [minutes, range] = useState(15),
    [tab, show] = useState(0),
    [auto, toggle] = useState(true),
    [reload, retry] = useState(0),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [selected, select] = useState<Incident>(),
    [kind, filter] = useState("all"),
    [history, archive] = useState(false);
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    async function load() {
      lock(true);
      try {
        const value = await reader.current<Snapshot>(api + "?minutes=" + minutes);
        if (live) {
          set(value);
          fail("");
        }
      } catch {
        if (live) fail("دریافت وضعیت تازه ممکن نشد. اتصال و دسترسی را بررسی کنید.");
      } finally {
        if (live) {
          lock(false);
          if (auto) timer = setTimeout(tick, 30000);
        }
      }
    }
    function tick() {
      if (document.hidden) timer = setTimeout(tick, 30000);
      else void load();
    }
    void load();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [minutes, reload, auto]);
  const refresh = () => retry((x) => x + 1);
  const t = page?.traffic,
    q = page?.db.queues;
  const [errorQ,setErrorQ]=useState(""),[incidentQ,setIncidentQ]=useState("");
  const open = page?.incidents.filter((i) => !i.resolvedUtc) ?? [];
  const incidents = (history ? page?.incidents.filter((i) => i.resolvedUtc) : open)?.filter(x=>matchesList(incidentQ,x.id,labels[x.code],x.code));
  const errors = t?.errors.filter((e) => (kind === "all" || String(e.status).startsWith(kind))&&matchesList(errorQ,e.method,e.route,String(e.status)));
  const lag =
    page && (!page.lastScan || instant(page.now).getTime() - instant(page.lastScan).getTime() > 90000);
  return (
    <div className="rv mon" dir="rtl">
      <div className="rv-bar">
        <div>
          <small>مدیریت محتوایی و عملیاتی / زیرساخت</small>
          <h1>مانیتورینگ سیستم</h1>
        </div>
        <div className="rv-tools">
          <label className="rv-check">
            <input type="checkbox" checked={auto} onChange={() => toggle(!auto)} />
            به‌روزرسانی هر ۳۰ ثانیه
          </label>
          <button className="rv-primary" disabled={busy} onClick={refresh}>
            <RefreshCw />
            تازه‌سازی
          </button>
        </div>
      </div>
      {error && (
        <div role="alert" className="mon-warn">
          {error} {page && "اطلاعات زیر مربوط به آخرین بررسی موفق است."}
        </div>
      )}
      {!page && !error && <p role="status">در حال بررسی وضعیت سیستم…</p>}
      {page && t && q && (
        <>
          <div className="rv-bar">
            <div className="rv-tools">
              {["نمای کلی", "خطاها", "صف‌ها", "هشدارها"].map((x, i) => (
                <button
                  key={x}
                  className={tab === i ? "rv-primary" : ""}
                  aria-pressed={tab === i}
                  onClick={() => show(i)}
                >
                  {x}
                  {i === 3 && open.length > 0 && " (" + fa(open.length) + ")"}
                </button>
              ))}
            </div>
            <small>آخرین بررسی به وقت تهران ‌ {stamp(page.now)}</small>
          </div>
          {lag && (
            <div className="mon-warn" role="status">
              نتیجه تازه‌ای از پردازش هشدارها دریافت نشده است.
            </div>
          )}
          <div className="rv-stats">
            <div>
              <span>
                <Activity />
                درخواست‌ها
              </span>
              <b>{fa(t.requests)}</b>
            </div>
            <div>
              <span>
                <Timer />
                صدک ۹۵ تأخیر
              </span>
              <b>{ms(t.p95Ms)}</b>
            </div>
            <div>
              <span>
                <TriangleAlert />
                خطای سرور
              </span>
              <b>{fa(t.serverErrors)}</b>
            </div>
            <div>
              <span>
                <Database />
                زمان پاسخ دیتابیس
              </span>
              <b>{ms(page.db.ms)}</b>
            </div>
            <div>
              <span>
                <Bell />
                هشدار باز
              </span>
              <b>{fa(open.length)}</b>
            </div>
          </div>
          {tab < 2 && (
            <div className="rv-bar">
              <div className="rv-tools">
                <Clock size={16} />
                بازه ترافیک
                {[5, 15, 60].map((n) => (
                  <button
                    key={n}
                    aria-pressed={n === page.minutes}
                    className={n === page.minutes ? "rv-primary" : ""}
                    onClick={() => range(n)}
                  >
                    {fa(n)} دقیقه
                  </button>
                ))}
              </div>
              <small>خطاهای سمت کاربر (۴xx) ‌ {fa(t.clientErrors)}</small>
            </div>
          )}
          {tab === 0 && (
            <>
              <div className="mon-grid">
                <Chart points={t.points} started={page.started} key={page.minutes} />
                <div className="rv-box">
                  <h3>
                    <Server />
                    سلامت زیرساخت
                  </h3>
                  <div className="rv-post rv-bar">
                    <b>وب‌سرویس جامان</b>
                    {error ? <Badge state="unknown" /> : <Badge state="ok" />}
                  </div>
                  <div className="rv-post rv-bar">
                    <b>دیتابیس و ساختار جداول</b>
                    <Badge state={!page.db.ready ? "failed" : page.db.ms >= 500 ? "late" : "ok"} />
                  </div>
                  <div className="rv-post rv-bar">
                    حافظه مصرفی API ‌<b>{fa(page.memoryMb)} مگابایت</b>
                  </div>
                  <div className="rv-post rv-bar">
                    شروع پایش این نمونه ‌<small>{stamp(page.started)}</small>
                  </div>
                </div>
              </div>
              <div className="rv-box">
                <h3>
                  <Radio />
                  پردازش‌های پس‌زمینه
                </h3>
                {page.workers.map((w) => (
                  <div key={w.code} className="rv-post mon-worker">
                    <b>{labels[w.code]}</b>
                    <small>هر {fa(w.intervalSeconds)} ثانیه</small>
                    <small>آخرین اجرا ‌ {stamp(w.lastUtc)}</small>
                    <Badge state={w.state} />
                  </div>
                ))}
              </div>
              <div className="rv-box">
                <div className="rv-bar">
                  <h3>اتصال‌های تحت پایش</h3>
                  {data.me.permissions?.includes("integrations.read") && (
                    <a href="/admin/integrations">مدیریت سرویس‌های خارجی</a>
                  )}
                </div>
                {!page.services.length && <p>پایش هیچ اتصال خارجی فعال نیست.</p>}
                {page.services.map((s) => (
                  <div key={s.service + s.mode} className="rv-post mon-worker">
                    <b>
                      {labels[s.service]} · {s.mode === "production" ? "عملیاتی" : "آزمایشی"}
                    </b>
                    <small>{ms(s.ms)}</small>
                    <small>{stamp(s.checkedUtc)}</small>
                    <Badge state={s.state} />
                  </div>
                ))}
              </div>
              <small>
                ترافیک از زمان شروع همین نمونه API ثبت می‌شود. ستون هاشورخورده پیش از شروع پایش است. صدک ۹۵
                از حداکثر ۱٬۰۲۴ درخواست آخر هر دقیقه به دست می‌آید.
              </small>
            </>
          )}
          {tab === 1 && (
            <div className="rv-box">
              <div className="rv-bar">
                <h3>۵۰ خطای اخیر در بازه</h3>
                <div className="rv-tools">
                  {["همه", "کاربر", "سرور"].map((x, i) => (
                    <button
                      key={x}
                      className={kind === ["all", "4", "5"][i] ? "rv-primary" : ""}
                      onClick={() => filter(["all", "4", "5"][i])}
                    >
                      {x}
                    </button>
                  ))}
                </div>
              </div>
              <ListSearch label="جست‌وجوی مسیر، متد یا کد خطا" value={errorQ} onChange={setErrorQ}/>
              {!errors?.length && <p>خطایی در این فهرست ثبت نشده است.</p>}
              {errors?.map((e, i) => (
                <div key={i} className="rv-post rv-bar">
                  <span className={"rv-badge " + (e.status >= 500 ? "rejected" : "pending")}>
                    {e.status}
                  </span>
                  <code dir="ltr">
                    {e.method} {e.route}
                  </code>
                  <small>{ms(e.ms)}</small>
                  <small>{stamp(e.atUtc)}</small>
                </div>
              ))}
            </div>
          )}
          {tab === 2 && (
            <div className="rv-box">
              <h3>
                <Layers />
                صف‌های پردازش و رسیدگی
              </h3>
              {Object.entries({
                "اعلان آماده ارسال": q.due,
                "اعلان زمان‌بندی‌شده برای آینده": q.future,
                "رزرو در انتظار لغو خودکار": q.expired,
                "تیکت در انتظار رسیدگی": q.tickets,
                "اختلاف با مهلت گذشته": q.overdue,
              }).map(([name, n]) => (
                <div className="rv-post rv-bar" key={name}>
                  {name}
                  <b>{fa(n)}</b>
                </div>
              ))}
              <p>هشدار انباشت با رسیدن تعداد اعلان‌های آماده به ۲۰ یا رزروهای منقضی به ۱۰۰ فعال می‌شود.</p>
            </div>
          )}
          {tab === 3 && (
            <div className="rv-box">
              <div className="rv-bar">
                <div className="rv-tools">
                  <button onClick={() => archive(false)} className={!history ? "rv-primary" : ""}>
                    باز
                  </button>
                  <button onClick={() => archive(true)} className={history ? "rv-primary" : ""}>
                    ۵۰ هشدار رفع‌شده اخیر
                  </button>
                </div>
                <small>آخرین پایش خودکار ‌ {stamp(page.lastScan)}</small>
              </div>
              <p>بررسی هر ۳۰ ثانیه انجام می‌شود. با رفع علت، هشدار خودکار بسته می‌شود.</p>
              <ListSearch label="جست‌وجوی عنوان یا شناسه هشدار" value={incidentQ} onChange={setIncidentQ}/>
              {!incidents?.length && <p>هشداری در این فهرست نیست.</p>}
              {incidents?.map((x) => (
                <div key={x.id} className="rv-post">
                  <div className="rv-bar">
                    <h3>{labels[x.code]}</h3>
                    <span
                      className={
                        "rv-badge " + (history ? "published" : x.acknowledgedUtc ? "pending" : "rejected")
                      }
                    >
                      {history ? "رفع شده" : x.acknowledgedUtc ? "بررسی شده" : "نیاز به بررسی"}
                    </span>
                  </div>
                  <p>
                    شروع ‌ {stamp(x.openedUtc)} {history && " · رفع ‌ " + stamp(x.resolvedUtc)}
                  </p>
                  <small dir="ltr">{x.id}</small>
                  {x.acknowledgedUtc ? (
                    <p>
                      بررسی توسط {x.actorId} در {stamp(x.acknowledgedUtc)} ‌ · ‌ {x.note}
                    </p>
                  ) : (
                    !history &&
                    data.me.permissions?.includes("monitoring.manage") && (
                      <button disabled={!!error} onClick={() => select(x)}>
                        <CheckCircle2 />
                        ثبت بررسی
                      </button>
                    )
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {selected && (
        <Ack
          item={selected}
          run={run}
          close={() => {
            select(undefined);
            refresh();
          }}
        />
      )}
    </div>
  );
}
function Ack({ item, run, close }: { item: Incident; run: PanelProps["run"]; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label="ثبت بررسی هشدار"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          lock(true);
          const f = new FormData(e.currentTarget);
          if (
            !(await run(
              api,
              { id: item.id, revision: item.revision, note: f.get("note"), confirm: f.has("confirm") },
              "PUT",
              close,
              fail,
            ))
          )
            lock(false);
        }}
      >
        <h2>{labels[item.code]}</h2>
        <label>
          شرح اقدام انجام‌شده
          <textarea required minLength={5} maxLength={500} name="note" />
        </label>
        <label className="rv-check">
          <input name="confirm" required type="checkbox" />
          بررسی این هشدار را تأیید می‌کنم.
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="rv-tools">
          <button type="submit" className="rv-primary" disabled={busy}>
            تأیید و ثبت
          </button>
          <button type="button" disabled={busy} onClick={close}>
            انصراف
          </button>
        </div>
      </form>
    </dialog>
  );
}
