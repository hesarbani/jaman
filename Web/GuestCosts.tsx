"use client";
import { useEffect, useRef, useState } from "react";
import { CalendarDays, ReceiptText, TicketPercent, RefreshCw, X } from "lucide-react";
import { fa, date, money, digits, nights, type Booking, type Stay } from "../Shared/stays";
import type { Props } from "./ui";
import "./guest-costs.css";

type Bill = {
  grossIrr: number;
  discountIrr: number;
  totalIrr: number;
  guestFeeIrr: number;
  taxIrr: number;
  discountCode?: string | null;
  discount?: {
    percentBps?: number | null;
    fixedIrr?: number | null;
    capIrr?: number | null;
    minNights: number;
    minIrr: number;
  } | null;
  charges: { night: string; rateIrr: number; source: string }[];
};
type Result = { key: string; bill?: Bill; error?: string };
type Trip = {
  stay?: Stay;
  arrival: string;
  departure: string;
  guests: number;
  read: Props["read"];
  guest: string;
  step: number;
};

function validate(b: Bill, arrival: string, departure: string, recorded: boolean) {
  const values = [b.grossIrr, b.discountIrr, b.totalIrr, b.guestFeeIrr, b.taxIrr];
  if (
    values.some((x) => !Number.isSafeInteger(x) || x < 0) ||
    b.totalIrr !== b.grossIrr - b.discountIrr + b.guestFeeIrr + b.taxIrr ||
    ((!recorded || b.charges.length > 0) &&
      (b.charges.length !== nights(arrival, departure) ||
        b.charges.reduce((sum, c) => sum + c.rateIrr, 0) !== b.grossIrr))
  )
    throw Error("اطلاعات هزینه کامل نیست. دوباره استعلام بگیرید.");
  return b;
}

export function useCosts({ stay, arrival, departure, guests, read, guest, step }: Trip) {
  const storage = ["jaman.discount", guest, stay?.id, arrival, departure, guests].join("/");
  const [code, type] = useState(() => {
    if (!stay || step > 1) return "";
    try {
      return sessionStorage.getItem(storage)?.slice(0, 60) || "";
    } catch {
      return "";
    }
  });
  const [applied, apply] = useState(code),
    [attempt, again] = useState(0);
  const [result, set] = useState<Result>();
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  const duration = nights(arrival, departure);
  const enabled = !!stay && step < 2 && duration > 0 && duration <= 90 && guests <= stay.capacity;
  const input = JSON.stringify({
    stayId: stay?.id,
    version: stay?.version,
    arrival,
    departure,
    guests,
    discountCode: applied || null,
  });
  const key = JSON.stringify([input, attempt, step]);
  const edited = code.trim() !== applied;
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    set(undefined);
    reader
      .current<Bill>("bookings/quote", JSON.parse(input), "PUT")
      .then((b) => {
        if (active) set({ key, bill: validate(b, arrival, departure, false) });
      })
      .catch((e) => {
        if (active) set({ key, error: e.message });
      });
    return () => {
      active = false;
    };
  }, [enabled, key, input, arrival, departure]);
  function remember(value: string) {
    try {
      if (value) sessionStorage.setItem(storage, value);
      else sessionStorage.removeItem(storage);
      return true;
    } catch {
      return false;
    }
  }
  function recalculate(value: string) {
    const clean = value.trim();
    if (!clean) remember("");
    type(clean);
    apply(clean);
    again((n) => n + 1);
  }
  const current = enabled && result?.key === key && !edited ? result : undefined;
  useEffect(() => {
    if (step === 1 && current?.bill) remember(current.bill.discountCode || "");
  }, [step, current?.bill, storage]);
  function change(text: string) {
    type(digits(text).toUpperCase());
  }
  function proceed() {
    if (!current?.bill) return false;
    return (
      remember(applied) ||
      !applied ||
      window.confirm(
        "مرورگر اجازه ذخیره کد را نمی‌دهد. در مرحله بعد کد را دوباره وارد کنید. ادامه می‌دهید؟",
      )
    );
  }
  return {
    code,
    change,
    applied,
    edited,
    recalculate,
    enabled,
    bill: current?.bill,
    error: current?.error,
    proceed,
    fail: (error: string) => set({ key, error }),
    forget: () => remember(""),
  };
}

