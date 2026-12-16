"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Sparkles,
  MapPinned,
  Trees,
  Landmark,
  Users,
  Bookmark,
  Printer,
  RefreshCw,
  CalendarDays,
  Trash2,
  Check,
  Star,
  Compass,
  ChevronLeft,
} from "lucide-react";
import { date, fa, digits, money, nights } from "../../../../Shared/stays";
import type { Props } from "../../../../Web/ui";
import { GuestCover } from "../GuestGallery";
import "./planner.css";

type Input = {
  city: string;
  kind: string;
  arrival: string;
  departure: string;
  guests: number;
  budgetIrr: number | null;
  style: string;
  pace: string;
  amenities: string[];
  variation: number;
};
type Option = {
  stayId: string;
  version: string;
  title: string;
  city: string;
  kind: string;
  capacity: number;
  priceIrr: number;
  rating: number | null;
  favorite: boolean;
  reasons: string[];
  days: { day: string; activities: string[] }[];
};
type Result = { options: Option[]; minimumIrr: number | null };
type Saved = { id: string; createdUtc: string; plan: { input: Input; option: Option } };
const styles = [
  ["nature", "طبیعت‌گردی", Trees],
  ["culture", "فرهنگی", Landmark],
  ["family", "خانوادگی", Users],
] as const;
const path = "guest/trip-planner";
const stamp = (value: string) =>
  new Date(value.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "medium",
    timeStyle: "short",
  });
