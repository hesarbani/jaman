"use client";
import { useEffect, useRef, useState } from "react";
import {
  BadgeCheck,
  Clock3,
  ShieldCheck,
  FileCheck2,
  RefreshCw,
  Upload,
  LockKeyhole,
  History,
  Trash2,
  IdCard,
  ArrowLeft,
} from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { fa } from "../../../../../Shared/stays";
import "./verification.css";

type Status = "pending" | "approved" | "rejected";
type Kind = "national" | "birth";
type Case = {
  id: string;
  status: Status;
  kind: Kind;
  submittedUtc: string;
  reviewedUtc?: string;
  reason?: string;
};
type State = {
  revision: number;
  firstName?: string;
  lastName?: string;
  birth?: string;
  phone?: string;
  phoneReady: boolean;
  demo: boolean;
  ready: boolean;
  verifiedUtc?: string;
  history: Case[];
};
const endpoint = "guest/verification";
const edit = "/account/profile/edit?next=verification";
const labels = {
  pending: "در انتظار بررسی",
  approved: "هویت تأیید شده",
  rejected: "نیاز به اصلاح",
  none: "هنوز مدرکی ارسال نشده است",
};
const kinds = { national: "کارت ملی", birth: "شناسنامه" };
const stamp = (v: string) =>
  new Date(v.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "medium",
    timeStyle: "short",
  });
const digits = (v: string) =>
  v
    .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
    .replace(/\D/g, "")
    .slice(0, 10);
