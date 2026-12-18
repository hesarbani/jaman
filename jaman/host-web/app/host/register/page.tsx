"use client";
import { useEffect, useState } from "react";
import { House, ShieldCheck, FileCheck2, ArrowLeft, Phone } from "lucide-react";
import { client } from "../../../../../Shared/stays";
import PanelLogin from "../../../../../Web/PanelLogin";
import "../verification/verification.css";

export default function HostRegister() {
  const [demo, mode] = useState<boolean | undefined>(
      process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_JAMAN_FIXTURES === "1" ? undefined : false,
    ),
    [panel, setPanel] = useState(false),
    [signup, setSignup] = useState(false),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  const dev = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_JAMAN_FIXTURES === "1";
  const call = client(process.env.NODE_ENV === "production" ? "/internal" : process.env.NEXT_PUBLIC_JAMAN_API ?? "http://localhost:4000", "");
  useEffect(() => {
    mode(undefined);
    void call<{ demo: boolean; panelOtp?: boolean; publicOnly?:boolean }>("mode")
        .then((x) => {
          if (x.publicOnly) return fail("ثبت‌نام در حالت نمایش عمومی در دسترس نیست.");
          mode(dev && x.demo);
          setPanel(x.panelOtp === true);
        })
        .catch(() => fail("اتصال به سرور برقرار نشد."));
  }, []);
  async function begin() {
    if (panel) {
      if (process.env.NODE_ENV === "production" && location.protocol !== "https:") {
        location.replace("https://" + location.hostname + "/host/register");
        return;
      }
      setSignup(true);
      return;
    }
    lock(true);
    fail("");
    try {
      if (dev && demo) {
        const r = await call<{ token: string }>("auth/host-register", {});
        if (!r.token) throw Error();
        sessionStorage.removeItem("jaman-tab");
        sessionStorage.setItem("demo-host", r.token);
        location.assign("/host/verification");
      } else
        await (
          await import("../../../../../Web/identity")
        ).beginLogin("/host/verification", undefined, true);
    } catch {
      lock(false);
      fail("ثبت‌نام آغاز نشد. اتصال به سرویس ورود را بررسی کنید.");
    }
  }
  return (
    <main className="host-signup">
      <div className="hs-grid">
        <div className="hs-cover">
          <h2>
            <House />
            جامان ‌ | ‌ پنل میزبان
          </h2>
          <div>
            <h1>میزبان جامان شوید</h1>
            <p>همه اقامتگاه‌ها، تقویم رزرو و درآمدتان را از یک حساب مدیریت کنید.</p>
          </div>
        </div>
        {signup ? <PanelLogin role="host" signup back="/host/verification" /> : <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && demo !== undefined) void begin();
          }}
        >
          <h2>ثبت‌نام مالک</h2>
          <p>برای شروع، شماره همراهی را که در اختیار دارید در سرویس ورود تأیید کنید.</p>
          <h3>
            <Phone />
            ۱. تأیید شماره همراه
          </h3>
          <h3>
            <ShieldCheck />
            ۲. اطلاعات مالک و مدرک هویتی
          </h3>
          <h3>
            <FileCheck2 />
            ۳. بررسی و فعال‌سازی میزبانی
          </h3>
          <label className="hv-check">
            <input type="checkbox" required />
            با ایجاد حساب مالک و ثبت اطلاعات برای بررسی هویت موافقم.
          </label>
          {error && (
            <div className="hv-alert" role="alert">
              {error}
            </div>
          )}
          <button type="submit" disabled={busy || demo === undefined} className="primary">
            {demo === undefined
              ? "در حال اتصال…"
              : "ادامه و تأیید شماره همراه"}
            <ArrowLeft size={18} />
          </button>
          <a className="link" href="/">
            حساب دارم · ورود به پنل مالک
          </a>
        </form>}
      </div>
    </main>
  );
}
