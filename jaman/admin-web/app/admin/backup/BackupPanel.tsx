"use client";
import { useEffect, useRef, useState } from "react";
import {
  DatabaseBackup,
  RefreshCw,
  ShieldCheck,
  History,
  HardDrive,
  Clock,
  TriangleAlert,
  FileCheck2,
  RotateCcw,
  Plus,
  LockKeyhole,
} from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { fa } from "../../../../../Shared/stays";
import "../../../../../Web/review-panel.css";
import "./backup.css";

const api = "admin/backup";
type Kind = "full" | "test" | "restore";
type Job = {
  id: string;
  kind: Kind;
  actorId?: string;
  state: string;
  sourceId?: string;
  createdUtc: string;
  startedUtc?: string;
  finishedUtc?: string;
  bytes?: number;
  reason: string;
  encrypted: boolean;
  test?: string;
  target?: string;
  failure?: string;
};
type Page = {
  enabled: boolean;
  encrypted: boolean;
  intervalHours: number;
  now: string;
  data: {
    rows: Job[];
    count: number;
    total: number;
    active?: Job;
    failed: number;
    latest?: string;
    tested?: string;
  };
};
type Choice = { action: Kind; source?: Job };
const labels: Record<string, string> = {
  full: "نسخه کامل",
  test: "آزمون بازیابی",
  restore: "بازیابی مستقل",
  queued: "در صف",
  running: "در حال اجرا",
  failed: "ناموفق",
  done: "موفق",
};
const failures: Record<string, string> = {
  media: "فایل نسخه در دسترس نیست یا خوانده نشد.",
  permission: "مجوز حساب سرویس SQL کافی نیست.",
  timeout: "مهلت اجرا پایان یافت.",
  interrupted: "اجرای قبلی قطع شد. وضعیت فایل و دیتابیس مقصد را بررسی کنید.",
  validation: "مشخصات یا سلامت نسخه تأیید نشد.",
  test: "آزمون موفق لازم است.",
  sql: "اجرای عملیات در SQL Server ناموفق بود. گزارش سرور را بررسی کنید.",
};
const stamp = (v?: string, day = false) =>
  v
    ? new Date(v.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
        timeZone: "Asia/Tehran",
        dateStyle: "short",
        timeStyle: day ? undefined : "medium",
      })
    : "—";