function valid(code: string) {
  if (code.length !== 10 || new Set(code).size === 1) return false;
  const r = Array.from(code.slice(0, 9)).reduce((sum, c, i) => sum + Number(c) * (10 - i), 0) % 11;
  return Number(code[9]) === (r < 2 ? r : 11 - r);
}
type Reader = Pick<Props, "read">;
export default function GuestVerification({ read }: Reader) {
  const [state, set] = useState<State>(),
    [error, warn] = useState(""),
    [tick, refresh] = useState(0),
    [busy, wait] = useState(false);
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let live = true;
    wait(true);
    warn("");
    reader
      .current<State>(endpoint)
      .then(
        (s) => {
          if (live) set(s);
        },
        (e) => {
          if (live) warn(e.message);
        },
      )
      .finally(() => {
        if (live) wait(false);
      });
    return () => {
      live = false;
    };
  }, [tick]);
  const update = () => refresh((n) => n + 1);
  const latest = state?.history[0];
  const status = state?.verifiedUtc ? "approved" : (latest?.status ?? "none");
  useEffect(() => {
    if (status !== "pending") return;
    const timer = setInterval(() => {
      if (!document.hidden) refresh((n) => n + 1);
    }, 30000);
    return () => clearInterval(timer);
  }, [status]);
  if (!state)
    return (
      <section className="gp-card">
        {error ? (
          <div role="alert">
            {error}
            <button onClick={update}>تلاش مجدد</button>
          </div>
        ) : (
          "در حال دریافت وضعیت پرونده…"
        )}
      </section>
    );
  const complete = state.firstName && state.lastName && state.birth;
  const open = status === "none" || status === "rejected";
  return (
    <div className="gv">
      <section className={"gp-card gv-state " + status}>
        <div className="gv-line">
          <h2>
            {status === "pending" ? <Clock3 /> : status === "approved" ? <BadgeCheck /> : <ShieldCheck />}
            {labels[status]}
          </h2>
          <button disabled={busy} onClick={update}>
            <RefreshCw /> به‌روزرسانی
          </button>
        </div>
        {error && <div role="alert">{error}</div>}
        {status === "rejected" && <p className="gv-reason">دلیل رد درخواست قبلی‌ · {latest?.reason}</p>}
        {status === "none" && (
          <p>مشخصات شناسنامه‌ای خود را بررسی کنید و تصویر یک مدرک را برای کارشناس جامان بفرستید.</p>
        )}
        {status === "pending" && (
          <p>مدرک شما دریافت شد. نتیجه بررسی در همین صفحه و بخش اعلان‌ها نمایش داده می‌شود.</p>
        )}
        {state.verifiedUtc && (
          <p>هویت شما در {stamp(state.verifiedUtc)} تأیید شد. نیازی به ارسال مجدد نیست.</p>
        )}
        <div className="gv-facts">
          <div>
            <small>نام و نام خانوادگی</small>
            <b>{[state.firstName, state.lastName].filter(Boolean).join(" ") || "ثبت نشده"}</b>
          </div>
          <div>
            <small>تاریخ تولد شمسی</small>
            <bdi dir="ltr">{state.birth?.replace(/\d/g, (d) => fa(+d)) || "ثبت نشده"}</bdi>
          </div>
          <div>
            <small>شماره همراه</small>
            <bdi dir="ltr">{state.phone || ((process.env.NODE_ENV === "development" && state.demo) ? "حساب آزمایشی" : "تأیید نشده")}</bdi>
          </div>
          {open ? (
            <a href={edit}>
              {complete ? "ویرایش اطلاعات" : "تکمیل پروفایل"}
              <ArrowLeft />
            </a>
          ) : (
            <a href="/support">
              درخواست پشتیبانی
              <ArrowLeft />
            </a>
          )}
        </div>
      </section>
      {open &&
        (!state.ready ? (
          <div className="gp-card" role="alert">
            سرویس حفاظت از مدارک در دسترس نیست. لطفاً بعداً تلاش کنید.
          </div>
        ) : !state.phoneReady ? (
          <div className="gp-card">
            شماره همراه تأییدشده لازم است.<a href="/support">تماس با پشتیبانی</a>
          </div>
        ) : !complete ? (
          <section className="gp-card">
            <h2>
              <IdCard />
              تکمیل اطلاعات هویتی
            </h2>
            <p>
              نام، نام خانوادگی و تاریخ تولد را مطابق مدرک در پروفایل ثبت کنید. بعد از ذخیره به همین صفحه
              برمی‌گردید.
            </p>
            <a className="gp-btn" href={edit}>
              تکمیل مشخصات فردی <ArrowLeft />
            </a>
          </section>
        ) : (
          <Submission
            key={state.revision}
            state={state}
            read={read}
            sent={() => {
              set(undefined);
              update();
            }}
          />
        ))}
      <section className="gp-card">
        <h2>
          <History /> سوابق درخواست‌ها
        </h2>
        {!state.history.length ? (
          <p>پس از ارسال، کد پیگیری و وضعیت درخواست اینجا نمایش داده می‌شود.</p>
        ) : (
          state.history.map((c) => (
            <div className="gv-event" key={c.id}>
              <div className="gv-line">
                <strong>
                  {kinds[c.kind]} · {labels[c.status]}
                </strong>
                <small>ارسال {stamp(c.submittedUtc)}</small>
              </div>
              <small>
                کد پیگیری ‌ <bdi dir="ltr">{c.id}</bdi>
              </small>
              {c.reviewedUtc && <small>بررسی {stamp(c.reviewedUtc)}</small>}
              {c.reason && <p>{c.reason}</p>}
            </div>
          ))
        )}
      </section>
    </div>
  );
}

