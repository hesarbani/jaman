"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  CircleHelp,
  UserRound,
  ShieldCheck,
  X,
  RefreshCw,
  LoaderCircle,
  AlertCircle,
  LockKeyhole,
} from "lucide-react";
import { client,resetDemoSession } from "../../../../../Web/session";
import PanelLogin from "../../../../../Web/PanelLogin";

const production = process.env.NODE_ENV === "production";
const fixtures = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_JAMAN_FIXTURES === "1";
const api = production ? "/internal" : (process.env.NEXT_PUBLIC_JAMAN_API ?? "http://localhost:4000");
const recovery = process.env.NEXT_PUBLIC_ADMIN_RECOVERY_URL;
function destination() {
  const url = new URLSearchParams(location.search).get("returnTo");
  if (!url?.startsWith("/") || url.startsWith("//") || url.includes("\\")) return "/";
  const target = new URL(url, location.origin);
  return target.origin === location.origin &&
    !target.pathname.startsWith("//") &&
    !target.pathname.startsWith("/admin/login") &&
    !target.pathname.startsWith("/internal/") &&
    !target.searchParams.has("state")
    ? target.pathname + target.search
    : "/";
}
export default function Login() {
  const [mode, setMode] = useState<"loading" | "offline" | "demo" | "identity" | "public" | "otp">("loading");
  const [username, setUsername] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);
  const [retry, setRetry] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(location.search);
    const reason = params.get("reason");
    setMode("loading");
    setError(reason === "failed" ? "ورود کامل نشد. دوباره تلاش کنید یا از راهنمای ورود کمک بگیرید." : "");
    setLogoutFailed(reason === "logout");
    if (reason === "limited" && retry === 0) {
      setError("تعداد تلاش‌ها زیاد است. یک دقیقه دیگر دوباره تلاش کنید.");
      setSeconds(60);
    }
    async function check() {
      try {
        const result = await client(api, "")<{ demo: boolean; publicOnly?: boolean; panelOtp?: boolean }>("mode");
        if (!active) return;
        if (result.publicOnly === true) {
          setMode("public");
          return;
        }
        if (production && location.protocol !== "https:") {
          setError("برای ورود به مدیریت، صفحه را با HTTPS باز کنید.");
          setMode("offline");
          return;
        }
        if (typeof result.demo !== "boolean" || (!fixtures && result.demo)) throw Error();
        setMode(result.demo ? "demo" : result.panelOtp ? "otp" : "identity");
        if (fixtures && result.demo) setUsername("admin");
      } catch {
        if (active) setMode("offline");
      }
    }
    function restore(e: PageTransitionEvent) {
      if (e.persisted) setBusy(false);
    }
    window.addEventListener("pageshow", restore);
    void check();
    return () => {
      active = false;
      window.removeEventListener("pageshow", restore);
    };
  }, [retry]);
  useEffect(() => {
    if (!seconds) return;
    const id = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [seconds]);
  function showHelp(isHelp: boolean) {
    setHelp(isHelp);
    dialog.current?.showModal();
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || seconds || mode === "loading" || mode === "public") return;
    if (mode === "offline") {
      if (production && location.protocol === "http:") {
        location.replace("https://" + location.hostname + "/admin/login");
        return;
      }
      setRetry((n) => n + 1);
      return;
    }
    const name = username.trim();
    if (!name || /[\s\u0000-\u001f]/.test(name)) {
      setError("نام کاربری را بدون فاصله وارد کنید.");
      field.current?.focus();
      return;
    }
    setError("");
    setBusy(true);
    try {
      if (fixtures && mode === "demo") {
        if (name !== "admin" && name !== "operator") {
          setError("ورود به حساب ممکن نیست.");
          field.current?.focus();
          setBusy(false);
          return;
        }
        resetDemoSession();
        const data = await client(api, name)<{ me: { role: string } }>("workspace");
        if (data.me.role !== "admin") throw Error();
        sessionStorage.setItem("demo-admin", name);
        location.replace(destination());
      } else {
        await (await import("../../../../../Web/identity")).beginLogin(destination(), name);
      }
    } catch (e) {
      if (e instanceof Error && e.message.includes("تعداد درخواست")) setSeconds(60);
      setError("ورود انجام نشد. اتصال خود را بررسی و دوباره تلاش کنید.");
      setBusy(false);
    }
  }
  const loading = busy || mode === "loading";
  return (
    <main className="manager-access">
      <section className="access-pane">
        <header>
          <div className="access-logo">
            <svg viewBox="0 0 56 56" fill="none" aria-hidden="true">
              <circle cx="28" cy="28" r="26" fill="#006449" />
              <g stroke="white" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">
                <path d="M8 34 22 17l7 8 5-6 14 15M14 37q12-8 28 0M19 41q9-4 18 0" />
                <path d="m18 23 4 2 4-2" />
              </g>
              <circle cx="35" cy="13" r="2.4" fill="#f2d89e" />
            </svg>
            جامان
          </div>
          <button type="button" onClick={() => showHelp(true)}>
            <CircleHelp />
            راهنمای ورود
          </button>
        </header>
        <div className="access-body">
          {mode === "otp" ? <PanelLogin role="admin" back={destination()} /> : mode === "public" ? (
            <section role="status">
              <div className="access-emblem"><ShieldCheck /></div>
              <h1>ورود به پنل مدیریت</h1>
              <p>جامان در حالت نمایش عمومی است. ورود مدیران هنوز فعال نشده است.</p>
              <button type="button" className="access-submit" onClick={() => setRetry(n => n + 1)}>بررسی دوباره</button>
            </section>
          ) : <form onSubmit={submit} noValidate aria-busy={loading}>
            <div className="access-emblem">
              <ShieldCheck />
            </div>
            <h1>ورود به پنل مدیریت</h1>
            <p>برای ادامه، نام کاربری مدیر را وارد کنید.</p>
            <div className="access-input">
              <label htmlFor="manager-name">نام کاربری</label>
              <div>
                <UserRound />
                <input
                  ref={field}
                  id="manager-name"
                  name="username"
                  value={username}
                  required
                  placeholder="نام کاربری خود را وارد کنید"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  dir="auto"
                  maxLength={160}
                  disabled={loading || mode === "offline"}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setError("");
                  }}
                  aria-describedby="login-message"
                />
              </div>
            </div>
            <div id="login-message" aria-live="polite">
              {logoutFailed && (
                <p role="alert">
                  خروج از حساب تأیید نشد.{" "}
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const r = await fetch("/internal/session", { method: "DELETE" });
                        if (r.ok) location.replace("/admin/login");
                        else throw Error();
                      } catch {
                        setError("ارتباط با سرور برقرار نشد.");
                      }
                    }}
                  >
                    تلاش دوباره برای خروج
                  </button>
                </p>
              )}
              {mode === "offline" ? (
                <p role="alert">
                  <AlertCircle />
                  {error || "اتصال به سرویس جامان برقرار نشد. دسترسی سرور وب به API را بررسی کنید."}
                </p>
              ) : (
                error && (
                  <p role="alert">
                    <AlertCircle />
                    {error}
                  </p>
                )
              )}
            </div>
            <button className="access-submit" type="submit" disabled={loading || !!seconds}>
              {seconds
                ? "تلاش مجدد تا " + seconds.toLocaleString("fa-IR") + " ثانیه"
                : busy
                  ? "در حال ورود…"
                  : mode === "loading"
                    ? "در حال اتصال…"
                    : mode === "offline"
                      ? (production && location.protocol === "http:" ? "باز کردن با HTTPS" : "تلاش مجدد")
                      : "ادامه ورود امن"}
              {loading ? (
                <LoaderCircle className="access-spin" />
              ) : mode === "offline" ? (
                <RefreshCw />
              ) : (
                <ArrowLeft />
              )}
            </button>
            <button type="button" className="access-recovery" onClick={() => showHelp(false)}>
              بازیابی دسترسی به حساب
            </button>
            <div className="access-info">
              <LockKeyhole />
              <div>
                <strong>تأیید دومرحله‌ای</strong>
                <p>پس از ورود به سامانهٔ احراز هویت، هویت خود را با روش دوم تأیید کنید.
                </p>
              </div>
            </div>
          </form>}
        </div>
        <footer>سامانه مدیریت اقامتگاه‌های جامان</footer>
      </section>
      <div className="access-scene" aria-hidden="true" />
      <dialog
        ref={dialog}
        aria-labelledby="access-help"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div>
          <header>
            <h2 id="access-help">{help ? "راهنمای ورود مدیران" : "بازیابی دسترسی"}</h2>
            <button aria-label="بستن" onClick={() => dialog.current?.close()}>
              <X />
            </button>
          </header>
          {help ? (
            <ol>
              <li>نام کاربری سازمانی خود را وارد کنید.</li>
              <li>در صفحهٔ سرویس هویت، با حساب مدیر وارد شوید و مرحلهٔ دوم را تکمیل کنید.</li>
              <li>اگر به روش تأیید دسترسی ندارید، بازیابی دسترسی را انتخاب کنید.</li>
            </ol>
          ) : (
            <>
              <p>
                برای بازیابی رمز یا تغییر دستگاه تأیید، از سرویس هویت سازمان استفاده کنید. اگر به آن دسترسی
                ندارید، با مسئول امنیت سامانه تماس بگیرید.
              </p>
              {recovery?.startsWith("https://") && (
                <a href={recovery} rel="noreferrer">
                  رفتن به سرویس بازیابی <ArrowLeft />
                </a>
              )}
            </>
          )}
        </div>
      </dialog>
    </main>
  );
}