const short = (v: string) => v.slice(0, 8).toUpperCase();
const size = (n?: number) => (n ? fa(Math.ceil(n / 104857.6) / 10) + " مگابایت" : "—");
function Badge({ state }: { state?: string }) {
  return (
    <span
      className={
        "rv-badge " +
        (state === "done" ? "published" : state === "failed" ? "rejected" : state ? "pending" : "")
      }
    >
      {state ? labels[state] : "آزمون نشده"}
    </span>
  );
}
export default function BackupPanel({ data, read }: Pick<Props, "data" | "read">) {
  const [page, set] = useState<Page>(),
    [history, tab] = useState(false),
    [number, go] = useState(1),
    [source, scope] = useState(""),
    [tick, refresh] = useState(0),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [choice, choose] = useState<Choice>(),
    [message, notify] = useState("");
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  function change(h: boolean, id = "") {
    scope(id);
    tab(h);
    go(1);
    set(undefined);
    refresh((x) => x + 1);
  }
  useEffect(() => {
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    async function load() {
      lock(true);
      try {
        const result = await reader.current<Page>(
          api + "?page=" + number + "&history=" + history + (source ? "&source=" + source : ""),
        );
        if (live) {
          set(result);
          fail("");
          timer = setTimeout(load, result.data.active ? 3000 : 60000);
        }
      } catch (e) {
        if (live) fail((e as Error).message);
      } finally {
        if (live) lock(false);
      }
    }
    void load();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [number, history, source, tick]);
  const can = (kind: Kind) => data.me.permissions?.includes("backup." + kind);
  const d = page?.data,
    blocked = !page?.enabled || !!d?.active || !!error || busy;
  return (
    <div className="rv bk" dir="rtl">
      <div className="rv-bar">
        <div>
          <small>مدیریت محتوایی و عملیاتی / حفاظت از داده‌ها</small>
          <h1>پشتیبان‌گیری و بازیابی</h1>
        </div>
        <div className="rv-tools">
          <button
            disabled={busy}
            onClick={() => {
              notify("");
              refresh((x) => x + 1);
            }}
          >
            <RefreshCw />
            تازه‌سازی
          </button>
          {can("full") && (
            <button className="rv-primary" disabled={blocked} onClick={() => choose({ action: "full" })}>
              <Plus />
              نسخه پشتیبان جدید
            </button>
          )}
        </div>
      </div>
      {error && (
        <div role="alert" className="bk-warning">
          {error} {d && "اطلاعات نمایش داده‌شده مربوط به آخرین دریافت موفق است."}
        </div>
      )}
      {message && (
        <div role="status" className="bk-success">
          {message}
        </div>
      )}
      {!page && !error && <p role="status">در حال دریافت فهرست نسخه‌ها…</p>}
      {page && d && (
        <>
          <div className="rv-stats">
            <div>
              <span>
                <HardDrive />
                نسخه‌های کامل
              </span>
              <b>{fa(d.count)}</b>
            </div>
            <div>
              <span>
                <Clock />
                آخرین نسخه موفق
              </span>
              <b>{stamp(d.latest, true)}</b>
            </div>
            <div>
              <span>
                <ShieldCheck />
                آخرین آزمون موفق
              </span>
              <b>{stamp(d.tested, true)}</b>
            </div>
            <div>
              <span>
                <TriangleAlert />
                عملیات ناموفق
              </span>
              <b>{fa(d.failed)}</b>
            </div>
            <div>
              <span>
                <DatabaseBackup />
                زمان‌بندی
              </span>
              <b>{page.intervalHours ? "هر " + fa(page.intervalHours) + " ساعت" : "دستی"}</b>
            </div>
          </div>
          {!page.enabled ? (
            <div className="bk-warning">
              پشتیبان‌گیری SQL Server در این محیط پیکربندی نشده است. مسیر ذخیره‌سازی، گواهی و حساب اجرا را
              بررسی کنید.
            </div>
          ) : (
            <div className="rv-box bk-info">
              <div className="bk-symbol">
                <LockKeyhole />
              </div>
              <div>
                <h3>پشتیبان کامل SQL Server</h3>
                <p>
                  هر نسخه پس از ذخیره بررسی می‌شود. بازیابی فقط در دیتابیس جدید و فقط‌خواندنی انجام می‌شود.
                </p>
                <small>
                  {page.encrypted
                    ? "رمزنگاری نسخه جدید با AES-256"
                    : "محیط محلی · فایل پشتیبان بدون رمزنگاری SQL ذخیره می‌شود."}
                </small>
              </div>
            </div>
          )}
          {d.active && (
            <div className="rv-bar bk-success" role="status">
              <strong>
                {labels[d.active.kind]} · {short(d.active.id)}
              </strong>
              <Badge state={d.active.state} />
              <span>وضعیت هر ۳ ثانیه بررسی می‌شود.</span>
            </div>
          )}
          <div className="rv-bar">
            <div className="rv-tools">
              <button className={!history ? "rv-primary" : ""} onClick={() => change(false)}>
                <DatabaseBackup />
                نسخه‌های پشتیبان
              </button>
              <button className={history ? "rv-primary" : ""} onClick={() => change(true)}>
                <History />
                تاریخچه عملیات
              </button>
            </div>
            <small>آخرین دریافت به وقت تهران ‌ {stamp(page.now)}</small>
          </div>
          <div className="rv-box">
            <div className="rv-bar">
              <h3>
                {source ? "سوابق نسخه " + short(source) : history ? "همه عملیات" : "نسخه‌های تأییدشده"} ·{" "}
                {fa(d.total)}
              </h3>
              {source && <button onClick={() => change(true)}>حذف فیلتر</button>}
            </div>
            {!d.rows.length && (
              <div className="bk-empty">
                <DatabaseBackup />
                <h3>{history ? "عملیاتی ثبت نشده است" : "هنوز نسخه تأییدشده‌ای وجود ندارد"}</h3>
                <p>
                  {!history && page.enabled && can("full")
                    ? "برای شروع، نسخه پشتیبان جدید بسازید و سپس بازیابی آن را آزمایش کنید."
                    : "پس از اجرای عملیات، نتیجه اینجا نمایش داده می‌شود."}
                </p>
              </div>
            )}
            {d.rows.map((x) => (
              <div className="rv-post" key={x.id}>
                <div className="bk-row">
                  <div className="bk-title">
                    <div className="bk-symbol">
                      {x.kind === "full" ? (
                        <DatabaseBackup />
                      ) : x.kind === "test" ? (
                        <FileCheck2 />
                      ) : (
                        <RotateCcw />
                      )}
                    </div>
                    <div>
                      <b>
                        {labels[x.kind]} · <bdi>{short(x.id)}</bdi>
                      </b>
                      <small>{stamp(x.createdUtc)}</small>
                    </div>
                  </div>
                  <div>
                    <small>{history ? "وضعیت عملیات" : "آزمون بازیابی"}</small>
                    <Badge state={history ? x.state : x.test} />
                  </div>
                  <div>
                    <b>{size(x.bytes)}</b>
                    <small>{x.encrypted ? "رمزنگاری‌شده" : "بدون رمزنگاری"}</small>
                  </div>
                  <div className="rv-tools">
                    {!history && can("test") && (
                      <button disabled={blocked} onClick={() => choose({ action: "test", source: x })}>
                        آزمون بازیابی
                      </button>
                    )}
                    {!history && can("restore") && (
                      <button
                        className="rv-primary"
                        disabled={blocked || x.test !== "done"}
                        onClick={() => choose({ action: "restore", source: x })}
                      >
                        بازیابی مستقل
                      </button>
                    )}
                    {!source && <button onClick={() => change(true, x.sourceId || x.id)}>سوابق</button>}
                  </div>
                </div>
                {x.failure && <p className="bk-warning">{failures[x.failure]}</p>}
                {x.target && (
                  <p>
                    دیتابیس مقصد ‌ <bdi>{x.target}</bdi>
                  </p>
                )}
                <details>
                  <summary>جزئیات عملیات</summary>
                  <p>
                    شناسه ‌ <bdi>{x.id}</bdi>
                  </p>
                  {x.sourceId && (
                    <p>
                      شناسه نسخه ‌ <bdi>{x.sourceId}</bdi>
                    </p>
                  )}
                  <p>
                    درخواست‌کننده ‌ {x.actorId || "سیستم"} · {x.reason}
                  </p>
                  <p>
                    شروع ‌ {stamp(x.startedUtc)} · پایان ‌ {stamp(x.finishedUtc)}
                  </p>
                  {x.kind === "full" && x.state === "done" && (
                    <p>
                      بررسی فایل با CHECKSUM و VERIFYONLY موفق بود. شناسه فایل ‌{" "}
                      <bdi>jaman-{x.id.replaceAll("-", "")}.bak</bdi>
                    </p>
                  )}
                </details>
              </div>
            ))}
            {d.total > 10 && (
              <div className="rv-bar">
                <button
                  disabled={number === 1}
                  onClick={() => {
                    set(undefined);
                    go(number - 1);
                  }}
                >
                  قبلی
                </button>
                صفحه {fa(number)} از {fa(Math.ceil(d.total / 10))}
                <button
                  disabled={number * 10 >= d.total}
                  onClick={() => {
                    set(undefined);
                    go(number + 1);
                  }}
                >
                  بعدی
                </button>
              </div>
            )}
          </div>
          <small>
            برای بازیابی مستقل، آخرین آزمون همان نسخه باید موفق باشد. آزمون شامل بازگردانی موقت و بررسی
            سلامت دیتابیس است. فایل‌های خارج از دیتابیس در این نسخه قرار نمی‌گیرند.
          </small>
        </>
      )}
      {choice && (
        <Confirm
          item={choice}
          read={read}
          close={(ok) => {
            choose(undefined);
            if (ok) {
              notify("درخواست ثبت شد. نتیجه را در تاریخچه عملیات ببینید.");
              change(true);
            } else refresh((x) => x + 1);
          }}
        />
      )}
    </div>
  );
}
function Confirm({
  item,
  read,
  close,
}: {
  item: Choice;
  read: Props["read"];
  close: (ok: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [prepared, review] = useState<{ id: string; reason: string; expiresUtc: string }>();
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={labels[item.action]}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close(false);
      }}
    >
      <form
        key={prepared?.id || "reason"}
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const f = new FormData(e.currentTarget);
          lock(true);
          fail("");
          try {
            if (!prepared)
              review(
                await read<{ id: string; reason: string; expiresUtc: string }>(
                  api,
                  { action: item.action, sourceId: item.source?.id, reason: f.get("reason") },
                  "PUT",
                ),
              );
            else {
              await read(
                api,
                { action: "confirm", id: prepared.id, confirm: f.has("confirm"), code: f.get("code") },
                "PUT",
              );
              close(true);
            }
          } catch (e) {
            fail((e as Error).message);
          } finally {
            lock(false);
          }
        }}
      >
        <small>مرحله {prepared ? "۲" : "۱"} از ۲</small>
        <h2>{labels[item.action]}</h2>
        {item.source && <bdi>{item.source.id}</bdi>}
        <div className="bk-warning">
          {item.action === "full"
            ? "یک نسخه کامل از دیتابیس در فضای خصوصی سرور ذخیره می‌شود."
            : item.action === "test"
              ? "نسخه در یک دیتابیس موقت بازیابی می‌شود. پس از بررسی سلامت، دیتابیس موقت حذف می‌شود."
              : "یک دیتابیس جدید و فقط‌خواندنی روی سرور باقی می‌ماند. دیتابیس فعال تغییر نمی‌کند."}
        </div>
        {!prepared ? (
          <label>
            دلیل عملیات
            <textarea required minLength={5} maxLength={500} name="reason" />
          </label>
        ) : (
          <>
            <p>{prepared.reason}</p>
            <label>
              کد{" "}
              <strong dir="ltr" data-code>
                {prepared.id.slice(0, 6).toUpperCase()}
              </strong>{" "}
              را وارد کنید
              <input name="code" dir="ltr" required autoComplete="off" maxLength={6} minLength={6} />
            </label>
            <small>اعتبار تا {stamp(prepared.expiresUtc)}</small>
            <label className="rv-check">
              <input name="confirm" required type="checkbox" />
              اجرای این عملیات را تأیید می‌کنم.
            </label>
          </>
        )}
        {error && (
          <div role="alert" className="bk-warning">
            {error}
          </div>
        )}
        <div className="rv-tools">
          <button className="rv-primary" type="submit" disabled={busy}>
            {prepared ? "تأیید و اجرا" : "بررسی درخواست"}
          </button>
          <button type="button" disabled={busy} onClick={() => close(false)}>
            انصراف
          </button>
        </div>
      </form>
    </dialog>
  );
}
