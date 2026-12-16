"use client";
import { useEffect, useRef, useState } from "react";
import { CalendarClock, ShieldCheck, RefreshCw } from "lucide-react";
import { fa, money, type Stay, type Booking } from "../Shared/stays";
import { RulesPreview } from "./HouseRules";
import type { Props } from "./ui";
import "./guest-conditions.css";

type Band = { hoursBefore: number; refundBps: number };
type Conditions = {
  policy?: { name: string; revision: number; terms: string; bands: Band[] } | null;
  nowUtc: string;
  referenceUtc?: string | null;
  checkInTehran?: string | null;
  currentBps?: number | null;
  estimatedLimitIrr?: number | null;
  recordedLimitIrr?: number | null;
  state: "listing" | "open" | "cancelled" | "entered" | "past";
};
type Options = {
  read: Props["read"];
  stay?: Stay;
  booking?: Booking;
  arrival?: string;
  compact?: boolean;
  total?: number;
};
const percent = (bps: number) => fa(bps / 100) + "٪";
function stamp(ms: number) {
  return new Date(ms).toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}
function schedule(v: Conditions) {
  const reference = v.referenceUtc ? Date.parse(v.referenceUtc) : undefined;
  const bands = v.policy?.bands ?? [];
  return bands.map((band, i) => {
    const until = reference != null ? reference - band.hoursBefore * 3600000 : undefined;
    const upper = bands[i - 1]?.hoursBefore;
    const hours = band.hoursBefore;
    const label =
      upper == null
        ? hours
          ? fa(hours) + " ساعت یا بیشتر تا زمان مبنا"
          : "تا زمان مبنا"
        : !hours
          ? "کمتر از " + fa(upper) + " ساعت تا زمان مبنا"
          : "از " + fa(hours) + " تا کمتر از " + fa(upper) + " ساعت مانده";
    return { ...band, until, label };
  });
}
export default function GuestConditions(props: Options) {
  const query = props.booking
    ? "bookingId=" + encodeURIComponent(props.booking.id)
    : "stayId=" +
      encodeURIComponent(props.stay!.id) +
      (props.arrival ? "&arrival=" + encodeURIComponent(props.arrival) : "");
  return (
    <Panel
      {...props}
      query={query}
      key={query + "/" + (props.booking?.status ?? props.stay?.version) + "/" + props.booking?.enteredUtc}
    />
  );
}
function Panel({ query, stay, read, booking, compact, total }: Options & { query: string }) {
  const reader = useRef(read);
  const [value, set] = useState<Conditions>(),
    [error, fail] = useState(false),
    [attempt, retry] = useState(0);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let live = true,
      timer: ReturnType<typeof setTimeout> | undefined;
    const reload = () => {
      if (live) retry((v) => v + 1);
    };
    function focus() {
      if (document.visibilityState === "visible") reload();
    }
    set(undefined);
    fail(false);
    reader.current<Conditions>("guest/conditions?" + query).then(
      (v) => {
        if (!live) return;
        set(v);
        if (v.currentBps != null) {
          const remaining = schedule(v)
            .map((x) => x.until! - Date.parse(v.nowUtc))
            .filter((x) => x >= 0);
          if (remaining.length)
            timer = setTimeout(reload, Math.min(2147480000, Math.min(...remaining) + 1000));
          document.addEventListener("visibilitychange", focus);
        }
      },
      () => {
        if (live) fail(true);
      },
    );
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [query, attempt]);
  const policy = value?.policy;
  const bands = value ? schedule(value) : [];
  const canEstimate = value?.state === "open" || value?.state === "listing";
  const current = value?.currentBps;
  const estimate =
    value?.estimatedLimitIrr ??
    (total != null && current != null ? Number((BigInt(total) * BigInt(current)) / BigInt(10000)) : null);
  const active =
    canEstimate && current != null
      ? bands.find((x) => x.until != null && x.until >= Date.parse(value!.nowUtc))
      : null;
  const content = error ? (
    <div role="alert">
      دریافت شرایط لغو ممکن نشد.{" "}
      <button type="button" onClick={() => retry((x) => x + 1)}>
        <RefreshCw />
        تلاش دوباره
      </button>
    </div>
  ) : !value ? (
    <small role="status">دریافت شرایط لغو…</small>
  ) : (
    <>
      {value.state === "cancelled" ? (
        <div className="gc-summary">
          این رزرو لغو شده است.
          {value.recordedLimitIrr != null ? (
            <strong>سقف استرداد ثبت‌شده {money(value.recordedLimitIrr)}</strong>
          ) : (
            <small>مبلغ استرداد برای این لغو ثبت نشده است.</small>
          )}
        </div>
      ) : value.state === "entered" ? (
        <p>پس از ثبت ورود مسافر، لغو این رزرو امکان‌پذیر نیست.</p>
      ) : value.state === "past" ? (
        <p>مهلت لغو این رزرو گذشته است.</p>
      ) : null}
      {policy ? (
        <>
          <h4>
            {policy.name} <small>نسخه {fa(policy.revision)}</small>
          </h4>
          <p className="gc-terms">{policy.terms}</p>
          {!bands.length ? (
            <p>درصدهای استرداد ثبت نشده‌اند.</p>
          ) : !value.checkInTehran ? (
            <p>ساعت مبنای لغو تنظیم نشده است. محاسبه خودکار استرداد فعال نیست.</p>
          ) : (
            <>
              <p>
                مبنای محاسبه لغو، ساعت <bdi>{value.checkInTehran}</bdi> روز ورود به وقت تهران است.
              </p>
              {current != null ? (
                <div className="gc-summary" aria-live="polite">
                  <b>
                    {booking ? "در صورت لغو اکنون" : "برای تاریخ انتخابی، در صورت لغو اکنون"} ·{" "}
                    {percent(current)} استرداد
                  </b>
                  {estimate != null && <strong>سقف برآوردی استرداد {money(estimate)}</strong>}
                  <small>برآورد در {stamp(Date.parse(value.nowUtc))} به وقت تهران</small>
                </div>
              ) : (
                !booking && <small>برای دیدن مهلت‌ها تاریخ ورود را انتخاب کنید.</small>
              )}
            </>
          )}
          {!!bands.length && (
            <>
              <ol className="gc-steps">
                {bands.map((b) => (
                  <li key={b.hoursBefore} aria-current={active === b ? "step" : undefined}>
                    <div>
                      {b.label}
                      {b.until != null && Number.isFinite(new Date(b.until).getTime()) && (
                        <small>تا {stamp(b.until)}</small>
                      )}
                    </div>
                    <div>
                      <b>{percent(b.refundBps)} استرداد</b>
                      <small>{percent(10000 - b.refundBps)} کسر</small>
                    </div>
                  </li>
                ))}
              </ol>
              <small>
                {bands[bands.length - 1].hoursBefore > 0
                  ? "اگر کمتر از " +
                    fa(bands[bands.length - 1].hoursBefore) +
                    " ساعت تا زمان مبنا مانده باشد، سقف استرداد صفر است."
                  : "پس از زمان مبنا، سقف استرداد صفر است."}
              </small>
            </>
          )}
        </>
      ) : (
        <p>
          {booking ? "برای این رزرو سیاست لغو ثبت نشده است." : "برای این اقامتگاه سیاست لغو ثبت نشده است."}{" "}
          محاسبه خودکار استرداد بر اساس درصدهای لغو فعال نیست.
        </p>
      )}
      {canEstimate && (
        <p>
          مسافر تا پایان روز ورود و پیش از ثبت ورود می‌تواند از «سفرهای من» با درج دلیل درخواست لغو را ثبت
          کند.
        </p>
      )}
      <small>
        مبلغ نهایی به زمان ثبت لغو، مبلغ رزرو پس از تخفیف، پرداخت موفق و بررسی مالی بستگی دارد. سقف استرداد
        به معنی واریز وجه نیست.
      </small>
      {(!policy || !bands.length || !value.checkInTehran) && (
        <a href="/support">پیگیری شرایط از پشتیبانی</a>
      )}
    </>
  );
  if (compact)
    return (
      <details className="gc-compact">
        <summary>
          {value ? (policy?.name ?? "سیاست ثبت نشده") : "شرایط لغو"}
          {current != null ? " · " + percent(current) + " استرداد" : ""}
        </summary>
        {content}
      </details>
    );
  return (
    <div className="gc-wrap">
      {booking && (
        <small>
          قوانین اقامت، آخرین اطلاعات منتشرشده میزبان است. شرایط لغو بر اساس سیاست ثبت‌شده برای همین رزرو
          نمایش داده می‌شود.
        </small>
      )}
      {stay?.houseRules ? (
        <RulesPreview rules={stay.houseRules} />
      ) : (
        <section className="house-view">
          <h3>
            <ShieldCheck />
            قوانین اقامتگاه
          </h3>
          <p>قوانین اقامت در دسترس نیست. ساعت ورود و خروج و محدودیت‌ها را از پشتیبانی بپرسید.</p>
        </section>
      )}
      <section className="gc-policy">
        <h3>
          <CalendarClock />
          شرایط لغو و استرداد وجه
        </h3>
        {content}
      </section>
    </div>
  );
}
