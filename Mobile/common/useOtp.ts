import { useEffect, useState, type MutableRefObject } from "react";
import { client, digits, type Role } from "../../Shared/stays";

type Challenge = { challenge: string; expiresIn: number; retryAfter: number; demoCode?: string };
type SessionToken = { token: string; expiresUtc: string };

export function useOtp(
  role: Role,
  call: ReturnType<typeof client>,
  check: () => Promise<void>,
  accept: (token: string, deadline: number) => Promise<void>,
  locked: MutableRefObject<boolean>,
) {
  const panel = role !== "guest";
  const [signup, setSignup] = useState(false);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [ticket, setTicket] = useState<{ id: string; expires: number }>();
  const [cooldown, setCooldown] = useState<{ phone: string; until: number }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, tick] = useState(Date.now);
  const retry = cooldown?.phone === phone ? Math.max(0, Math.ceil((cooldown.until - now) / 1000)) : 0;
  const left = ticket ? Math.max(0, Math.ceil((ticket.expires - now) / 1000)) : 0;
  const timing = (cooldown?.until ?? 0) > now || left > 0;
  useEffect(() => {
    if (!timing) return;
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [timing]);

  const route = "auth/otp/" + (panel ? role + "/" : "") + (signup ? "signup/" : "");
  function reset() {
    setTicket(undefined);
    setCode("");
    setPassword("");
    setError("");
  }
  const canSend = /^09\d{9}$/.test(phone) && !retry;
  const canVerify =
    !!ticket &&
    left > 0 &&
    /^\d{6}$/.test(code) &&
    (!panel || (password.trim().length > 0 && password.length >= 12 && password.length <= 128));
  async function submit(resend = false) {
    const verify = ticket && !resend;
    if (locked.current || (verify ? !canVerify : !canSend)) return;
    if (verify && ticket.expires <= Date.now()) {
      tick(Date.now());
      return;
    }
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      if (!verify) {
        await check();
        const started = Date.now();
        const result = await call<Challenge>(route + "request", { phone });
        if (!result.challenge || result.demoCode != null || !(result.expiresIn > 0))
          throw Error("پاسخ سرویس پیامک معتبر نیست.");
        reset();
        setTicket({ id: result.challenge, expires: started + result.expiresIn * 1000 });
        setCooldown({ phone, until: Date.now() + (result.retryAfter || 60) * 1000 });
      } else {
        const result = await call<SessionToken>(route + "verify", {
          phone,
          challenge: ticket.id,
          code,
          ...(panel ? { password } : {}),
        });
        reset();
        const deadline = Date.parse(result.expiresUtc);
        if (!result.token || !Number.isFinite(deadline) || deadline <= Date.now())
          throw Error("زمان نشست معتبر نیست.");
        await accept(result.token, deadline);
      }
    } catch (e) {
      const seconds = (e as { retryAfter?: number }).retryAfter;
      if (seconds) setCooldown({ phone, until: Date.now() + seconds * 1000 });
      if (verify) setCode("");
      setError(seconds ? "" : (e as Error).message);
    } finally {
      tick(Date.now());
      locked.current = false;
      setBusy(false);
    }
  }
  return {
    signup,
    phone,
    password,
    code,
    panel,
    busy,
    error,
    ticket,
    left,
    retry,
    reset,
    canSend,
    canVerify,
    submit,
    setPassword,
    toggle: () => {
      if (!locked.current && role === "host") {
        reset();
        setSignup(!signup);
      }
    },
    changePhone: (text: string) => {
      setError("");
      setPhone(digits(text).replace(/[\s()-]/g, ""));
    },
    changeCode: (text: string) => setCode(digits(text).replace(/\D/g, "")),
  };
}
