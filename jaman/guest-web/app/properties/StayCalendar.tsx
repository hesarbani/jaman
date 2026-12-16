"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { date, fa, nights, quote, shift, type Stay, type Workspace } from "../../../../Shared/stays";
import type { Props } from "../../../../Web/ui";
const monthName = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: "UTC",
  year: "numeric",
  month: "long",
});
const number = new Intl.DateTimeFormat("en-u-ca-persian", { timeZone: "UTC", day: "numeric" });
function first(d: string) {
  return shift(d, 1 - Number(number.format(new Date(d))));
}
function next(d: string) {
  return first(shift(d, 32));
}
export type Dates = {
  arrival: string;
  departure: string;
  guests: number;
  setDates: (start: string, end: string) => void;
};
export default function StayCalendar({
  data,
  stay,
  read,
  arrival,
  departure,
  guests,
  setDates,
}: Dates & { data: Workspace; stay: Stay; read: Props["read"] }) {
  const today = data.today;
  const [start, page] = useState(() => first(arrival >= today && arrival < "9999-10-01" ? arrival : today));
  const [load, retry] = useState(0);
  const [answer, set] = useState<{ key: string; days?: string[] }>();
  const key = "stay-calendar?stayId=" + encodeURIComponent(stay.id) + "&start=" + start + "&guests=" + guests;
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let alive = true;
    function refresh() {
      reader.current<string[]>(key).then(
        (days) => {
          if (alive) set({ key, days });
        },
        () => {
          if (alive) set({ key });
        },
      );
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      alive = false;
      window.removeEventListener("focus", refresh);
    };
  }, [key, load, stay.version]);
  const busy = answer?.key === key ? answer.days : undefined;
  const pickingEnd = arrival && !departure;
  const endLimit = pickingEnd ? busy?.find((n) => n >= arrival) : undefined;
  function select(d: string) {
    if (pickingEnd && d > arrival) setDates(arrival, d);
    else setDates(d, "");
  }
  return (
    <section className="pd-section pd-calendar" id="dates" tabIndex={-1}>
      <h2>
        {arrival && departure
          ? fa(nights(arrival, departure)) + " شب اقامت در " + stay.city
          : pickingEnd
            ? "تاریخ خروج را انتخاب کنید"
            : "تاریخ رزرو انتخاب نشده است"}
      </h2>
      <small>
        {arrival
          ? date(arrival) + (departure ? " تا " + date(departure) : "")
          : "لطفاً روز ورود خود را انتخاب کنید"}{" "}
        · قیمت هر شب به هزار تومان
      </small>
      <div className="pd-months">
        <button
          className="pd-prev"
          aria-label="ماه قبل"
          disabled={start <= first(today)}
          onClick={() => page(first(shift(start, -1)))}
        >
          <ChevronRight />
        </button>
        <button
          className="pd-next"
          aria-label="ماه بعد"
          disabled={start >= "9999-09-01"}
          onClick={() => page(next(start))}
        >
          <ChevronLeft />
        </button>
        {[start, next(start)].map((m) => {
          const offset = (new Date(m).getUTCDay() + 1) % 7;
          return (
            <div key={m}>
              <h3>{monthName.format(new Date(m))}</h3>
              <div className="pd-week">
                {[..."شیدسچپج"].map((w) => (
                  <span key={w}>{w}</span>
                ))}
              </div>
              <div className="pd-grid">
                {Array.from({ length: offset }, (_, i) => (
                  <span key={i} />
                ))}
                {Array.from({ length: nights(m, next(m)) }, (_, i) => {
                  const d = shift(m, i),
                    end = !!pickingEnd && d > arrival,
                    closed = busy?.includes(d);
                  const disabled =
                    answer?.key !== key ||
                    d < today ||
                    (!end && closed) ||
                    !!(end && ((endLimit && d > endLimit) || nights(arrival, d) > 90));
                  const rate = quote(data, stay, d, shift(d, 1));
                  return (
                    <button
                      key={d}
                      data-date={d}
                      disabled={disabled}
                      aria-label={(end ? "خروج " : "ورود ") + date(d)}
                      aria-pressed={d === arrival || d === departure}
                      data-range={d > arrival && d < departure}
                      data-friday={(offset + i) % 7 === 6}
                      onClick={() => select(d)}
                    >
                      {fa(i + 1)}
                      <small>{disabled ? "" : closed ? "خروج" : fa(rate / 10000)}</small>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className="pd-hint">
        {answer?.key !== key ? (
          "در حال دریافت تقویم…"
        ) : busy ? (
          "روزهای خط‌خورده قابل انتخاب نیستند. ظرفیت و مبلغ نهایی پس از انتخاب بازه بررسی می‌شود."
        ) : (
          <>
            تقویم در دسترس نیست.{" "}
            <button
              onClick={() => {
                set(undefined);
                retry(load + 1);
              }}
            >
              تلاش دوباره
            </button>
          </>
        )}
      </div>
    </section>
  );
}
