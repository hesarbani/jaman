"use client";
import { useEffect, useState } from "react";
import { Bell, CheckCheck, MailOpen } from "lucide-react";
import type { Props } from "./ui";
import { fa, type Workspace } from "../Shared/stays";
import "./review-panel.css";
import "./notifications.css";
type Page = {
  items: Workspace["notifications"];
  unread: number;
  total: number;
  offers: boolean;
  page: number;
};
const kinds: Record<string, string> = {
  "booking.requested": "درخواست رزرو",
  "booking.cancelled": "لغو رزرو",
  "booking.confirmed": "تأیید رزرو",
  "host.suspended": "تعلیق میزبانی",
  "host.resumed": "رفع تعلیق میزبانی",
  "ticket.reply": "پشتیبانی",
};
export default function Inbox({ data, read, run }: Pick<Props, "data" | "read" | "run">) {
  const [term,search]=useState("");
  const [result, set] = useState<Page>(),
    [page, move] = useState(1),
    [unread, filter] = useState(false),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [saved, announce] = useState(false),
    [tick, retry] = useState(0);
  const role = data.me.role;
  useEffect(() => {
    let live = true;
    fail("");
    read<Page>("notifications?q="+encodeURIComponent(term)+"&page=" + page + "&unread=" + unread).then(
      (r) => {
        if (live) set(r);
      },
      (e) => {
        if (live) fail(e.message);
      },
    );
    return () => {
      live = false;
    };
  }, [data, page, unread, tick,term]);
  async function change(body: { action: string; id?: string; offers?: boolean }) {
    if (busy) return;
    lock(true);
    announce(false);
    const previous = result?.offers;
    if (body.offers !== undefined) set((old) => (old ? { ...old, offers: body.offers! } : old));
    try {
      const ok = await run("notifications", body, "PUT", undefined, fail);
      if (body.offers !== undefined) {
        if (!ok) set((old) => (old ? { ...old, offers: previous ?? false } : old));
        else announce(true);
      }
    } finally {
      lock(false);
    }
  }
  return (
    <main className="workspace rv notify-inbox" dir="rtl">
      <div className="rv-bar">
        <h1>اعلان‌ها</h1>
        <a href="/">بازگشت به خانه</a>
      </div>
      {role!=="guest"&&<form className="rv-tools" onSubmit={e=>{e.preventDefault();move(1);search(String(new FormData(e.currentTarget).get("q")||"").trim())}} onReset={()=>{move(1);search("")}}>
       <input type="search" name="q" aria-label="جست‌وجوی اعلان‌ها" placeholder="عنوان یا متن اعلان" maxLength={100}/>
       <button type="submit">جست‌وجو</button><button type="reset">پاک کردن جست‌وجو</button>
      </form>}
      {error && (
        <div role="alert">
          {error}
          <button onClick={() => retry(tick + 1)}>تلاش دوباره</button>
        </div>
      )}
      {result && (
        <>
          <section className="rv-box">
            <div className="rv-bar">
              <div className="rv-tools">
                <button
                  className={!unread ? "rv-primary" : ""}
                  onClick={() => {
                    move(1);
                    filter(false);
                  }}
                >
                  همه
                </button>
                <button
                  className={unread ? "rv-primary" : ""}
                  onClick={() => {
                    move(1);
                    filter(true);
                  }}
                >
                  <Bell />
                  خوانده‌نشده ({fa(result.unread)})
                </button>
              </div>
              <button disabled={busy || !result.unread} onClick={() => change({ action: "all" })}>
                <CheckCheck />
                علامت‌گذاری همه به عنوان خوانده‌شده
              </button>
            </div>
            {role !== "admin" && (
              <label className="rv-check">
                <input
                  type="checkbox"
                  checked={result.offers}
                  disabled={busy}
                  onChange={(e) => change({ action: "preferences", offers: e.target.checked })}
                />
                مایلم پیشنهادها و تخفیف‌های جامان را در صندوق اعلان دریافت کنم.
              </label>
            )}
            {saved && <small role="status">تنظیم دریافت پیشنهادها ذخیره شد.</small>}
          </section>
          {!result.items.length && <div className="rv-box">اعلانی برای نمایش وجود ندارد.</div>}
          {result.items.map((n) => (
            <article key={n.id} className={"rv-box " + (!n.readUtc ? "notify-new" : "")}>
              <div className="rv-bar">
                <h3>{kinds[n.kind] || n.title}</h3>
                <time>
                  {new Date(n.createdUtc.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
                    timeZone: "Asia/Tehran",
                  })}
                </time>
              </div>
              <p>{n.body}</p>
              <div className="rv-tools">
                {!n.readUtc ? (
                  <button disabled={busy} onClick={() => change({ action: "read", id: n.id })}>
                    <MailOpen />
                    خواندم
                  </button>
                ) : (
                  <small>خوانده‌شده</small>
                )}
                {!n.kind.startsWith("broadcast.") && (
                  <a
                    href={
                      n.kind === "club.reward" && role === "guest" ? "/account/loyalty" :
                      n.kind === "price.drop" && role === "guest" ? "/account/price-alerts" :
                      n.kind === "host.team" && role === "host" ? "/host/team" :
                      n.kind === "review" && role === "host" ? "/host/reviews" :
                      n.kind === "booking.message"
                        ? role === "host" ? "/host/messages" : "/account/messages"
                        : n.kind === "dispute"
                        ? (role === "admin" ? "/admin" : role === "host" ? "/host" : "/account") +
                          "/disputes"
                        : /^(ticket|host\.|account\.|session\.|fraud\.)/.test(n.kind)
                          ? "/support"
                          : role === "guest"
                            ? "/account/bookings"
                            : "/reservations"
                    }
                  >
                    مشاهدهٔ جزئیات
                  </a>
                )}
              </div>
            </article>
          ))}
          {result.total > 20 && (
            <div className="rv-bar">
              <button disabled={result.page === 1} onClick={() => move(result.page - 1)}>
                قبلی
              </button>
              صفحه {fa(result.page)} از {fa(Math.ceil(result.total / 20))}
              <button disabled={result.page * 20 >= result.total} onClick={() => move(result.page + 1)}>
                بعدی
              </button>
            </div>
          )}
        </>
      )}
      <a href="/support">پشتیبانی</a>
    </main>
  );
}
