"use client";
import { useState, type ReactNode } from "react";
import { Search, RotateCcw } from "lucide-react";
import {
  fa,
  labels,
  listText,
  matchesList,
  date,
  type Booking,
  type Stay,
  type Workspace,
} from "../Shared/stays";
import "./list-filters.css";

type Status = { value: string; change: (v: string) => void };
type Option = [string, string];
export function ListSearch({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
}) {
  return (
    <label className="lf-query">
      <Search size={17} />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
export function ListBar({
  children,
  count,
  total,
  reset,
  error,
}: {
  children: ReactNode;
  count: number;
  total: number;
  reset: () => void;
  error?: string;
}) {
  return (
    <div className="lf" role="group" aria-label="فیلترهای فهرست">
      <div className="lf-fields">{children}</div>
      <div className="lf-foot">
        <span aria-live="polite">{error || fa(count) + " از " + fa(total) + " مورد"}</span>
        <button type="button" onClick={reset}>
          <RotateCcw size={15} /> پاک کردن فیلترها
        </button>
      </div>
    </div>
  );
}
function select(label: string, value: string, set: (v: string) => void, items: Option[], all = "همه") {
  return (
    <label>
      {label}
      <select aria-label={label} value={value} onChange={(e) => set(e.target.value)}>
        <option value="">{all}</option>
        {items.map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
}
function numeric(label: string, value: string, set: (v: string) => void) {
  return (
    <label>
      {label}
      <input
        inputMode="numeric"
        placeholder="بدون محدودیت"
        value={value}
        onChange={(e) => {
          const n = listText(e.target.value).replace(/[,٬]/g, "");
          if (/^\d{0,14}$/.test(n)) set(n);
        }}
      />
    </label>
  );
}
function useStatus(status?: Status) {
  const [value, change] = useState("");
  return status || { value, change };
}
function options(values: string[]): Option[] {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, "fa")).map((v) => [v, v]);
}
function statuses(keys: string[]): Option[] {
  return keys.map((k) => [k, labels[k] || k]);
}
function usePrices() {
  const [min, low] = useState(""),
    [max, high] = useState("");
  return {
    key: [min, max],
    error: min && max && +min > +max ? "حداقل مبلغ از حداکثر بیشتر است." : "",
    matches: (irr: number) => irr >= +min * 10 && (!max || irr <= +max * 10),
    clear: () => {
      low("");
      high("");
    },
    fields: (
      <>
        {numeric("حداقل مبلغ (تومان)", min, low)}
        {numeric("حداکثر مبلغ (تومان)", max, high)}
      </>
    ),
  };
}
export function useBookingFilters(data: Workspace, rows: Booking[], controlled?: Status, initial = "") {
  const [q, search] = useState(initial),
    [unit, choose] = useState(""),
    [start, from] = useState(""),
    [end, to] = useState(""),
    [order, sort] = useState(""),
    [guests, count] = useState("");
  const status = useStatus(controlled),
    price = usePrices();
  const stays = new Map(data.stays.map((x) => [x.id, x])),
    people = new Map(data.people.map((x) => [x.id, x.name]));
  const units = new Map<string, string>();
  for (const b of rows) {
    const s = stays.get(b.stayId);
    units.set(b.stayId, s ? s.title + " · " + s.city : b.title);
  }
  const error = start && end && start > end ? "تاریخ پایان پیش از شروع است." : price.error;
  const items = error
    ? []
    : rows.filter((b) => {
        const stay = stays.get(b.stayId);
        return (
          (!status.value || status.value === b.status) &&
          (!unit || unit === b.stayId) &&
          (!guests || b.guests === +guests) &&
          (!start || b.departure > start) &&
          (!end || b.arrival <= end) &&
          price.matches(b.totalIrr) &&
          matchesList(
            q,
            b.title,
            stay?.title,
            stay?.city,
            b.id,
            b.stayId,
            b.guest,
            people.get(b.guest),
            people.get(stay?.owner ?? ""),
          )
        );
      });
  if (order)
    items.sort((a, b) =>
      order === "arrival"
        ? a.arrival.localeCompare(b.arrival)
        : order === "high"
          ? b.totalIrr - a.totalIrr
          : order === "low"
            ? a.totalIrr - b.totalIrr
            : a.title.localeCompare(b.title, "fa"),
    );
  const reset = () => {
    status.change("");
    search("");
    choose("");
    from("");
    to("");
    sort("");
    count("");
    price.clear();
  };
  const key = JSON.stringify([q, status.value, unit, start, end, order, guests, price.key]);
  return {
    items,
    key,
    bar: (
      <ListBar count={items.length} total={rows.length} reset={reset} error={error}>
        <ListSearch label="جست‌وجوی نام ویلا، شهر یا کد رزرو" value={q} onChange={search} />
        {select(
          "اقامتگاه",
          unit,
          choose,
          [...units]
            .sort((a, b) => a[1].localeCompare(b[1], "fa"))
            .map(([id, name]) => [id, name + " · " + id.slice(0, 6)]),
          "همه اقامتگاه‌ها",
        )}
        {select(
          "وضعیت رزرو",
          status.value,
          status.change,
          statuses(["requested", "confirmed", "cancelled"]),
          "همه وضعیت‌ها",
        )}
        {select(
          "مرتب‌سازی",
          order,
          sort,
          [
            ["arrival", "تاریخ ورود از قدیم"],
            ["high", "بیشترین مبلغ"],
            ["low", "کمترین مبلغ"],
            ["title", "نام اقامتگاه"],
          ],
          "جدیدترین رزرو",
        )}
        <details>
          <summary>
            تاریخ، مبلغ و تعداد نفرات {[start, end, guests, ...price.key].some(Boolean) ? "•" : ""}
          </summary>
          <div className="lf-fields">
            <label>
              اقامت از
              <input type="date" value={start} onChange={(e) => from(e.target.value)} />
              {start && <small>{date(start)}</small>}
            </label>
            <label>
              اقامت تا
              <input type="date" value={end} onChange={(e) => to(e.target.value)} />
              {end && <small>{date(end)}</small>}
            </label>
            {price.fields}
            {numeric("تعداد مسافر", guests, count)}
          </div>
          <small>رزروهایی که دست‌کم یک شب در این بازه دارند نمایش داده می‌شوند.</small>
        </details>
      </ListBar>
    ),
  };
}
export function useStayFilters(data: Workspace, rows: Stay[], controlled?: Status, initial = "") {
  const [q, search] = useState(initial),
    [city, choose] = useState(""),
    [kind, type] = useState(""),
    [capacity, cap] = useState("");
  const status = useStatus(controlled),
    price = usePrices(),
    people = new Map(data.people.map((p) => [p.id, p.name]));
  const items = rows.filter(
    (s) =>
      (!status.value || status.value === s.status) &&
      (!city || city === s.city) &&
      (!kind || kind === s.kind) &&
      s.capacity >= +capacity &&
      price.matches(s.rateIrr) &&
      matchesList(q, s.title, s.city, s.province, s.district, s.kind, s.id, people.get(s.owner), s.owner),
  );
  const reset = () => {
    search("");
    choose("");
    type("");
    cap("");
    price.clear();
    status.change("");
  };
  return {
    items,
    key: JSON.stringify([q, city, kind, capacity, status.value, price.key]),
    bar: (
      <ListBar total={rows.length} count={items.length} reset={reset} error={price.error}>
        <ListSearch
          label={data.me.role === "admin" ? "جست‌وجوی نام ویلا، مالک یا شهر" : "جست‌وجوی نام ویلا یا شهر"}
          value={q}
          onChange={search}
        />
        {select("شهر", city, choose, options(rows.map((s) => s.city)))}
        {select("نوع اقامتگاه", kind, type, options(rows.map((s) => s.kind)))}
        {select(
          "وضعیت",
          status.value,
          status.change,
          statuses([...new Set(["published", "pending", "rejected", ...rows.map((s) => s.status)])]),
          "همه وضعیت‌ها",
        )}
        <details>
          <summary>ظرفیت و نرخ پایه {capacity || price.key.some(Boolean) ? "•" : ""}</summary>
          <div className="lf-fields">
            {numeric("حداقل ظرفیت", capacity, cap)}
            {price.fields}
          </div>
        </details>
      </ListBar>
    ),
  };
}

export function FilterRows<T>({
  rows,
  label,
  values,
  children,
}: {
  rows: T[];
  label: string;
  values: (row: T) => (string | undefined | null)[];
  children: (row: T, index: number) => ReactNode;
}) {
  const [q, set] = useState("");
  const items = rows.filter((x) => matchesList(q, ...values(x)));
  return (
    <>
      {rows.length > 0 && <ListSearch label={label} value={q} onChange={set} />}
      {rows.length > 0 && !items.length && <small role="status">نتیجه‌ای برای این جست‌وجو پیدا نشد.</small>}
      {items.map(children)}
    </>
  );
}
