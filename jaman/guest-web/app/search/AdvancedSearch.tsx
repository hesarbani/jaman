import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Heart,
  MapPin,
  Map as MapIcon,
  Search,
  SearchX,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { fa, money, type Stay, type Workspace } from "../../../../Shared/stays";
import { groups, symbols, AmenityIcon } from "../../../../Web/Amenities";
import { GuestCover } from "../GuestGallery";
import { StayRating } from "../../../../Web/ReviewPanel";
import type { Props } from "../../../../Web/ui";
import { amount, normalize, nightlyRates, rank, sorts, type Filters } from "./filters";
import { useCenters, position, inside } from "./locations";
import CityMap from "./CityMap";
import "./advanced-search.css";
type Options = {
  compare: (stay: Stay) => React.ReactNode;
  demo: boolean;
  data: Workspace;
  stays: Stay[];
  read: Props["read"];
  favorite: (s: Stay) => void;
  visit: (s: Stay) => void;
  filters: Filters;
  update: (p: Partial<Filters>) => void;
  arrival: string;
  departure: string;
  clearDates: () => void;
  category: number;
  categories: string[];
  chooseCategory: (n: number) => void;
  checking: boolean;
  error: string;
  retry: () => void;
  chooseCity: (city: string) => void;
};
const size = 12;
export default function AdvancedSearch({
  compare,
  demo,
  data,
  stays,
  read,
  favorite,
  visit,
  filters,
  update,
  arrival,
  departure,
  clearDates,
  category,
  categories,
  chooseCategory,
  checking,
  error,
  retry,
  chooseCity,
}: Options) {
  const [term, search] = useState(""),
    [group, pick] = useState("");
  const centers = useCenters(filters.map || !!filters.area);
  const revealMap = useRef(false);
  useEffect(() => {
    if (filters.map && centers && revealMap.current) {
      revealMap.current = false;
      if (window.matchMedia("(max-width: 1210px)").matches)
        document.querySelector(".as-map")?.scrollIntoView({ block: "start" });
    }
  }, [filters.map, centers]);
  const controls = useRef<HTMLDetailsElement>(null),
    top = useRef<HTMLDivElement>(null);
  const rates = useMemo(() => nightlyRates(data, arrival, departure), [data, arrival, departure]);
  const area = filters.area;
  const locating = !!area && !centers;
  const scoped = area ? stays.filter((s) => inside(position(s, centers), area)) : stays;
  const { eligible, list, hits } = rank(scoped, filters, rates, category);
  const candidates = filters.map && area ? rank(stays, filters, rates, category).list : list;
  const items = data.amenities ?? [],
    { ids, any, min, limit } = filters;
  const selected = items.filter((a) => ids.includes(a.id));
  const visible = items.filter(
    (a) =>
      (!group || a.category === group) &&
      normalize(
        [
          a.name,
          groups[a.category],
          symbols[a.icon ?? ""]?.[1],
          a.icon === "wifi" ? "وای فای wifi" : "",
        ].join(" "),
      ).includes(normalize(term)),
  );
  const counts = new Map<string, number>();
  const pool = any ? eligible : list;
  for (const s of pool) for (const id of s.amenityIds ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
  const pages = Math.max(1, Math.ceil(list.length / size)),
    page = Math.min(pages, filters.page);
  const toggle = (id: string) =>
    update({ ids: ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id] });
  const invalid = !!limit && Number(min) > Number(limit);
  const failed = invalid || !!error || checking || locating;
  useEffect(() => {
    if (controls.current) controls.current.open = window.matchMedia("(min-width: 861px)").matches;
  }, []);
  function go(n: number) {
    update({ page: n });
    top.current?.scrollIntoView({ block: "start" });
  }
  const countText = locating
    ? "در حال دریافت موقعیت‌ها…"
    : checking
      ? "در حال بررسی ظرفیت…"
      : failed
        ? "فیلترها را بررسی کنید"
        : fa(list.length) + " اقامتگاه پیدا شد";
  return (
    <section className={"as-layout" + (filters.map && !failed ? " as-map-on" : "")}>
      <div className="as-filters panel">
        <div className="as-line">
          <h2>
            <SlidersHorizontal />
            فیلتر نتایج
          </h2>
          <a href="/search">پاک کردن همه</a>
        </div>
        <details ref={controls} className="as-options">
          <summary>
            <span>فیلتر امکانات اقامتگاه {ids.length > 0 && "(" + fa(ids.length) + ")"}</span>
            <ChevronDown />
          </summary>
          <div className="as-modes" role="group" aria-label="شیوه تطبیق امکانات">
            <button aria-pressed={!any} onClick={() => update({ any: false })}>
              همه موارد
            </button>
            <button aria-pressed={any} onClick={() => update({ any: true })}>
              حداقل یکی
            </button>
          </div>
          <small>
            {any
              ? "داشتن یکی از امکانات انتخابی کافی است."
              : "اقامتگاه باید تمام امکانات انتخابی را داشته باشد."}
          </small>
          <label className="as-lookup">
            <Search />
            <input
              type="search"
              value={term}
              aria-label="جست‌وجوی امکانات"
              onChange={(e) => search(e.target.value)}
              placeholder="مثلاً استخر یا وای‌فای"
            />
          </label>
          <select aria-label="دسته امکانات" value={group} onChange={(e) => pick(e.target.value)}>
            <option value="">همه دسته‌ها</option>
            {Object.entries(groups)
              .filter(([id]) => items.some((x) => x.category === id))
              .map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
          </select>
          <div className="amenity-choices as-items">
            {Object.entries(groups).map(([k, title]) => {
              const options = visible.filter((a) => a.category === k);
              return options.length ? (
                <section key={k}>
                  <h3>{title}</h3>
                  {options.map((a) => (
                    <label key={a.id} className={ids.includes(a.id) ? "as-on" : ""}>
                      <input
                        type="checkbox"
                        aria-label={a.name}
                        checked={ids.includes(a.id)}
                        onChange={() => toggle(a.id)}
                      />
                      <AmenityIcon icon={a.icon} />
                      <span>{a.name}</span>
                      <small aria-label="تعداد اقامتگاه">{failed ? "—" : fa(counts.get(a.id) ?? 0)}</small>
                    </label>
                  ))}
                </section>
              ) : null;
            })}
            {!visible.length && (
              <p>
                {items.length ? "امکانی پیدا نشد." : "هنوز امکاناتی منتشر نشده است."}
                {!!items.length && (
                  <button
                    onClick={() => {
                      search("");
                      pick("");
                    }}
                  >
                    نمایش همه
                  </button>
                )}
              </p>
            )}
          </div>
          <small>
            {any
              ? "تعداد اقامتگاه‌های دارای هر امکان پیش از انتخاب امکانات"
              : "تعداد اقامتگاه‌های دارای این امکان در نتایج فعلی"}
          </small>
          <button
            className="primary as-mobile"
            onClick={() => {
              if (controls.current) controls.current.open = false;
              top.current?.scrollIntoView();
            }}
          >
            مشاهده نتایج {failed ? "" : "(" + fa(list.length) + ")"}
          </button>
        </details>
        <details className="as-more" open={!!(min || limit) || undefined}>
          <summary>
            قیمت هر شب (تومان)
            <ChevronDown />
          </summary>
          <div className="as-range">
            {(["min", "limit"] as const).map((k) => (
              <label key={k}>
                {k === "min" ? "از" : "تا"}
                <input
                  inputMode="numeric"
                  dir="ltr"
                  aria-label={k === "min" ? "حداقل قیمت هر شب" : "حداکثر قیمت هر شب"}
                  value={filters[k] ? fa(+filters[k]) : ""}
                  onChange={(e) => update({ [k]: amount(e.target.value) })}
                  placeholder={k === "min" ? "۰" : "بدون سقف"}
                />
              </label>
            ))}
          </div>
          <small>برای بازه انتخابی، نرخ هر شب پیش از تخفیف بررسی می‌شود.</small>
        </details>
        <details className="as-more">
          <summary>
            نوع اقامتگاه
            <ChevronDown />
          </summary>
          {categories.map((name, i) => (
            <button
              key={i}
              aria-pressed={i === category}
              onClick={() => chooseCategory(i === category ? -1 : i)}
            >
              {i === category && <Check />}
              {name}
            </button>
          ))}
        </details>
      </div>
      <div className="as-content" ref={top}>
        <div className="as-line as-toolbar">
          <h2 role="status">{countText}</h2>
          <label>
            <ArrowDownUp />
            <select
              value={filters.sort}
              aria-label="مرتب‌سازی"
              onChange={(e) => update({ sort: e.target.value as Filters["sort"] })}
            >
              {Object.entries(sorts).map(([key, title]) => (
                <option value={key} key={key}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <button
            aria-pressed={filters.map}
            onClick={() => {
              revealMap.current = !filters.map;
              update({ map: !filters.map, page });
            }}
          >
            <MapIcon />
            {filters.map ? "بستن نقشه" : "نمایش نقشه"}
          </button>
        </div>
        {area || ids.length > 0 || category >= 0 || min || limit || arrival || departure ? (
          <div className="as-chips">
            {area && (
              <button onClick={() => update({ area: undefined })}>
                حذف محدوده نقشه
                <X />
              </button>
            )}
            {selected.map((a) => (
              <button key={a.id} aria-label={"حذف " + a.name} onClick={() => toggle(a.id)}>
                <AmenityIcon icon={a.icon} />
                {a.name}
                <X />
              </button>
            ))}
            {ids.length > 1 && <button onClick={() => update({ ids: [] })}>پاک کردن امکانات</button>}
            {category >= 0 && (
              <button onClick={() => chooseCategory(-1)}>
                {categories[category]}
                <X />
              </button>
            )}
            {(min || limit) && (
              <button onClick={() => update({ min: "", limit: "" })}>
                حذف محدوده قیمت
                <X />
              </button>
            )}
            {(arrival || departure) && (
              <button onClick={clearDates}>
                حذف تاریخ
                <X />
              </button>
            )}
          </div>
        ) : null}
        {invalid ? (
          <p role="alert">حداقل قیمت نمی‌تواند بیشتر از حداکثر باشد.</p>
        ) : error ? (
          <div role="alert">
            {error}
            <button onClick={retry}>تلاش مجدد</button>
          </div>
        ) : checking || locating ? null : !list.length ? (
          <div className="as-empty panel">
            <SearchX />
            <h3>اقامتگاهی با این شرایط پیدا نشد</h3>
            {ids.length > 1 && !any && eligible.some((s) => hits.get(s.id)) && (
              <button className="primary" onClick={() => update({ any: true })}>
                نمایش اقامتگاه‌های دارای حداقل یک مورد
              </button>
            )}
            {ids.length > 0 && <button onClick={() => update({ ids: [] })}>حذف فیلتر امکانات</button>}
            <a href="/search">مشاهده همه اقامتگاه‌ها</a>
          </div>
        ) : (
          <>
            <div className="cards">
              {list.slice((page - 1) * size, page * size).map((s) => {
                const rate = rates.get(s.id)!,
                  saved = data.favorites.includes(s.id);
                const linked = items
                  .filter((a) => s.amenityIds?.includes(a.id))
                  .sort((a, b) => Number(ids.includes(b.id)) - Number(ids.includes(a.id)));
                const shown = linked.slice(0, Math.max(3, hits.get(s.id) ?? 0));
                return (
                  <article className="panel listing" key={s.id}>
                    <div className="as-picture">
                      <GuestCover stay={s} read={read} demo={demo} visit={() => visit(s)} />
                      <button
                        className="heart"
                        aria-label="ذخیره اقامتگاه"
                        aria-pressed={saved}
                        onClick={() => favorite(s)}
                      >
                        <Heart fill={saved ? "#e54c54" : "white"} />
                      </button>
                      <StayRating stay={s} />
                    </div>
                    <div className="as-info">
                      <div className="as-line">
                        <h3>{s.title}</h3>
                        {ids.length > 0 && (
                          <strong>
                            <Check />
                            {fa(hits.get(s.id) ?? 0)} از {fa(ids.length)} امکان
                          </strong>
                        )}
                      </div>
                      <span>
                        <MapPin />
                        {[s.province, s.city, s.district].filter(Boolean).join("، ")}
                      </span>
                      <div className="as-badges">
                        <span>
                          <Users />
                          {fa(s.capacity)} مهمان
                        </span>
                        <span>{s.kind}</span>
                        {compare(s)}
                        {shown.map((a) => (
                          <span className={ids.includes(a.id) ? "as-match" : ""} key={a.id}>
                            <AmenityIcon icon={a.icon} />
                            {a.name}
                          </span>
                        ))}
                        {linked.length > shown.length && (
                          <button onClick={() => visit(s)}>
                            {fa(linked.length - shown.length)} مورد دیگر
                          </button>
                        )}
                      </div>
                      <div className="as-line as-price">
                        <div>
                          {rate.count > 1 ? "میانگین شبانه" : "هر شب"}{" "}
                          <b>{money(Math.round(rate.total / (rate.count || 1) / 10) * 10)}</b>
                          {rate.count > 1 && (
                            <small>
                              جمع {fa(rate.count)} شب {money(rate.total)}
                            </small>
                          )}
                        </div>
                        <button className="primary" onClick={() => visit(s)}>
                          رزرو اقامتگاه
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            {pages > 1 && (
              <div className="as-pages">
                <button disabled={page === 1} onClick={() => go(page - 1)}>
                  <ChevronRight />
                  قبلی
                </button>
                {fa(page)} از {fa(pages)}
                <button disabled={page === pages} onClick={() => go(page + 1)}>
                  بعدی
                  <ChevronLeft />
                </button>
              </div>
            )}
          </>
        )}
      </div>
      {filters.map &&
        !failed &&
        (centers ? (
          <CityMap
            stays={candidates}
            centers={centers}
            rates={rates}
            choose={chooseCity}
            visit={visit}
            area={area}
            apply={(area) => update({ area })}
          />
        ) : (
          <p role="status">در حال بارگذاری نقشه…</p>
        ))}
    </section>
  );
}
