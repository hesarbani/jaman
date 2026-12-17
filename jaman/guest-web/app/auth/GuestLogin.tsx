"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  House,
  MessageSquareText,
  Smartphone,
  ShieldCheck,
  PenLine,
  RefreshCw,
} from "lucide-react";
import { client } from "../../../../Web/session";
import { fa } from "../../../../Shared/stays";
import homes from "../../../../Documentation/Web-User/1.png";
import "./guest-login.css";

const production = process.env.NODE_ENV === "production";
const api = production ? "/internal" : (process.env.NEXT_PUBLIC_JAMAN_API ?? "http://localhost:4000");
const storage = "guest-login-pending";
type Ticket = { challenge: string; expiresIn: number; retryAfter: number; demoCode?: string };
type Pending = Ticket & { phone: string; started: number; back: string };
const digits = (s: string) =>
  s.replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16)).replace(/[\s()-]/g, "");
function destination(path: string | null) {
  try {
    const u = new URL(path || "/", location.origin);
    if (
      u.origin === location.origin &&
      !u.username &&
      !u.password &&
      !/^\/(auth|internal)(\/|$)/.test(u.pathname)
    )
      return u.href;
  } catch {}
  return location.origin + "/";
}
const clock = (s: number) => [Math.floor(s / 60), s % 60].map((n) => fa(n).padStart(2, "۰")).join(":");
export default function GuestLogin({ verify }: { verify: boolean }) {
  const [access, setAccess] = useState(production ? "checking" : "ready");
  useEffect(() => {
    if (!production) return;
    let active = true;
    client(api, "")<{publicOnly?: boolean}>("mode").then(mode => {
      if (active) setAccess(mode.publicOnly ? "public" : location.protocol === "https:" ? "ready" : "https");
    }).catch(() => { if (active) setAccess("offline"); });
    return () => {active=false};
  }, []);
  const [phone, setPhone] = useState(""),
    [code, setCode] = useState(""),
    [pending, setPending] = useState<Pending>();
  const [now, tick] = useState(0),
    [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [ready, init] = useState(false);
  const back = useRef("/"),
    input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    try {
      const params = new URLSearchParams(location.search);
      let p = JSON.parse(sessionStorage.getItem(storage) || "null") as Pending | null;
      if (p && Date.now() - p.started > 15 * 60 * 1000) {
        sessionStorage.removeItem(storage);
        p = null;
      }
      back.current = destination(params.get("returnTo") ?? p?.back ?? null);
      if (verify) {
        if (!p || !p.challenge || !p.phone || !p.started) {
          location.replace("/auth/login");
          return;
        }
        setPending(p);
        tick(Date.now());
      }
      if (p) setPhone(p.phone);
      init(true);
    } catch {
      warn("ذخیره‌سازی مرورگر را برای ورود فعال کنید.");
    }
    if (!verify) return;
    const timer = window.setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [verify]);
  useEffect(() => {
    if (ready) input.current?.focus();
  }, [ready]);
  const elapsed = pending ? Math.max(0, Math.floor((now - pending.started) / 1000)) : 0;
  const remaining = Math.max(0, (pending?.expiresIn ?? 0) - elapsed),
    retry = Math.max(0, (pending?.retryAfter ?? 0) - elapsed);
  async function send() {
    const mobile = digits(phone).replace(/^(\+98|0098|98)9/, "09");
    if (!/^09[0-9]{9}$/.test(mobile)) {
      warn("شماره همراه ۱۱ رقمی را با ۰۹ وارد کنید.");
      input.current?.focus();
      return;
    }
    wait(true);
    warn("");
    try {
      const started = Date.now();
      const result = await client(api, "")<Ticket>("auth/otp/request", { phone: mobile });
      if (result.demoCode && !(process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_JAMAN_FIXTURES === "1")) throw Error("سرویس ارسال پیامک در دسترس نیست.");
      const current = { ...result, started, phone: mobile, back: back.current };
      sessionStorage.setItem(storage, JSON.stringify(current));
      if (!verify) {
        location.assign("/auth/otp");
        return;
      }
      setPending(current);
      tick(Date.now());
      setCode("");
      input.current?.focus();
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function submit() {
    if (!pending || !remaining || code.length !== 6) return;
    wait(true);
    warn("");
    try {
      const result = await client(api, "")<{ token: string } | undefined>("auth/otp/verify", {
        phone: pending.phone,
        challenge: pending.challenge,
        code,
      });
      if (!production) {
        if (!result?.token) throw Error("نشست ایجاد نشد.");
        sessionStorage.setItem("guest-otp-token", result.token);
        if (process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_JAMAN_FIXTURES === "1") sessionStorage.setItem("demo-guest", "out");
      }
      sessionStorage.removeItem(storage);
      location.replace(destination(back.current));
    } catch (e) {
      warn((e as Error).message);
      setCode("");
      input.current?.focus();
      wait(false);
    }
  }
  return (
    <main className="gl">
      <article>
        <div
          className="gl-banner"
          style={{
            backgroundImage: "linear-gradient(90deg,transparent 15%,#002b28bb),url(" + homes.src + ")",
          }}
        >
          <a href="/">
            <House /> جامان
          </a>
          <span>رزرو اقامتگاه در سراسر ایران</span>
        </div>
        {access !== "ready" ? <form onSubmit={e=>e.preventDefault()}>
          <h1>ورود یا ثبت‌نام مسافر</h1>
          <p role="status">{access==="checking" ? "در حال بررسی ورود…" : access==="public"
            ? "در حال حاضر فقط مشاهدهٔ اقامتگاه‌ها فعال است. ورود و ثبت رزرو هنوز فعال نشده‌اند."
            : access==="https" ? "برای ورود به اتصال امن HTTPS نیاز است." : "بررسی سرویس ورود ممکن نشد."}</p>
          {access==="https" && <a href={"https://"+location.host+location.pathname+location.search}>ادامه با اتصال امن</a>}
          {access!=="checking" && <a href={back.current.replace("/checkout/","/properties/")}>بازگشت به سایت</a>}
        </form> : <form
          onSubmit={(e) => {
            e.preventDefault();
            if (ready && !busy) void (verify ? submit() : send());
          }}
        >
          <div className="gl-step">
            <span>{verify ? <MessageSquareText /> : <Smartphone />}</span>
            <small>مرحله {verify ? "۲" : "۱"} از ۲</small>
          </div>
          <h1>{verify ? "کد تأیید را وارد کنید" : "ورود یا ثبت‌نام مسافر"}</h1>
          {!verify ? (
            <>
              <p>برای ادامه، کد یک‌بارمصرف به شماره همراه شما ارسال می‌شود.</p>
              <label htmlFor="mobile">شماره همراه</label>
              <input
                id="mobile"
                ref={input}
                dir="ltr"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                maxLength={22}
                placeholder="09xx xxx xxxx"
                value={phone}
                readOnly={busy}
                onChange={(e) => {
                  setPhone(digits(e.target.value));
                  warn("");
                }}
              />
              <button className="gl-submit" disabled={!ready || busy || !phone}>
                {busy ? "در حال ارسال…" : "دریافت کد پیامکی"} <ArrowLeft />
              </button>
              <small>اگر حساب ندارید، با تأیید شماره همراه حساب مسافری شما ساخته می‌شود.</small>
              {ready && (
                <a href={back.current} className="gl-link">
                  <ArrowRight /> بازگشت
                </a>
              )}
            </>
          ) : (
            pending && (
              <>
                <p>
                  {process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_JAMAN_FIXTURES === "1" && pending.demoCode ? "شماره آزمایشی" : "کد ۶ رقمی ارسال شد به"}{" "}
                  <bdi dir="ltr">{pending.phone}</bdi>
                </p>
                <a className="gl-link" href="/auth/login">
                  <PenLine /> ویرایش شماره همراه
                </a>
                <div className="gl-time">
                  <label htmlFor="otp">کد پیامکی</label>
                  <span>
                    {remaining ? (
                      <>
                        {"اعتبار کد "}
                        <bdi dir="ltr">{clock(remaining)}</bdi>
                      </>
                    ) : (
                      "کد منقضی شد"
                    )}
                  </span>
                </div>
                <input
                  id="otp"
                  ref={input}
                  dir="ltr"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={12}
                  value={code}
                  readOnly={busy || !remaining}
                  onChange={(e) => {
                    setCode(digits(e.target.value).replace(/\D/g, "").slice(0, 6));
                    warn("");
                  }}
                />
                {process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_JAMAN_FIXTURES === "1" && pending.demoCode && remaining > 0 && (
                  <small className="gl-demo">
                    کد محیط آزمایشی <bdi dir="ltr">{pending.demoCode}</bdi> • پیامک واقعی ارسال نمی‌شود.
                  </small>
                )}
                <button className="gl-submit" disabled={busy || !remaining || code.length !== 6}>
                  {busy ? "لطفاً صبر کنید…" : "تأیید و ورود"} <ArrowLeft />
                </button>
                <button className="gl-link" type="button" disabled={busy || retry > 0} onClick={send}>
                  <RefreshCw />
                  ارسال مجدد کد {retry > 0 && "تا " + fa(retry) + " ثانیه دیگر"}
                </button>
              </>
            )
          )}
          {error && <div role="alert">{error}</div>}
        </form>}
      </article>
      <footer>
        <ShieldCheck />
        کد ورود را در اختیار هیچ‌کس قرار ندهید.
      </footer>
    </main>
  );
}
