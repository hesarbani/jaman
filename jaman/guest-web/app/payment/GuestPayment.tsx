"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  ReceiptText,
  Printer,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Gallery } from "../../../../Web/ListingGallery";
import { Session, type Props } from "../../../../Web/ui";
import { RecordedCosts } from "../../../../Web/GuestCosts";
import { date, fa, money, nights } from "../../../../Shared/stays";
import "./payment.css";

type Attempt = {
  id: string;
  status: string;
  provider: string;
  amountIrr: number;
  reference?: string;
  createdUtc: string;
  paidUtc?: string;
  returnedIrr: number;
};
type Bill = {
  bookingId: string;
  state: string;
  provider: string;
  simulated: boolean;
  sandbox: boolean;
  enabled: boolean;
  amountIrr: number;
  redirectUrl?: string;
  attempts: Attempt[];
};
const titles: Record<string, string> = {
  waiting: "در انتظار تأیید مالک",
  ready: "انتخاب روش پرداخت",
  pending: "در انتظار نتیجه پرداخت",
  processing: "در حال آماده‌سازی درگاه",
  stalled: "اتصال به درگاه کامل نشد",
  disabled: "درگاه موقتاً غیرفعال است",
  closed: "امکان پرداخت وجود ندارد",
  review: "در انتظار بررسی مالی",
  paid: "پرداخت موفق",
  partial: "استرداد بخشی از وجه",
  refunded: "وجه بازگردانده شد",
  failed: "ناموفق",
  expired: "منقضی شده",
};
const stamp = (utc: string) =>
  new Date(utc.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "medium",
    timeStyle: "short",
  });
