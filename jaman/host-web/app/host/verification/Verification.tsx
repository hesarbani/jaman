"use client";
import {matchesList} from "../../../../../Shared/stays";
import {ListSearch} from "../../../../../Web/ListFilters";
import { useEffect, useState, useRef } from "react";
import {
  BadgeCheck,
  Clock3,
  ShieldCheck,
  FileCheck2,
  UserRound,
  RefreshCw,
  LockKeyhole,
  Upload,
  ChevronLeft,
} from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import "./verification.css";
type Row = { id: string; status: string; submittedUtc: string; reviewedUtc?: string; reason?: string };
type State = {
  verified: boolean;
  revision: number;
  demo: boolean;
  ready: boolean;
  phoneReady: boolean;
  phone?: string;
  business?: string;
  selfService: boolean;
  history: Row[];
};
const path = "host/verification";
const statuses: Record<string, string> = {
  pending: "در انتظار بررسی",
  approved: "تأیید شده",
  rejected: "نیاز به اصلاح",
  none: "تکمیل نشده",
};
const digits = (s: string) => s.replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16));
const stamp = (v: string) =>
  new Date(v.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "short",
    timeStyle: "short",
  });
type Read = Pick<Props, "read">;
function status(s: State) {
  return s.verified ? "approved" : (s.history[0]?.status ?? "none");
}
export function HostBadge({ read }: Read) {
  const [state, set] = useState<State>();
  useEffect(() => {
    let live = true;
    const update = () =>
      read<State>(path)
        .then((x) => {
          if (live) set(x);
        })
        .catch(() => {});
    void update();
    const timer = setInterval(() => {
      if (!document.hidden) void update();
    }, 60000);
    return () => {
      clearInterval(timer);
      live = false;
    };
  }, [read]);
  return (
    <a className="hv-badge" href="/host/verification">
      <BadgeCheck size={15} />
      {state ? (state.verified ? "میزبان تأیید شده" : statuses[status(state)]) : "احراز هویت"}
    </a>
  );
}
function encode(canvas: HTMLCanvasElement) {
  const bytes = canvas.getContext("2d")!.getImageData(0, 0, 800, 500).data;
  let s = "";
  for (let i = 0; i < bytes.length; i += 4) s += String.fromCharCode(bytes[i], bytes[i + 1], bytes[i + 2]);
  return btoa(s);
}
export default function Verification({ read }: Read) {
  const [query,searchHistory]=useState("");
  const [s, set] = useState<State>(),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [step, next] = useState(0);
  const [name, rename] = useState(""),
    [birth, born] = useState(""),
    [business, brand] = useState(""),
    [code, id] = useState(""),
    [kind, type] = useState("national"),
    [image, ready] = useState(false);
  const ref = useRef<HTMLCanvasElement>(null);
  const [tick, refresh] = useState(0);
  const initialized = useRef(false);
  useEffect(() => {
    let live = true;
    fail("");
    read<State>(path).then(
      (x) => {
        if (live && !initialized.current) {
          brand(x.business ?? "");
          initialized.current = true;
        }
        if (live) set(x);
      },
      (e) => {
        if (live) fail(e.message);
      },
    );
    return () => {
      live = false;
    };
  }, [read, tick]);
  useEffect(() => {
    if (s?.history[0]?.status !== "pending") return;
    const timer = setInterval(() => {
      if (!document.hidden) refresh((x) => x + 1);
    }, 30000);
    return () => clearInterval(timer);
  }, [s]);
  async function upload(file?: File) {
    ready(false);
    fail("");
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 5242880) {
      fail("تصویر باید JPG یا PNG و حداکثر ۵ مگابایت باشد.");
      return;
    }
    lock(true);
    try {
      const bitmap = await createImageBitmap(file);
      try {
        if (bitmap.width < 480 || bitmap.height < 280 || bitmap.width * bitmap.height > 26000000)
          throw Error();
        const ctx = ref.current!.getContext("2d")!;
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, 800, 500);
        const scale = Math.min(800 / bitmap.width, 500 / bitmap.height),
          w = bitmap.width * scale,
          h = bitmap.height * scale;
        ctx.drawImage(bitmap, (800 - w) / 2, (500 - h) / 2, w, h);
        ready(true);
      } finally {
        bitmap.close();
      }
    } catch {
      fail("تصویر معتبر نیست. عکس روشن و خوانا با ابعاد حداقل ۴۸۰ در ۲۸۰ انتخاب کنید.");
    } finally {
      lock(false);
    }
  }
  if (!s)
    return (
      <div className="panel">
        {error || "در حال دریافت اطلاعات مالک…"}
        {error && <button onClick={() => refresh((x) => x + 1)}>تلاش مجدد</button>}
      </div>
    );
  const st = status(s),
    current = s.history[0],
    editable = st === "none" || st === "rejected";
  return (
    <div className="hv stack">
      <div className="panel hv-head">
        <div className="hv-symbol">
          <ShieldCheck />
        </div>
        <div>
          <h3>وضعیت هویت · {statuses[st]}</h3>
          <p>
            {s.verified
              ? "هویت شما تأیید شده است. می‌توانید چند اقامتگاه را از همین حساب مدیریت کنید."
              : st === "pending"
                ? "مدرک به کارشناس ارسال شده است. نتیجه در این صفحه و اعلان‌های شما ثبت می‌شود."
                : "اطلاعات را مطابق مدرک هویتی خود وارد کنید."}
          </p>
        </div>
        <button type="button" onClick={() => refresh((x) => x + 1)}>
          <RefreshCw size={17} />
          تازه‌سازی
        </button>
      </div>
      {(process.env.NODE_ENV === "development" && s.demo) && (
        <div className="hv-alert">
          حساب آزمایشی · از مدرک و اطلاعات واقعی استفاده نکنید. تأیید پیامکی در این محیط شبیه‌سازی می‌شود.
        </div>
      )}
      {st === "rejected" && (
        <div className="hv-alert">
          <strong>دلیل اصلاح</strong>
          <p>{current.reason}</p>
        </div>
      )}
      {!s.ready && (
        <div role="alert" className="hv-alert">
          ذخیره امن مدارک روی سرور آماده نیست.
        </div>
      )}
      {!s.phoneReady && (
        <div role="alert" className="hv-alert">
          شماره همراه تأیید نشده یا با حساب شما مطابقت ندارد. دوباره با شماره ثبت‌شده وارد شوید.
        </div>
      )}
      {s.verified && (
        <a className="link" href="/properties/new">
          ثبت اقامتگاه جدید
        </a>
      )}
      {editable && s.ready && s.phoneReady && (
        <div className="hv-grid">
          <form
            className="panel stack"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              fail("");
              if (step === 0) {
                if (
                  !/^[0-9]{10}$/.test(code) ||
                  !/^\d{4}\/\d{2}\/\d{2}$/.test(birth) ||
                  !name.trim().includes(" ")
                ) {
                  fail("نام کامل، کد ملی ده‌رقمی و تاریخ شمسی را بررسی کنید.");
                  return;
                }
                next(1);
                return;
              }
              if (!image) {
                fail("تصویر مدرک را انتخاب کنید.");
                return;
              }
              if (step === 1) {
                next(2);
                return;
              }
              lock(true);
              try {
                await read(
                  path,
                  {
                    revision: s.revision,
                    name,
                    nationalId: code,
                    birth,
                    business,
                    kind,
                    pixels: encode(ref.current!),
                    consent: true,
                  },
                  "PUT",
                );
                location.replace("/host/verification");
              } catch (e) {
                fail((e as Error).message);
                lock(false);
              }
            }}
          >
            <div className="hv-steps">
              {["اطلاعات مالک", "مدرک هویتی", "بازبینی و ارسال"].map((x, i) => (
                <div
                  key={x}
                  className={step >= i ? "on" : ""}
                  aria-current={step === i ? "step" : undefined}
                >
                  {(i + 1).toLocaleString("fa-IR")} · {x}
                </div>
              ))}
            </div>
            {step === 0 && (
              <>
                <h3>
                  <UserRound />
                  مشخصات فردی
                </h3>
                <div className="hv-pair">
                  <label>
                    نام و نام خانوادگی
                    <input
                      name="ownerName"
                      autoComplete="name"
                      required
                      maxLength={100}
                      value={name}
                      onChange={(e) => rename(e.target.value)}
                    />
                  </label>
                  <label>
                    شماره همراه
                    <input dir="ltr" readOnly value={(process.env.NODE_ENV === "development" && s.demo) ? "09•••••••••" : s.phone || ""} />
                  </label>
                  <label>
                    کد ملی
                    <input
                      dir="ltr"
                      required
                      autoComplete="off"
                      name="nationalId"
                      maxLength={10}
                      inputMode="numeric"
                      value={code}
                      onChange={(e) => id(digits(e.target.value))}
                    />
                  </label>
                  <label>
                    تاریخ تولد شمسی
                    <input
                      dir="ltr"
                      required
                      name="birth"
                      maxLength={10}
                      placeholder="1370/04/12"
                      value={birth}
                      onChange={(e) => born(digits(e.target.value))}
                    />
                  </label>
                </div>
                <label>
                  نام مجموعه (اختیاری)
                  <input
                    name="business"
                    maxLength={120}
                    value={business}
                    onChange={(e) => brand(e.target.value)}
                  />
                </label>
              </>
            )}
            {step === 1 && (
              <>
                <h3>
                  <Upload />
                  تصویر مدرک هویتی
                </h3>
                <label>
                  نوع مدرک
                  <select
                    name="kind"
                    value={kind}
                    onChange={(e) => {
                      type(e.target.value);
                      ready(false);
                    }}
                  >
                    <option value="national">روی کارت ملی</option>
                    <option value="birth">صفحه نخست شناسنامه</option>
                  </select>
                </label>
                <label className="hv-drop">
                  تصویر JPG یا PNG تا ۵ مگابایت
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    disabled={busy}
                    onChange={(e) => void upload(e.target.files?.[0])}
                  />
                </label>
              </>
            )}
            {step === 2 && (
              <>
                <h3>
                  <FileCheck2 />
                  بازبینی درخواست
                </h3>
                <p>
                  {name} · {business}
                </p>
                <p>
                  کد ملی ‌ <bdi>{code}</bdi> · تولد ‌ <bdi>{birth}</bdi> ·{" "}
                  {kind === "national" ? "کارت ملی" : "شناسنامه"}
                </p>
              </>
            )}
            <canvas
              ref={ref}
              width={800}
              height={500}
              hidden={step === 0 || !image}
              aria-label="پیش‌نمایش مدرک"
            />
            {step === 2 && (
              <label className="hv-check">
                <input name="consent" type="checkbox" required />
                اطلاعات متعلق به من و صحیح است. با نگهداری رمزگذاری‌شده مدرک و بررسی توسط کارشناس مجاز جامان
                موافقم.
              </label>
            )}
            {error && (
              <div className="hv-alert" role="alert">
                {error}
              </div>
            )}
            <div className="hv-buttons">
              {step > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    fail("");
                    next(step - 1);
                  }}
                >
                  مرحله قبل
                </button>
              )}
              <button type="submit" className="primary" disabled={busy}>
                {busy ? "در حال پردازش…" : step === 2 ? "ارسال برای بررسی" : "ادامه"}
                <ChevronLeft size={18} />
              </button>
            </div>
          </form>
          <div className="panel stack hv-guide">
            <h3>
              <LockKeyhole />
              راهنمای احراز هویت
            </h3>
            <p>نام و کد ملی باید با مدرک یکسان باشند.</p>
            <p>همه گوشه‌های مدرک داخل کادر و نوشته‌ها بدون بازتاب نور باشند.</p>
            <p>فقط تصویر مدرک را بارگذاری کنید. ارسال مدرک در تیکت یا پیام لازم نیست.</p>
            <a className="link" href="/support">
              ارتباط با پشتیبانی
            </a>
          </div>
        </div>
      )}
      {!editable && error && (
        <div className="hv-alert" role="alert">
          {error}
        </div>
      )}
      {!!s.history.length && (
        <div className="panel stack">
          <h3>
            <Clock3 />
            تاریخچه درخواست‌ها
          </h3>
          <ListSearch label="وضعیت یا کد پیگیری درخواست" value={query} onChange={searchHistory}/>
          {s.history.filter(r=>matchesList(query,r.id,statuses[r.status],r.reason)).map((r) => (
            <div key={r.id} className="hv-event">
              <b>{statuses[r.status]}</b>
              <span>ارسال ‌ {stamp(r.submittedUtc)}</span>
              {r.reviewedUtc && <span>بررسی ‌ {stamp(r.reviewedUtc)}</span>}
              <small>
                کد پیگیری ‌ <bdi>{r.id}</bdi>
              </small>
              {r.reason && <p>{r.reason}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