const sources: Record<string, string> = { base: "نرخ پایه", daily: "نرخ روزانه", season: "نرخ مناسبتی" };
function Breakdown({
  bill: b,
  arrival,
  departure,
  guests,
  recorded = false,
}: {
  bill: Bill;
  arrival: string;
  departure: string;
  guests: number;
  recorded?: boolean;
}) {
  const count = nights(arrival, departure),
    d = b.discount;
  return (
    <section className="cost-summary" aria-label="ریز هزینه اقامت">
      <div className="cost-title">
        <ReceiptText />
        <h3>{recorded ? "صورتحساب ثبت‌شده" : "خلاصه هزینه اقامت"}</h3>
        <span>
          {fa(count)} شب · {fa(guests)} نفر
        </span>
      </div>
      <div className="cost-range">
        <CalendarDays />
        {date(arrival)} تا {date(departure)}
      </div>
      {b.charges.length ? (
        <details open={count <= 4}>
          <summary>ریز قیمت {fa(count)} شب</summary>
          <div className="cost-nights">
            {b.charges.map((c) => (
              <div key={c.night}>
                <span>{date(c.night)}</span>
                <small>{sources[c.source] || "نرخ ثبت‌شده"}</small>
                <b>{money(c.rateIrr)}</b>
              </div>
            ))}
          </div>
        </details>
      ) : (
        <small>ریز شب‌ها برای این رزرو قدیمی موجود نیست.</small>
      )}
      <dl>
        <div>
          <dt>جمع هزینه اقامت</dt>
          <dd>{money(b.grossIrr)}</dd>
        </div>
        <div>
          <dt>کارمزد جداگانه مسافر</dt>
          <dd>{money(b.guestFeeIrr)}</dd>
        </div>
        <div>
          <dt>مالیات جداگانه</dt>
          <dd>{money(b.taxIrr)}</dd>
        </div>
        <div className={b.discountIrr ? "cost-saving" : ""}>
          <dt>
            {recorded && b.discountIrr ? "تخفیف اعمال‌شده" : "تخفیف"}{" "}
            {b.discountCode && <bdi>{b.discountCode}</bdi>}
          </dt>
          <dd>{money(b.discountIrr)}</dd>
        </div>
      </dl>
      {!!b.discountIrr && !recorded && (
        <div className="cost-success" role="status">
          <TicketPercent />
          کد <bdi>{b.discountCode}</bdi> اعمال شد
          {d && (
            <small>
              {d.percentBps ? fa(d.percentBps / 100) + "٪ تخفیف" : "تخفیف ثابت " + money(d.fixedIrr!)}
              {d.capIrr ? " · سقف " + money(d.capIrr) : ""}
              {d.minNights > 1 ? " · حداقل " + fa(d.minNights) + " شب" : ""}
              {d.minIrr ? " · حداقل خرید " + money(d.minIrr) : ""}
            </small>
          )}
        </div>
      )}
      <div className="cost-total">
        <span>{recorded ? "مبلغ ثبت‌شده رزرو" : "مبلغ نهایی"}</span>
        <strong>{money(b.totalIrr)}</strong>
      </div>
      {count > 1 && (
        <small>میانگین هزینه نهایی هر شب، حدود {money(Math.round(b.totalIrr / 10 / count) * 10)}</small>
      )}
    </section>
  );
}

export function PricePanel({
  preview = false,
  costs,
  arrival,
  departure,
  guests,
}: {
  preview?: boolean;
  costs: ReturnType<typeof useCosts>;
  arrival: string;
  departure: string;
  guests: number;
}) {
  const { code, change, applied, edited, recalculate, bill, error } = costs;
  if (!costs.enabled) return null;
  return (
    <section className="coupon-box">
      {preview ? <p>مبلغ اقامت پیش از اعمال کد تخفیف</p> : <form
        onSubmit={(e) => {
          e.preventDefault();
          if (code.trim()) recalculate(code);
        }}
      >
        <label>
          کد تخفیف (اختیاری)
          <input
            name="discountCode"
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            maxLength={60}
            value={code}
            onChange={(e) => change(e.target.value)}
          />
        </label>
        <button type="submit" disabled={!code.trim()}>
          اعمال کد
        </button>
      </form>}
      {(code || applied) && (
        <button type="button" className="cost-remove" onClick={() => recalculate("")}>
          <X />
          حذف کد
        </button>
      )}
      {edited ? (
        <small>برای محاسبه مبلغ نهایی، کد را اعمال یا حذف کنید.</small>
      ) : error ? (
        <div role="alert">
          {error}
          <button type="button" onClick={() => recalculate(applied)}>
            <RefreshCw />
            بررسی دوباره
          </button>
        </div>
      ) : bill ? (
        <Breakdown bill={bill} arrival={arrival} departure={departure} guests={guests} />
      ) : (
        <small aria-live="polite">در حال استعلام هزینه و ظرفیت…</small>
      )}
      <small>
        قیمت برای کل اقامتگاه است. هنگام ثبت درخواست، قیمت، ظرفیت و اعتبار کد دوباره بررسی می‌شوند.
      </small>
    </section>
  );
}
export function RecordedCosts({ booking, read }: { booking: Booking; read: Props["read"] }) {
  const [attempt, retry] = useState(0),
    [result, set] = useState<Result>();
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  const { id, arrival, departure, guests, totalIrr } = booking;
  useEffect(() => {
    let active = true;
    set(undefined);
    reader
      .current<Bill>("guest/costs?bookingId=" + encodeURIComponent(id))
      .then((b) => {
        if (b.totalIrr !== totalIrr) throw Error("برای دریافت مبلغ به‌روز صفحه را تازه کنید.");
        if (active) set({ key: id, bill: validate(b, arrival, departure, true) });
      })
      .catch((e) => {
        if (active) set({ key: id, error: e.message });
      });
    return () => {
      active = false;
    };
  }, [id, arrival, departure, totalIrr, attempt]);
  if (!result || result.key !== id) return <small>دریافت صورتحساب…</small>;
  if (!result.bill)
    return (
      <div role="alert">
        {money(totalIrr)} · {result.error}{" "}
        <button type="button" onClick={() => retry((x) => x + 1)}>
          دریافت دوباره صورتحساب
        </button>
      </div>
    );
  return <Breakdown bill={result.bill} arrival={arrival} departure={departure} guests={guests} recorded />;
}