type Context = Pick<Props, "data" | "read" | "demo"> & {
  arrival: string;
  departure: string;
  guests: number;
  inputs: ReactNode;
  restore: (a: string, d: string, g: number) => void;
  destination: string;
};
export default function TripPlanner({
  data,
  read,
  demo,
  arrival,
  departure,
  guests,
  inputs,
  restore,
  destination,
}: Context) {
  const cities = [...new Set(data.stays.map((x) => x.city))].sort((a, b) => a.localeCompare(b, "fa"));
  const kinds = [...new Set(data.stays.map((x) => x.kind))];
  const [city, setCity] = useState(cities.includes(destination) ? destination : ""),
    [kind, setKind] = useState(""),
    [budget, setBudget] = useState(""),
    [style, selectStyle] = useState(data.travel?.style ?? "nature"),
    [pace, setPace] = useState(data.travel?.pace ?? "full"),
    [amenities, selectAmenities] = useState<string[]>([]),
    [variation, vary] = useState(0);
  const [list, history] = useState<Saved[]>([]),
    [error, fail] = useState(""),
    [historyError, listFail] = useState(""),
    [busy, wait] = useState(false),
    [selected, choose] = useState(0),
    [result, set] = useState<{ input: Input; value: Result; saved?: Saved }>(),
    [remove, confirmDelete] = useState(""),
    [notice, tell] = useState("");
  const request = useRef(""),
    initialized = useRef(false),
    output = useRef<HTMLDivElement>(null);
  const input: Input = {
    city,
    kind,
    arrival,
    departure,
    guests,
    budgetIrr: budget ? Number(budget) * 10 : null,
    style,
    pace,
    amenities,
    variation,
  };
  const valid =
    arrival >= data.today &&
    nights(arrival, departure) > 0 &&
    nights(arrival, departure) <= 14 &&
    (!budget || Number(budget) > 0);
  const criteria = (value: Input) =>
    JSON.stringify([
      value.city,
      value.kind,
      value.arrival,
      value.departure,
      value.guests,
      value.budgetIrr,
      value.style,
      value.pace,
      value.amenities,
      value.variation,
    ]);
  const fresh = result && criteria(result.input) === criteria(input);
  const current = fresh ? result.value.options[selected] : undefined;
  const stay = data.stays.find((s) => s.id === current?.stayId);
  const href =
    "/properties/" +
    current?.stayId +
    "?arrival=" +
    arrival +
    "&departure=" +
    departure +
    "&guests=" +
    guests;
  async function load() {
    listFail("");
    try {
      const rows = await read<Saved[]>(path);
      history(rows);
      return rows;
    } catch (e) {
      listFail((e as Error).message);
    }
  }
  function focusResult() {
    requestAnimationFrame(() => output.current?.scrollIntoView({ block: "start" }));
  }
  async function build(change = false, scroll = true) {
    if (!valid || busy) return;
    wait(true);
    fail("");
    tell("");
    request.current = "";
    const next = change ? (variation + 1) % 21 : variation;
    const query = { ...input, variation: next };
    try {
      const value = await read<Result>(path, { action: "plan", input: query }, "PUT");
      vary(next);
      choose(
        change && current
          ? Math.max(
              0,
              value.options.findIndex((x) => x.stayId === current.stayId),
            )
          : 0,
      );
      set({ input: query, value });
      if (scroll) focusResult();
    } catch (e) {
      fail((e as Error).message);
      set(undefined);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    void load();
    if (valid) void build(false, false);
  }, []);
  async function save() {
    if (!current || busy) return;
    wait(true);
    fail("");
    tell("");
    try {
      request.current ||= crypto.randomUUID();
      const { id } = await read<{ id: string }>(
        path,
        {
          action: "save",
          input,
          id: request.current,
          stayId: current.stayId,
          version: current.version,
          expectedIrr: current.priceIrr,
        },
        "PUT",
      );
      const saved = (await load())?.find((x) => x.id === id);
      tell("برنامه در سفرهای ذخیره‌شده ثبت شد.");
      set(
        (prev) =>
          prev && {
            ...prev,
            saved: saved ?? { id, createdUtc: new Date().toISOString(), plan: { input, option: current } },
          },
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  function open(item: Saved) {
    const p = item.plan.input;
    restore(p.arrival, p.departure, p.guests);
    setCity(p.city);
    setKind(p.kind);
    setBudget(p.budgetIrr ? String(p.budgetIrr / 10) : "");
    selectStyle(p.style);
    setPace(p.pace);
    selectAmenities(p.amenities);
    vary(p.variation);
    choose(0);
    set({ input: p, value: { options: [item.plan.option], minimumIrr: null }, saved: item });
    fail("");
    tell("");
    request.current = "";
    focusResult();
  }
  async function discard(id: string) {
    wait(true);
    fail("");
    tell("");
    try {
      await read(path, { action: "delete", id }, "PUT");
      history((old) => old.filter((x) => x.id !== id));
      confirmDelete("");
      if (result?.saved?.id === id) set(undefined);
    } catch (e) {
      listFail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="tp">
      <div className="tp-banner">
        <div>
          <h1>
            <Sparkles />
            برنامه‌ریز هوشمند سفر
          </h1>
          <p>از انتخاب اقامتگاه تا برنامه هر روز، متناسب با سلیقه شما</p>
        </div>
        <a href="#my-trips">
          <Bookmark />
          برنامه‌های من · {fa(list.length)}
        </a>
      </div>
      <div className="tp-grid">
        <fieldset disabled={busy} className="tp-panel tp-settings">
          <h3>
            <MapPinned />
            مشخصات سفر
          </h3>
          <label>
            مقصد
            <select aria-label="مقصد سفر" value={city} onChange={(e) => setCity(e.target.value)}>
              <option value="">همه شهرها</option>
              {[...new Set([...cities, ...(city ? [city] : [])])].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <div className="tp-dates">{inputs}</div>
          {(!arrival ||
            !departure ||
            arrival < data.today ||
            nights(arrival, departure) < 1 ||
            nights(arrival, departure) > 14) && (
            <small>از امروز، بازه‌ای بین ۱ تا ۱۴ شب انتخاب کنید.</small>
          )}
          <label>
            بودجه کل اقامت به تومان{" "}
            <input
              name="tripBudget"
              inputMode="numeric"
              placeholder="بدون محدودیت"
              value={budget}
              onChange={(e) => {
                const s = digits(e.target.value).replace(/[\s,،٬]/g, "");
                if (/^\d{0,12}$/.test(s)) setBudget(s);
              }}
            />
          </label>
          {budget && (
            <small>{Number(budget) > 0 ? money(Number(budget) * 10) : "مبلغ مثبت وارد کنید."}</small>
          )}
          <label>
            نوع اقامتگاه
            <select aria-label="نوع اقامتگاه" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">همه اقامتگاه‌ها</option>
              {[...new Set([...kinds, ...(kind ? [kind] : [])])].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          {(data.amenities?.length || amenities.length) > 0 && (
            <details>
              <summary>امکانات ضروری · {fa(amenities.length)}</summary>
              <div className="tp-chips">
                {data.amenities?.map((a) => (
                  <button
                    key={a.id}
                    aria-pressed={amenities.includes(a.id)}
                    disabled={amenities.length >= 12 && !amenities.includes(a.id)}
                    onClick={() =>
                      selectAmenities((old) =>
                        old.includes(a.id) ? old.filter((x) => x !== a.id) : [...old, a.id],
                      )
                    }
                  >
                    {a.name}
                  </button>
                ))}
                <button onClick={() => selectAmenities([])}>پاک کردن</button>
              </div>
            </details>
          )}
          <b>سبک سفر</b>
          <div className="tp-styles">
            {styles.map(([key, label, Icon]) => (
              <button key={key} aria-pressed={style === key} onClick={() => selectStyle(key)}>
                <Icon />
                {label}
              </button>
            ))}
          </div>
          <div className="tp-pace">
            <button aria-pressed={pace === "slow"} onClick={() => setPace("slow")}>
              آرام و با استراحت
            </button>
            <button aria-pressed={pace === "full"} onClick={() => setPace("full")}>
              پرگردش
            </button>
          </div>
          <button className="primary" disabled={!valid || busy} onClick={() => build()}>
            <Sparkles />
            {busy ? "در حال بررسی…" : "ساخت برنامه سفر"}
          </button>
          <small>
            پیشنهادها با قواعد محلی جامان تهیه می‌شوند. ساخت و ذخیره برنامه رزروی ایجاد نمی‌کند.
          </small>
        </fieldset>
        <div className="tp-output" ref={output} aria-busy={busy}>
          {error && <p role="alert">{error}</p>}
          {notice && fresh && (
            <p role="status">
              <Check />
              {notice}
            </p>
          )}
          {!fresh || !current ? (
            <div className="tp-panel tp-empty">
              <Compass />
              <h3>
                {busy
                  ? "بررسی قیمت و ظرفیت…"
                  : !fresh
                    ? "برای دیدن پیشنهادها برنامه بسازید"
                    : "اقامتگاه مطابق پیدا نشد"}
              </h3>
              {fresh &&
              !current &&
              result.value.minimumIrr &&
              input.budgetIrr &&
              result.value.minimumIrr > input.budgetIrr ? (
                <>
                  <p>حداقل هزینه اقامت برای این شرایط {money(result.value.minimumIrr)} است.</p>
                  <button onClick={() => setBudget("")}>برداشتن محدودیت بودجه</button>
                </>
              ) : (
                <p>تاریخ، مقصد، تعداد مسافر و امکانات را بررسی کنید.</p>
              )}
            </div>
          ) : (
            <>
              <div className="tp-panel">
                <div className="tp-row">
                  <h3>
                    <MapPinned />
                    {result.saved ? "برنامه ذخیره‌شده" : "اقامتگاه پیشنهادی"}
                  </h3>
                  <span>
                    {fa(nights(arrival, departure))} شب · {fa(guests)} نفر ·{" "}
                    {styles.find((x) => x[0] === style)?.[1]}
                  </span>
                </div>
                {result.value.options.length > 1 && (
                  <div className="tp-options">
                    {result.value.options.map((o, i) => (
                      <button
                        key={o.stayId}
                        disabled={busy}
                        aria-pressed={i === selected}
                        onClick={() => {
                          choose(i);
                          request.current = "";
                          tell("");
                          fail("");
                          set({ ...result, saved: undefined });
                        }}
                      >
                        {o.title}
                        <small>{money(o.priceIrr)}</small>
                      </button>
                    ))}
                  </div>
                )}
                <div className="tp-stay">
                  {stay && (
                    <GuestCover stay={stay} demo={demo} read={read} visit={() => location.assign(href)} />
                  )}
                  <div>
                    <h2>{current.title}</h2>
                    <p>
                      {current.city} · {current.kind} · ظرفیت {fa(current.capacity)} نفر{" "}
                      {current.rating != null && (
                        <span>
                          <Star />
                          {fa(Math.round(current.rating * 10) / 10)}
                        </span>
                      )}
                    </p>
                    <div className="tp-reasons">
                      {current.reasons.map((r) => (
                        <span key={r}>{r}</span>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="tp-bill">
                  <span>
                    هزینه کل اقامت<b>{money(current.priceIrr)}</b>
                  </span>
                  <span>
                    سهم تقریبی هر نفر<b>{money(Math.round(current.priceIrr / guests / 10) * 10)}</b>
                  </span>
                  {input.budgetIrr != null && (
                    <span>
                      مانده بودجه اقامت<b>{money(input.budgetIrr - current.priceIrr)}</b>
                    </span>
                  )}
                </div>
                {result.saved && (
                  <small>
                    ذخیره در {stamp(result.saved.createdUtc)} · برای دریافت قیمت و ظرفیت امروز دوباره برنامه
                    بسازید.
                  </small>
                )}
                <small>
                  مبلغ پیش از کد تخفیف است و غذا، رفت‌وآمد و تفریح را شامل نمی‌شود. قیمت و ظرفیت هنگام رزرو
                  دوباره بررسی می‌شود.
                </small>
                <div className="tp-actions">
                  {stay && valid && (
                    <a href={href} className="primary">
                      مشاهده و رزرو
                      <ChevronLeft />
                    </a>
                  )}
                  <button disabled={busy || !!result.saved} onClick={save}>
                    <Bookmark />
                    {result.saved ? "ذخیره شده" : "ذخیره برنامه"}
                  </button>
                  <button onClick={() => window.print()}>
                    <Printer />
                    چاپ برنامه
                  </button>
                </div>
              </div>
              <div className="tp-panel">
                <div className="tp-row">
                  <h3>
                    <CalendarDays />
                    برنامه روزانه در {current.city}
                  </h3>
                  <button disabled={busy || !valid} onClick={() => build(true)}>
                    <RefreshCw />
                    پیشنهاد دیگر
                  </button>
                </div>
                <small>
                  فعالیت‌ها پیشنهادی‌اند. پیش از رفتن، امکان بازدید و ساعت فعالیت را بررسی کنید.
                </small>
                {current.days.map((d, i) => (
                  <div className="tp-day" key={d.day}>
                    <div>
                      <b>روز {fa(i + 1)}</b>
                      <small>{date(d.day)}</small>
                    </div>
                    <ol>
                      {d.activities.map((activity, j) => (
                        <li key={j}>{activity}</li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="tp-panel tp-history" id="my-trips">
        <div className="tp-row">
          <h3>
            <Bookmark />
            برنامه‌های ذخیره‌شده
          </h3>
          <button disabled={busy} onClick={load}>
            <RefreshCw />
            تازه‌سازی
          </button>
        </div>
        {historyError && <p role="alert">{historyError}</p>}
        {!list.length && !historyError && <p>هنوز برنامه‌ای ذخیره نکرده‌اید.</p>}
        {list.map(({ id, plan }, i) => (
          <div key={id} className="tp-row">
            <div>
              <b>
                {plan.option.city} · {plan.option.title}
              </b>
              <small>
                {date(plan.input.arrival)} تا {date(plan.input.departure)} · {money(plan.option.priceIrr)} ·{" "}
                {plan.input.departure <= data.today
                  ? "گذشته"
                  : plan.input.arrival <= data.today
                    ? "در سفر"
                    : "پیش رو"}
              </small>
            </div>
            <div className="tp-actions">
              {remove === id ? (
                <>
                  <span>برنامه حذف شود؟</span>
                  <button disabled={busy} onClick={() => discard(id)}>
                    تأیید حذف
                  </button>
                  <button onClick={() => confirmDelete("")}>انصراف</button>
                </>
              ) : (
                <>
                  <button disabled={busy} onClick={() => open(list[i])}>
                    مشاهده برنامه
                  </button>
                  <button disabled={busy} onClick={() => confirmDelete(id)}>
                    <Trash2 />
                    حذف
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