function Submission({ state, read, sent }: Reader & { state: State; sent: () => void }) {
  const [kind, choose] = useState<Kind>("national"),
    [code, id] = useState(""),
    [ready, show] = useState(false),
    [busy, lock] = useState(false),
    [error, warn] = useState(""),
    [consent, agree] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  function clear() {
    canvas.current?.getContext("2d")?.clearRect(0, 0, 800, 500);
    agree(false);
    show(false);
    warn("");
  }
  async function upload(file?: File) {
    if (!file) return;
    clear();
    if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 5242880) {
      warn("تصویر JPG یا PNG حداکثر ۵ مگابایت انتخاب کنید.");
      return;
    }
    lock(true);
    try {
      const bitmap = await createImageBitmap(file);
      try {
        if (
          Math.max(bitmap.width, bitmap.height) < 480 ||
          Math.min(bitmap.width, bitmap.height) < 280 ||
          bitmap.width * bitmap.height > 26000000
        )
          throw Error();
        const ctx = canvas.current!.getContext("2d")!;
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, 800, 500);
        const scale = Math.min(800 / bitmap.width, 500 / bitmap.height);
        const w = bitmap.width * scale,
          h = bitmap.height * scale;
        ctx.drawImage(bitmap, (800 - w) / 2, (500 - h) / 2, w, h);
        show(true);
      } finally {
        bitmap.close();
      }
    } catch {
      warn("تصویر خوانده نشد. عکسی با ابعاد حداقل ۴۸۰ در ۲۸۰ و حداکثر ۲۶ مگاپیکسل انتخاب کنید.");
    } finally {
      lock(false);
    }
  }
  async function submit() {
    if (busy || !consent || !ready) return;
    if (!valid(code)) {
      warn("کد ملی ۱۰ رقمی معتبر وارد کنید.");
      return;
    }
    lock(true);
    warn("");
    try {
      const pixels = canvas.current!.getContext("2d")!.getImageData(0, 0, 800, 500).data;
      let rgb = "";
      for (let i = 0; i < pixels.length; i += 4)
        rgb += String.fromCharCode(pixels[i], pixels[i + 1], pixels[i + 2]);
      await read(
        endpoint,
        { revision: state.revision, kind, nationalId: code, pixels: btoa(rgb), consent },
        "PUT",
      );
      clear();
      id("");
      sent();
    } catch (e) {
      warn((e as Error).message);
      agree(false);
    } finally {
      lock(false);
    }
  }
  return (
    <form
      className="gp-card"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <fieldset disabled={busy}>
        <h2>
          <FileCheck2 />
          {state.history.length ? "اصلاح و ارسال مجدد مدرک" : "ثبت مدرک هویتی"}
        </h2>
        {(process.env.NODE_ENV === "development" && state.demo) && (
          <p className="gv-reason">محیط آزمایشی است. فقط از اطلاعات و تصویر ساختگی استفاده کنید.</p>
        )}
        <div className="gv-form">
          <div>
            <label>
              نوع مدرک
              <select
                name="kind"
                value={kind}
                onChange={(e) => {
                  choose(e.target.value as Kind);
                  clear();
                }}
              >
                <option value="national">کارت ملی</option>
                <option value="birth">شناسنامه</option>
              </select>
            </label>
            <label>
              کد ملی
              <input
                dir="ltr"
                name="nationalId"
                placeholder="۱۰ رقم"
                inputMode="numeric"
                required
                value={code}
                onChange={(e) => {
                  id(digits(e.target.value));
                  agree(false);
                  warn("");
                }}
              />
            </label>
            <small>
              {kind === "national" ? "روی کارت ملی" : "صفحه اول شناسنامه"} را با چهار گوشه کامل و متن خوانا،
              بدون بازتاب نور و پوشاندن مشخصات بارگذاری کنید.
            </small>
          </div>
          <div className="gv-upload">
            <canvas hidden={!ready} width={800} height={500} ref={canvas} aria-label="پیش‌نمایش مدرک" />
            {!ready && (
              <>
                <Upload />
                <b>تصویر {kinds[kind]}</b>
                <small>JPG یا PNG تا ۵ مگابایت</small>
              </>
            )}
            <div className="gv-line">
              <label className="gp-file">
                {ready ? "تعویض تصویر" : "انتخاب تصویر"}
                <input
                  type="file"
                  aria-label="انتخاب تصویر مدرک"
                  accept="image/jpeg,image/png"
                  onChange={(e) => {
                    void upload(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              {ready && (
                <button type="button" onClick={clear}>
                  <Trash2 /> حذف
                </button>
              )}
            </div>
          </div>
        </div>
        <p className="gp-info">
          <LockKeyhole /> تصویر و کد ملی رمزنگاری می‌شوند. فقط کارشناس مجاز برای بررسی هویت به مدرک دسترسی
          دارد.
        </p>
        <label className="gv-consent">
          <input
            name="consent"
            type="checkbox"
            required
            checked={consent}
            disabled={!ready}
            onChange={(e) => agree(e.target.checked)}
          />
          تطابق مشخصات با مدرک را تأیید می‌کنم و با نگهداری و بررسی مدرک برای احراز هویت موافقم.
        </label>
        <small>در زمان بررسی و پس از تأیید، ویرایش نام، نام خانوادگی و تاریخ تولد بسته می‌شود.</small>
        {error && <div role="alert">{error}</div>}
        <button
          type="submit"
          className="gp-btn"
          disabled={busy || !ready || !consent || code.length !== 10}
        >
          {busy ? "در حال پردازش…" : "ارسال برای بررسی"} <ArrowLeft />
        </button>
      </fieldset>
    </form>
  );
}
