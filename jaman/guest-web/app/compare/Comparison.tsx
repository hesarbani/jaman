import { useEffect, useRef, useState, type ReactNode } from "react";
import { GitCompareArrows, Check, Minus, X, Star, Plus, ArrowRight } from "lucide-react";
import { date, fa, money, nights, type Stay } from "../../../../Shared/stays";
import { keys, policies } from "../../../../Web/HouseRules";
import type { Props } from "../../../../Web/ui";
import GuestConditions from "../../../../Web/GuestConditions";
import { GuestCover } from "../GuestGallery";
import { limit, type Selection } from "./selection";

type Options = Pick<Props, "data" | "read" | "demo"> & {
  selection: Selection;
  arrival: string;
  departure: string;
  guests: number;
  inputs: ReactNode;
  reset: () => void;
  visit: (stay: Stay) => void;
  search: string;
};
type Bill = { totalIrr: number; charges: { night: string; rateIrr: number }[] };
type Result = { bill: Bill } | { error: string };
type Row = [string, (s: Stay) => string | number | boolean | null | undefined, string?];
function text(value: ReturnType<Row[1]>) {
  if (value == null || value === "") return <span className="cmp-unknown">ثبت نشده</span>;
  if (typeof value === "number") return fa(value);
  if (typeof value === "boolean")
    return value ? (
      <span className="cmp-yes">
        <Check />
        دارد
      </span>
    ) : (
      <span className="cmp-no">
        <Minus />
        ندارد
      </span>
    );
  return value;
}
export default function Comparison({
  selection,
  data,
  read,
  demo,
  arrival,
  departure,
  guests,
  inputs,
  reset,
  visit,
  search,
}: Options) {
  const { selected, toggle, clear } = selection;
  const [diff, only] = useState(false),
    [attempt, retry] = useState(0);
  const [quotes, set] = useState<{ key: string; values: Record<string, Result> }>();
  const duration = nights(arrival, departure);
  const dated = !!(arrival && departure && duration > 0 && duration <= 90 && arrival >= data.today);
  const problem = (arrival || departure) && !dated;
  const request = JSON.stringify(
    selected.filter((s) => s.capacity >= guests).map((s) => ({ stayId: s.id, version: s.version })),
  );
  const key = JSON.stringify([request, arrival, departure, guests, attempt, dated]);
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    if (!dated) return;
    let active = true;
    const targets: { stayId: string; version: string }[] = JSON.parse(request);
    set({ key, values: {} });
    for (const t of targets) {
      function save(result: Result) {
        if (active)
          set((prev) =>
            prev?.key === key ? { key, values: { ...prev.values, [t.stayId]: result } } : prev,
          );
      }
      reader
        .current<Bill>("bookings/quote", { ...t, arrival, departure, guests, discountCode: null }, "PUT")
        .then(
          (bill) => save({ bill }),
          (e) => save({ error: e.message || "دریافت قیمت ممکن نشد" }),
        );
    }
    return () => {
      active = false;
    };
  }, [key, dated, request, arrival, departure, guests]);
  const results = quotes?.key === key ? quotes.values : {};
  const pending = dated && selected.some((s) => s.capacity >= guests && !results[s.id]);
  const errors = Object.values(results).some((x) => "error" in x);
  const options = data.stays.filter((s) => !selected.some((x) => x.id === s.id));
  const price = (s: Stay) => {
    if (s.capacity < guests || problem) return;
    if (!dated) return s.rateIrr;
    const r = results[s.id];
    return r && "bill" in r ? r.bill.totalIrr : undefined;
  };
  const prices = selected.flatMap((s) => price(s) ?? []);
  const best = Math.min(...prices);
  const sections: [string, Row[]][] = [
    [
      "مشخصات اقامتگاه",
      [
        ["موقعیت", (s) => [s.province, s.city, s.district].filter(Boolean).join("، ")],
        ["نوع", (s) => [s.kind, s.details?.subtype].filter(Boolean).join(" · ")],
        ["امتیاز مسافران", (s) => (s.rating == null ? null : fa(s.rating) + " از ۵")],
        ["تعداد نظر", (s) => s.reviewCount],
        ["حداکثر ظرفیت", (s) => fa(s.capacity) + " نفر"],
        ["ظرفیت پایه", (s) => (s.details?.baseCapacity ? fa(s.details.baseCapacity) + " نفر" : null)],
        ["اتاق خواب", (s) => (s.details?.baseCapacity ? s.details.bedrooms : null)],
        ["تخت", (s) => (s.details?.baseCapacity ? s.details.beds : null)],
        ["سرویس بهداشتی", (s) => (s.details?.baseCapacity ? s.details.baths : null)],
      ],
    ],
    [
      "امکانات",
      (data.amenities ?? [])
        .filter((a) => selected.some((s) => s.amenityIds?.includes(a.id)))
        .map((a): Row => [a.name, (s) => s.amenityIds?.includes(a.id), a.id]),
    ],
    [
      "قوانین و زمان‌بندی",
      [
        ["ساعت ورود", (s) => s.houseRules?.arrival],
        ["ساعت خروج", (s) => s.houseRules?.departure],
        ...keys.map((k): Row => [
          policies[k],
          (s) => (s.houseRules?.[k] == null ? null : s.houseRules[k] ? "مجاز" : "ممنوع"),
        ]),
        [
          "درآوردن کفش",
          (s) => (s.houseRules?.shoesOff == null ? null : s.houseRules.shoesOff ? "الزامی" : "اختیاری"),
        ],
        [
          "ساعت سکوت",
          (s) =>
            s.houseRules?.quietStart && s.houseRules.quietEnd
              ? s.houseRules.quietStart + " تا " + s.houseRules.quietEnd
              : null,
        ],
        ["توضیحات مالک", (s) => s.houseRules?.rules],
      ],
    ],
  ];
  const differences = diff && selected.length > 1;
  const visible = sections
    .map(([title, rows]) => ({
      title,
      rows: rows.filter(([, get]) => !differences || new Set(selected.map((s) => get(s) ?? null)).size > 1),
    }))
    .filter((x) => x.rows.length);
  return (
    <section className="cmp-page">
      <div className="cmp-head">
        <div>
          <h1>
            <GitCompareArrows />
            مقایسه اقامتگاه‌ها
          </h1>
          <p>تا {fa(limit)} اقامتگاه را برای یک سفر کنار هم بررسی کنید.</p>
        </div>
        <a href={search}>
          <ArrowRight />
          بازگشت به جست‌وجو
        </a>
      </div>
      <div className="cmp-controls panel">
        {inputs}
        {(arrival || departure) && <button onClick={reset}>حذف تاریخ</button>}
        <label className="cmp-add">
          <Plus />
          <select
            aria-label="افزودن اقامتگاه"
            value=""
            disabled={selected.length >= limit || !options.length}
            onChange={(e) => {
              const s = options.find((x) => x.id === e.target.value);
              if (s) toggle(s);
            }}
          >
            <option value="" disabled>
              {selected.length >= limit ? "۴ اقامتگاه انتخاب شد" : "افزودن اقامتگاه"}
            </option>
            {options.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title} · {s.city} {data.favorites.includes(s.id) ? "★" : ""}
              </option>
            ))}
          </select>
        </label>
      </div>
      {selection.notice && <p role="status">{selection.notice}</p>}
      {problem && <p role="alert">تاریخ ورود از امروز و خروج را بین یک تا ۹۰ شب پس از ورود انتخاب کنید.</p>}
      {!selected.length ? (
        <div className="cmp-empty panel">
          <GitCompareArrows />
          <h2>هنوز اقامتگاهی انتخاب نکرده‌اید</h2>
          <p>از فهرست بالا یا دکمه مقایسه روی کارت‌ها شروع کنید.</p>
          <a className="primary" href={search}>
            جست‌وجوی اقامتگاه
          </a>
        </div>
      ) : (
        <>
          <div className="cmp-actions">
            <b>
              {fa(selected.length)} اقامتگاه {selected.length === 1 ? "· یک مورد دیگر اضافه کنید" : ""}
            </b>
            <label>
              <input
                type="checkbox"
                checked={differences}
                disabled={selected.length < 2}
                onChange={(e) => only(e.target.checked)}
              />{" "}
              فقط تفاوت‌ها
            </label>
            <button onClick={clear}>پاک کردن همه</button>
          </div>
          <p className="cmp-hint" role="status">
            {dated
              ? pending
                ? "در حال استعلام قیمت و ظرفیت…"
                : "مبلغ اقامت برای " + fa(duration) + " شب و " + fa(guests) + " مسافر، پیش از کد تخفیف"
              : problem
                ? "برای استعلام قیمت بازه را کامل کنید."
                : "قیمت پایه یک شب نمایش داده می‌شود. برای بررسی ظرفیت و مبلغ سفر، تاریخ را انتخاب کنید."}
            {errors && <button onClick={() => retry((x) => x + 1)}>استعلام دوباره</button>}
          </p>
          {selected.length > 2 && (
            <small className="cmp-slide">برای دیدن بقیه اقامتگاه‌ها، جدول را به طرفین بکشید.</small>
          )}
          <div className="cmp-scroll" tabIndex={0} role="region" aria-label="جدول مقایسه اقامتگاه‌ها">
            <table style={{ minWidth: `calc(var(--cmp-key) + ${selected.length} * var(--cmp-cell))` }}>
              <thead>
                <tr>
                  <th scope="col">اقامتگاه</th>
                  {selected.map((s) => (
                    <th key={s.id} scope="col">
                      <div className="cmp-title">
                        <button onClick={() => visit(s)}>{s.title}</button>
                        <button aria-label={"حذف " + s.title} onClick={() => toggle(s)}>
                          <X />
                        </button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">تصویر</th>
                  {selected.map((s) => (
                    <td key={s.id}>
                      <GuestCover stay={s} demo={demo} read={read} visit={() => visit(s)} />
                    </td>
                  ))}
                </tr>
                <tr className="cmp-price">
                  <th scope="row">{dated ? "مبلغ کل سفر" : "قیمت پایه هر شب"}</th>
                  {selected.map((s) => {
                    const r = results[s.id],
                      value = price(s);
                    return (
                      <td key={s.id}>
                        {value != null ? (
                          <>
                            <strong>{money(value)}</strong>
                            {!pending &&
                              prices.length > 1 &&
                              value === best &&
                              prices.some((x) => x > best) && (
                                <small>
                                  <Star />
                                  کمترین قیمت
                                </small>
                              )}
                            {r && "bill" in r && (
                              <details>
                                <summary>جزئیات هر شب</summary>
                                {r.bill.charges.map((c) => (
                                  <small key={c.night}>
                                    {date(c.night)} · {money(c.rateIrr)}
                                  </small>
                                ))}
                              </details>
                            )}
                          </>
                        ) : (
                          <span>
                            {guests > s.capacity
                              ? "ظرفیت کافی نیست"
                              : problem
                                ? "تاریخ نامعتبر"
                                : r && "error" in r
                                  ? r.error
                                  : "در حال بررسی…"}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <th scope="row">شرایط لغو</th>
                  {selected.map((s) => (
                    <td key={s.id}>
                      <GuestConditions
                        read={read}
                        stay={s}
                        compact
                        arrival={dated ? arrival : undefined}
                        total={dated ? price(s) : undefined}
                      />
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">انتخاب</th>
                  {selected.map((s) => (
                    <td key={s.id}>
                      <button className="primary" onClick={() => visit(s)}>
                        {dated && price(s) != null ? "جزئیات و رزرو" : "مشاهده جزئیات"}
                      </button>
                    </td>
                  ))}
                </tr>
              </tbody>
              {visible.map(({ title, rows }) => (
                <tbody key={title}>
                  <tr className="cmp-section">
                    <th colSpan={selected.length + 1} scope="rowgroup">
                      {title}
                    </th>
                  </tr>
                  {rows.map(([label, get, id]) => (
                    <tr key={id || label}>
                      <th scope="row">{label}</th>
                      {selected.map((s) => (
                        <td key={s.id}>{text(get(s))}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
          {differences && !visible.length && (
            <p>در مشخصات، امکانات و قوانین ثبت‌شده تفاوتی دیده نمی‌شود.</p>
          )}
        </>
      )}
    </section>
  );
}
