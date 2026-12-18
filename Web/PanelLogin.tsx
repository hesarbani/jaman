"use client";
import { useEffect, useState, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";
import { client } from "./session";

const production = process.env.NODE_ENV === "production";
const api = production ? "/internal" : (process.env.NEXT_PUBLIC_JAMAN_API ?? "http://localhost:4000");
const digits = (value: string) => value.replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) % 16)).replace(/[\s()-]/g,"");
type Ticket = { challenge: string; expiresIn: number; retryAfter: number; started: number };

export default function PanelLogin({ role, back, signup = false }: { role: "admin" | "host"; back: string; signup?: boolean }) {
  const [phone, setPhone] = useState("");
  const [ticket, setTicket] = useState<Ticket>();
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, tick] = useState(Date.now);
  const [limit, setLimit] = useState<{phone:string; until:number}>();
  const remaining = limit && limit.phone === phone ? Math.max(0, Math.ceil((limit.until - now) / 1000)) : 0;
  useEffect(() => {
    if (!ticket && !remaining) return;
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticket, remaining > 0]);
  const age = ticket ? Math.floor((now - ticket.started) / 1000) : 0;
  const wait = Math.max(remaining, ticket ? ticket.retryAfter - age : 0);
  const expired = !!ticket && age >= ticket.expiresIn;
  const path = (production ? "auth/otp/" : "auth/otp/" + role + "/") + (signup ? "signup/" : "");
  const inputStyle = { width:"100%", border:"1px solid #b6d2c9", borderRadius:12, padding:"12px 16px", marginTop:6, font:"inherit" };
  async function send() {
    if (busy || wait) return;
    setBusy(true);
    setError("");
    try {
      const result = await client(api, "")<Ticket>(path + "request", { phone });
      setCode("");
      setPassword("");
      const started = Date.now();
      tick(started);
      setTicket({ ...result, started });
    } catch (e) {
      const seconds = (e as {retryAfter?:number}).retryAfter;
      if (seconds) {
        const start = Date.now();
        tick(start);
        setLimit({phone, until:start + seconds * 1000});
      } else setError((e as Error).message);
    }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ticket) return send();
    if (busy || expired) return;
    setBusy(true);
    setError("");
    try {
      const result = await client(api, "")<{token:string}>(path + "verify", {phone, challenge:ticket.challenge, code, password});
      if (!production) sessionStorage.setItem(role + "-otp-token", result.token);
      location.replace(back);
    } catch {
      setError("ورود انجام نشد. رمز عبور، کد پیامک و زمان اعتبار آن را بررسی کنید.");
      setBusy(false);
    }
  }
  return <form className={role === "host" ? "panel stack" : undefined} onSubmit={submit}
    style={{ display:"grid", gap:14, textAlign:"right" }} aria-busy={busy}>
    <div className="access-emblem"><ShieldCheck size={34} /></div>
    <h1>{signup ? "ثبت‌نام مالک" : role === "admin" ? "ورود به پنل مدیریت" : "ورود به پنل مالک"}</h1>
    {!ticket ? <>
      <p>{signup ? "شماره همراه خود را برای تأیید مالکیت شماره وارد کنید." : "شماره همراه ثبت‌شده برای این پنل را وارد کنید."}</p>
      <label>شماره همراه
        <input style={inputStyle} type="tel" dir="ltr" autoComplete="tel" placeholder="09xxxxxxxxx"
          pattern="09[0-9]{9}" required maxLength={11} value={phone} disabled={busy}
          onChange={e => setPhone(digits(e.target.value))} />
      </label>
    </> : <>
      {signup ? <p>کد پیامک‌شده به <bdi>{phone}</bdi> را وارد کنید و یک رمز حداقل ۱۲ نویسه‌ای بسازید. اگر قبلاً ثبت‌نام کرده‌اید از صفحهٔ ورود استفاده کنید.</p> :
        <p>اگر شمارهٔ <bdi>{phone}</bdi> برای این پنل ثبت شده باشد، کد ورود را دریافت می‌کنید.</p>}
      <label>کد شش‌رقمی پیامک
        <input style={inputStyle} dir="ltr" inputMode="numeric" autoComplete="one-time-code" value={code}
          onChange={e => setCode(digits(e.target.value))} pattern="[0-9]{6}" maxLength={6} required />
      </label>
      <label>{signup ? "انتخاب رمز عبور" : "رمز عبور پنل"}
        <input style={inputStyle} type="password" dir="auto" minLength={12} autoComplete={signup ? "new-password" : "current-password"} value={password}
          onChange={e => setPassword(e.target.value)} required maxLength={128} />
      </label>
      {expired && <p role="status">زمان اعتبار کد تمام شد. کد جدید بگیرید.</p>}
    </>}
    {error && <p role="alert" style={{color:"#ae270e"}}>{error}</p>}
    <button className={role === "admin" ? "access-submit" : "primary"} disabled={busy || expired || (!ticket && wait > 0)}>
      {busy ? "لطفاً صبر کنید…" : ticket ? signup ? "ثبت‌نام و ادامهٔ احراز هویت" : "تأیید و ورود" : wait ? "درخواست کد تا " + wait.toLocaleString("fa-IR") + " ثانیه دیگر" : "دریافت کد ورود"}
    </button>
    {ticket && <div style={{display:"flex",justifyContent:"space-between"}}>
      <button type="button" disabled={busy || wait > 0} onClick={send}>
        {wait ? "ارسال مجدد تا " + wait.toLocaleString("fa-IR") + " ثانیه" : "ارسال مجدد"}
      </button>
      <button type="button" disabled={busy} onClick={() => {setTicket(undefined);setError("");setPassword("");setCode("");}}>ویرایش شماره</button>
    </div>}
    {role === "host" && <a href={signup ? "/" : "/host/register"}>{signup ? "ورود به حساب مالک" : "ثبت‌نام به‌عنوان مالک جدید"}</a>}
  </form>;
}
