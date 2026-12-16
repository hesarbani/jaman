"use client";
import { useEffect, useRef, useState } from "react";
import { ShieldCheck, RefreshCw, LockKeyhole } from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { fa } from "../../../../../Shared/stays";
import "../../../../../Web/review-panel.css";
import "./queue.css";

import { documentKinds, drawPage } from "../../../../../Shared/ownership";
const states: Record<string, string> = {
  pending: "در انتظار بررسی",
  approved: "تأیید شده",
  rejected: "نیاز به اصلاح",
};
const stamp = (v: string) =>
  new Date(v.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "short",
    timeStyle: "short",
  });
type Item = {
  id: string;
  userId: string;
  role?: "guest" | "host";
  displayName: string;
  submittedUtc: string;
  reviewedUtc?: string;
  reviewerId?: string;
  kind: string;
  title?: string;
  city?: string;
  page?: number;
  stayId?: string;
};
type Preview = {
  details: { name: string; nationalId: string; birth: string; business: string; pixels: string };
  phone?: string;
  proof: string;
};
type PropsView = Pick<Props, "data" | "read">;
export default function VerificationQueue({ data, read }: PropsView) {
  const ownership = new URLSearchParams(location.search).get("type") === "ownership";
  const api = ownership ? "admin/ownership" : "admin/verification";
  const [term,search]=useState("");
  const [role, audience] = useState("");
  const [state, filter] = useState("pending"),
    [number, go] = useState(1),
    [tick, refresh] = useState(0),
    [result, set] = useState<{ items: Item[]; total: number }>(),
    [error, fail] = useState(""),
    [item, select] = useState<Item>(),
    [message, notify] = useState("");
  const can = (p: string) =>
    data.me.permissions?.includes((ownership ? "ownership." : "verification.") + p);
  useEffect(() => {
    let live = true;
    fail("");
    set(undefined);
    read<{ items: Item[]; total: number }>(
      api + "?q="+encodeURIComponent(term)+"&status=" + state + "&page=" + number + (!ownership && role ? "&role=" + role : ""),
    ).then(
      (x) => {
        if (live) set(x);
      },
      (e) => {
        if (live) fail(e.message);
      },
    );
    return () => {
      live = false;
    };
  }, [read, state, number, tick, api, role, ownership,term]);
  return (
    <div className="rv vq" dir="rtl">
      <div className="rv-bar">
        <div>
          <small>مدیریت کاربران و امنیت / بررسی مدارک</small>
          <h1>{ownership ? "مدارک مالکیت اقامتگاه‌ها" : "احراز هویت مسافران و مالکان"}</h1>
        </div>
        <button onClick={() => refresh((x) => x + 1)}>
          <RefreshCw />
          تازه‌سازی
        </button>
      </div>
      <form className="rv-tools" onSubmit={e=>{e.preventDefault();go(1);search(String(new FormData(e.currentTarget).get("q")||"").trim())}} onReset={()=>{go(1);search("")}}>
        <input type="search" maxLength={100} name="q" aria-label="جست‌وجوی مدارک" placeholder={ownership?"نام ویلا، شهر، مالک یا شناسه":"نام کاربر یا شناسه درخواست"}/>
        <button type="submit">جست‌وجوی مدارک</button><button type="reset">پاک کردن جست‌وجو</button>
      </form>
      <div className="rv-tools">
        <a
          className="rv-primary"
          href={ownership ? "/admin/verification" : "/admin/verification?type=ownership"}
        >
          {ownership ? "احراز هویت کاربران" : "مدارک مالکیت"}
        </a>
        {!ownership && (
          <select
            aria-label="نوع حساب"
            value={role}
            onChange={(e) => {
              audience(e.target.value);
              go(1);
              notify("");
            }}
          >
            <option value="">همه حساب‌ها</option>
            <option value="guest">مسافر</option>
            <option value="host">مالک</option>
          </select>
        )}
        {Object.entries(states).map(([v, label]) => (
          <button
            key={v}
            className={state === v ? "rv-primary" : ""}
            onClick={() => {
              notify("");
              go(1);
              filter(v);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {message && (
        <div className="rv-box" role="status">
          {message}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="rv-box">
        <h3>
          <ShieldCheck />
          {states[state]} {result && " · " + fa(result.total)}
        </h3>
        {!result && !error && <p>در حال دریافت فهرست…</p>}
        {result && !result.total && <p>درخواستی در این فهرست نیست.</p>}
        {result?.items.map((r) => (
          <div key={r.id} className="rv-post rv-bar">
            <div>
              <b>
                {!ownership && (r.role === "guest" ? "مسافر · " : "مالک · ")}
                {r.displayName} ·{" "}
                {ownership
                  ? documentKinds[r.kind] + " · صفحه " + fa(r.page!) + " · " + r.title + "، " + r.city
                  : r.kind === "national"
                    ? "کارت ملی"
                    : "شناسنامه"}
              </b>
              <p>
                ارسال ‌ {stamp(r.submittedUtc)}{" "}
                {r.reviewedUtc && " · بررسی ‌ " + stamp(r.reviewedUtc) + " · " + r.reviewerId}
              </p>
              <small dir="ltr">{r.id}</small>
            </div>
            {state === "pending" && can("inspect") && (
              <button className="rv-primary" onClick={() => select(r)}>
                <LockKeyhole />
                بررسی مدرک
              </button>
            )}
          </div>
        ))}
        {result && result.total > 15 && (
          <div className="rv-bar">
            <button disabled={number === 1} onClick={() => go(number - 1)}>
              قبلی
            </button>
            صفحه {fa(number)}
            <button disabled={number * 15 >= result.total} onClick={() => go(number + 1)}>
              بعدی
            </button>
          </div>
        )}
      </div>
      {item && (
        <Inspect
          item={item}
          api={api}
          read={read}
          decide={!!can("decide")}
          close={(msg) => {
            select(undefined);
            notify(msg);
            refresh((x) => x + 1);
          }}
        />
      )}
    </div>
  );
}
function Inspect({
  item,
  api,
  read,
  decide,
  close,
}: {
  item: Item;
  api: string;
  read: Props["read"];
  decide: boolean;
  close: (s: string) => void;
}) {
  const ownership = api === "admin/ownership";
  const ref = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [preview, show] = useState<Preview>(),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  useEffect(() => {
    if (!preview || !canvas.current) return;
    if (ownership) drawPage(canvas.current, atob(preview.details.pixels));
    else {
      const ctx = canvas.current.getContext("2d")!,
        raw = atob(preview.details.pixels),
        frame = ctx.createImageData(800, 500);
      for (let i = 0, k = 0; i < raw.length; i += 3) {
        frame.data[k++] = raw.charCodeAt(i);
        frame.data[k++] = raw.charCodeAt(i + 1);
        frame.data[k++] = raw.charCodeAt(i + 2);
        frame.data[k++] = 255;
      }
      ctx.putImageData(frame, 0, 0);
    }
    const clear = () => {
      show(undefined);
      fail("برای مشاهده دوباره دلیل را ثبت کنید.");
    };
    const timer = setTimeout(clear, 300000);
    function hide() {
      if (document.hidden) clear();
    }
    document.addEventListener("visibilitychange", hide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [preview, ownership]);
  return (
    <dialog
      ref={ref}
      aria-label={item.role === "guest" ? "بررسی مدرک مسافر" : "بررسی مدرک مالک"}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close("");
      }}
    >
      <form
        key={preview ? "review" : "view"}
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          lock(true);
          fail("");
          const f = new FormData(e.currentTarget);
          try {
            const value = await read<Preview>(
              api,
              {
                id: item.id,
                action: preview ? f.get("decision") : "view",
                proof: preview?.proof,
                reason: f.get("reason"),
                confirm: f.has("confirm"),
              },
              "PUT",
            );
            if (!preview) show(value);
            else close("نتیجه بررسی ثبت و به کاربر اطلاع داده شد.");
          } catch (e) {
            fail((e as Error).message);
          } finally {
            lock(false);
          }
        }}
      >
        <h2>بررسی مدرک {item.role === "guest" ? "مسافر" : "مالک"}</h2>
        {ownership && (
          <p>
            {item.displayName} · {item.title}، {item.city} · {documentKinds[item.kind]} · صفحه{" "}
            {fa(item.page!)}
            <br />
            <bdi>{item.stayId}</bdi>
          </p>
        )}
        {preview ? (
          <>
            {!ownership && (
              <p>
                {preview.details.name}
                {preview.details.business && " · " + preview.details.business}
                <br />
                کد ملی ‌ <bdi>{preview.details.nationalId}</bdi> · تولد ‌ <bdi>{preview.details.birth}</bdi>{" "}
                · همراه ‌ <bdi>{preview.phone || "ثبت نشده"}</bdi>
              </p>
            )}
            <canvas
              ref={canvas}
              width={ownership ? 1000 : 800}
              height={ownership ? 1200 : 500}
              aria-label={item.role === "guest" ? "تصویر مدرک مسافر" : "تصویر مدرک مالک"}
            />
            {decide && (
              <label>
                نتیجه بررسی
                <select name="decision" required defaultValue="">
                  <option disabled value="">
                    انتخاب کنید
                  </option>
                  <option value="approve">{ownership ? "تأیید مدرک مالکیت" : "تطابق و تأیید هویت"}</option>
                  <option value="reject">رد و درخواست اصلاح</option>
                </select>
              </label>
            )}
          </>
        ) : (
          <p>مشاهده این مدرک در گزارش مدیران ثبت می‌شود. از کپی یا نگهداری تصویر خودداری کنید.</p>
        )}
        {(!preview || decide) && (
          <>
            <label>
              {preview ? "دلیل تصمیم · دلیل رد به کاربر نمایش داده می‌شود" : "دلیل مشاهده مدرک"}
              <textarea
                name="reason"
                minLength={5}
                maxLength={500}
                required
                placeholder="بدون اطلاعات هویتی"
              />
            </label>
            <label className="rv-check">
              <input name="confirm" required type="checkbox" />
              {preview
                ? "صحت تصمیم را تأیید می‌کنم."
                : ownership
                  ? "مدرک را فقط برای بررسی مالکیت مشاهده می‌کنم."
                  : "مدرک را فقط برای تطبیق هویت مشاهده می‌کنم."}
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="rv-tools">
          {(!preview || decide) && (
            <button type="submit" className="rv-primary" disabled={busy}>
              {preview ? "ثبت تصمیم" : "نمایش امن"}
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => close("")}>
            بستن
          </button>
        </div>
      </form>
    </dialog>
  );
}