function destination(b: Bill) {
  const url = b.redirectUrl;
  const host = b.sandbox ? "sandbox.zarinpal.com" : "www.zarinpal.com";
  if (
    !url ||
    !url.startsWith("https://" + host + "/pg/StartPay/") ||
    !/^[a-zA-Z0-9]{36}$/.test(url.split("/pg/StartPay/")[1]) ||
    url.split("/").length !== 6
  )
    return null;
  return url;
}
export default function GuestPayment({ bookingId }: { bookingId: string }) {
  return (
    <Session role="guest">
      {(p) => <Screen key={bookingId + p.data.me.id} {...p} bookingId={bookingId} />}
    </Session>
  );
}
function Screen({ data, bookingId, read }: Props & { bookingId: string }) {
  const b = data.bookings.find((x) => x.id === bookingId);
  const stay = data.stays.find((x) => x.id === b?.stayId);
  const [bill, setBill] = useState<Bill>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const lock = useRef(false),
    initial = useRef(false);
  const first = bill?.attempts[0],
    state = bill?.state,
    success = state === "paid",
    canStart = state === "ready" || state === "stalled";
  const path = "bookings/" + bookingId + "/payments";
  async function request(action: "read" | "start" | "verify" | "return", simulation?: string) {
    if (lock.current || !b) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const search = new URLSearchParams(location.search);
      const callback = action === "return" && search.has("attempt");
      if (action === "return" && location.search)
        history.replaceState(history.state, "", location.pathname);
      let result =
        action === "start"
          ? await read<Bill>(path, { requestId: crypto.randomUUID(), expectedIrr: b.totalIrr })
          : action === "verify"
            ? await read<Bill>(path + "/verify", { paymentId: first?.id, simulation })
            : await read<Bill>(path);
      function check(r: Bill) {
        if (r.bookingId !== bookingId || r.amountIrr !== b!.totalIrr || !Number.isSafeInteger(r.amountIrr))
          throw Error("اطلاعات رزرو تغییر کرده است. صفحه را دوباره بارگذاری کنید.");
        if (process.env.NODE_ENV === "production" && (r.sandbox || r.simulated)) throw Error("درگاه پرداخت در دسترس نیست.");
        setBill(r);
      }
      check(result);
      if (callback && !result.simulated && result.attempts[0]?.status === "pending") {
        const authority = search.get("Authority");
        if (!authority || result.attempts[0].id !== search.get("attempt"))
          throw Error("شناسه بازگشت معتبر نیست. وضعیت پرداخت را استعلام کنید.");
        result = await read<Bill>(path + "/verify", { paymentId: result.attempts[0].id, authority });
        check(result);
      }
      if (action === "start" && result.state === "pending" && !result.simulated) {
        const url = destination(result);
        if (!url) throw Error("نشانی درگاه معتبر نیست.");
        window.location.assign(url);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "ارتباط قطع شد. وضعیت پرداخت را استعلام کنید.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!initial.current && b) {
      initial.current = true;
      void request("return");
    }
  }, [b]);
  const receipt = !!first?.reference;
  const test = receipt ? ["Jaman-Demo", "ZarinPal-Test"].includes(first.provider) : bill?.sandbox;
  return (
    <main className="jp">
      <nav>
        <a href="/account/bookings">
          <ArrowRight />
          سفرهای من
        </a>
        <a href="/">جامان</a>
        <a href="/support">راهنما و پشتیبانی</a>
      </nav>
      {!b ? (
        <section className="panel">رزرو پیدا نشد. با حساب مسافر ثبت‌کننده وارد شوید.</section>
      ) : (
        <div className="jp-grid">
          <section className="panel jp-box" aria-busy={busy}>
            <div className="jp-head">
              <h1>
                <CalendarDays />
                رزرو و پرداخت
              </h1>
              <a href={"/account/bookings/" + b.id}>جزئیات رزرو</a>
            </div>
            <ol>
              {["اطلاعات رزرو", "پرداخت", "رسید"].map((t, i) => (
                <li
                  key={t}
                  aria-current={i === (receipt ? 2 : state === "waiting" ? 0 : 1) ? "step" : undefined}
                >
                  <b>{fa(i + 1)}</b>
                  {t}
                </li>
              ))}
            </ol>
            <div className="jp-dates">
              <span>
                ورود <strong>{date(b.arrival)}</strong>
              </span>
              <span>
                خروج <strong>{date(b.departure)}</strong>
              </span>
              <span>
                {fa(nights(b.arrival, b.departure))} شب · {fa(b.guests)} نفر
              </span>
            </div>
            {process.env.NODE_ENV === "development" && test && <div className="jp-demo">محیط آزمایشی · هیچ مبلغی از حساب شما کسر نمی‌شود.</div>}
            <div aria-live="polite">
              <h2>
                {receipt ? <CheckCircle2 /> : <CreditCard />}
                {state ? titles[state] : "دریافت وضعیت پرداخت…"}
              </h2>
              {state === "waiting" && (
                <p>پس از تأیید درخواست توسط مالک، از همین صفحه می‌توانید هزینه رزرو را پرداخت کنید.</p>
              )}
              {state === "processing" && (
                <p>کمی بعد وضعیت را به‌روز کنید. آماده‌سازی درگاه ممکن است تا دو دقیقه طول بکشد.</p>
              )}
              {state === "closed" && <p>وضعیت یا تاریخ رزرو اجازه پرداخت جدید نمی‌دهد.</p>}
              {state === "review" && (
                <p>تا پایان بررسی، پرداخت دیگری انجام ندهید. برای پیگیری با پشتیبانی تماس بگیرید.</p>
              )}
              {canStart && first?.status === "failed" && (
                <p>پرداخت قبلی ناموفق بود. می‌توانید دوباره تلاش کنید.</p>
              )}
              {error && <p role="alert">{error}</p>}
              {busy && <small>در حال ارتباط با سرور…</small>}
            </div>
            {bill && (
              <>
                {(canStart || state === "pending") && (
                  <>
                    <div className="jp-method">
                      <ShieldCheck />
                      <div>
                        <strong>
                          {process.env.NODE_ENV === "development" && bill.simulated ? "شبیه‌ساز پرداخت جامان" : "پرداخت آنلاین با زرین‌پال"}
                        </strong>
                        <small>
                          {process.env.NODE_ENV === "development" && bill.simulated
                            ? "نتیجه پرداخت را برای آزمون انتخاب کنید."
                            : "اطلاعات کارت را فقط در صفحه درگاه بانکی وارد کنید."}
                        </small>
                      </div>
                    </div>
                    <div className="jp-total">
                      <span>مبلغ قابل پرداخت</span>
                      <strong>{money(bill.amountIrr)}</strong>
                    </div>
                    {canStart ? (
                      <button className="primary" disabled={busy} onClick={() => request("start")}>
                        <LockKeyhole />
                        {process.env.NODE_ENV === "development" && bill.simulated ? "شروع پرداخت آزمایشی" : "انتقال به درگاه و پرداخت"}
                      </button>
                    ) : process.env.NODE_ENV === "development" && bill.simulated ? (
                      <fieldset disabled={busy}>
                        <legend>نتیجه آزمایشی</legend>
                        {[
                          ["success", "پرداخت موفق آزمایشی"],
                          ["failed", "پرداخت ناموفق"],
                          ["unknown", "قطع ارتباط"],
                          ["cancel", "انصراف"],
                        ].map(([value, label]) => (
                          <button
                            key={value}
                            className={value === "success" ? "primary" : ""}
                            onClick={() => request("verify", value)}
                          >
                            {label}
                          </button>
                        ))}
                      </fieldset>
                    ) : (
                      <>
                        {!error && destination(bill) && (
                          <button
                            disabled={busy}
                            className="primary"
                            onClick={() => window.location.assign(destination(bill)!)}
                          >
                            ادامه در همان درگاه
                          </button>
                        )}
                        <p>اگر از حسابتان پول کسر شده، ابتدا وضعیت تراکنش را استعلام کنید.</p>
                      </>
                    )}
                  </>
                )}
                {receipt && (
                  <div className="jp-receipt">
                    <span>
                      مبلغ پرداخت‌شده <b>{money(first.amountIrr)}</b>
                    </span>
                    <span>
                      کد پیگیری <b dir="ltr">{first.reference}</b>
                    </span>
                    <span>
                      زمان پرداخت به وقت تهران <b>{stamp(first.paidUtc!)}</b>
                    </span>
                    {first.returnedIrr > 0 && (
                      <span>
                        مبلغ بازگشتی <b>{money(first.returnedIrr)}</b>
                      </span>
                    )}
                    <button onClick={() => window.print()}>
                      <Printer />
                      چاپ یا ذخیره رسید
                    </button>
                    {success && b.status === "confirmed" && (
                      <a className="primary" href={"/account/messages?booking=" + bookingId}>
                        گفتگو با میزبان
                      </a>
                    )}
                  </div>
                )}
              </>
            )}
            {!receipt && (
              <button
                disabled={busy}
                onClick={() =>
                  request(
                    first?.status === "pending" &&
                      state !== "processing" &&
                      state !== "stalled" &&
                      !bill?.simulated &&
                      bill?.enabled
                      ? "verify"
                      : "read",
                  )
                }
              >
                <RefreshCw />
                استعلام وضعیت پرداخت
              </button>
            )}
          </section>
          <section className="panel jp-box jp-summary">
            {stay && <Gallery stay={stay} read={read} />}
            <h2>{b.title}</h2>
            <small>
              شناسه رزرو <bdi>{b.id}</bdi>
            </small>
            <RecordedCosts booking={b} read={read} />
          </section>
          {!!bill?.attempts.length && (
            <section className="panel jp-box jp-history">
              <h3>
                <ReceiptText />
                سوابق تراکنش‌ها
              </h3>
              {bill.attempts.map((row) => (
                <div key={row.id}>
                  <span>{stamp(row.createdUtc)}</span>
                  <b>{titles[row.status] || row.status}</b>
                  <span>{money(row.amountIrr)}</span>
                  <small dir="ltr">{row.reference || row.id}</small>
                </div>
              ))}
            </section>
          )}
        </div>
      )}
    </main>
  );
}
