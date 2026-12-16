import { useEffect, useRef, useState } from "react";
import {
  ListChecks,
  Layers3,
  EyeOff,
  CircleCheck,
  Unlink,
  Plus,
  Pencil,
  RefreshCw,
  Search,
  X,
  History,
  ArrowRight,
  House,
} from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { groups, symbols, AmenityIcon } from "../../../../../Web/Amenities";
import { fa, type Amenity } from "../../../../../Shared/stays";
import { actions } from "../activity/actions";
import "../../finance/finance.css";
import "./catalog.css";

type Context = Pick<Props, "data" | "read" | "run" | "demo">;
type Row = Amenity & { sortOrder: number; published: boolean; revision: number; stays: number };
type Catalog = {
  rows: Row[];
  history: {
    actor: string;
    action: string;
    atUtc: string;
    target: string;
    reason?: string;
    revision: number;
  }[];
  listings: { id: string; name: string }[];
};
const route = "/admin/amenities";
const normalize = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/ك/g, "ک")
    .replace(/ي/g, "ی")
    .replace(/[\s‌]+/g, " ");
const categories = Object.entries(groups).map(([k, v]) => (
  <option key={k} value={k}>
    {v}
  </option>
));
function Status({ item }: { item: Row }) {
  return (
    <span className={"fn-badge " + (item.published ? "" : "failed")}>
      {item.published ? "فعال" : "غیرفعال"}
    </span>
  );
}
function Editor({
  item,
  run,
  close,
  saved,
}: {
  item?: Row;
  run: Context["run"];
  close: () => void;
  saved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [id] = useState(() => item?.id || crypto.randomUUID());
  const [name, setName] = useState(item?.name || "");
  const [icon, setIcon] = useState(item?.icon && symbols[item.icon] ? item.icon : "check");
  const [published, toggle] = useState(item?.published ?? true);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      className="fn-modal"
      ref={ref}
      aria-labelledby="am-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="fn-row">
        <h2 id="am-title">{item ? "ویرایش امکان" : "افزودن امکان جدید"}</h2>
        <button disabled={busy} onClick={close} aria-label="بستن">
          <X />
        </button>
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const f = new FormData(e.currentTarget);
          setBusy(true);
          fail("");
          const ok = await run(
            "admin/amenities",
            {
              action: item ? "edit" : "create",
              id,
              name,
              icon,
              published,
              category: f.get("category"),
              sortOrder: Number(f.get("order")),
              revision: item?.revision || 0,
              reason: f.get("reason"),
            },
            "PUT",
            undefined,
            fail,
          );
          setBusy(false);
          if (ok) saved();
        }}
      >
        <label>
          نام امکان
          <input
            name="name"
            required
            minLength={2}
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="مثلاً میز بیلیارد"
          />
        </label>
        <div className="am-pair">
          <label>
            دسته‌بندی
            <select name="category" defaultValue={item?.category || "general"}>
              {categories}
            </select>
          </label>
          <label>
            ترتیب نمایش
            <input
              type="number"
              name="order"
              required
              min={0}
              max={9999}
              defaultValue={item?.sortOrder ?? 0}
            />
          </label>
        </div>
        <div className="fn-row">
          <strong>انتخاب نماد</strong>
          <span className="am-preview">
            <AmenityIcon icon={icon} />
            {name || symbols[icon][1]}
          </span>
        </div>
        <div className="am-symbols">
          {Object.entries(symbols).map(([k, [Icon, label]]) => (
            <button
              type="button"
              aria-pressed={icon === k}
              key={k}
              title={label}
              aria-label={label}
              onClick={() => setIcon(k)}
            >
              <Icon />
            </button>
          ))}
        </div>
        <label className="fn-check">
          <input
            name="published"
            type="checkbox"
            checked={published}
            onChange={(e) => toggle(e.target.checked)}
          />
          فعال و قابل انتخاب برای مالکان
        </label>
        {item && item.stays > 0 && (
          <small>
            این تغییر روی {fa(item.stays)} اقامتگاه اعمال می‌شود.{" "}
            {published
              ? "برای امکانات متفاوت، مورد تازه‌ای بسازید."
              : "انتخاب‌های قبلی محفوظ می‌مانند و با فعال‌سازی دوباره نمایش داده می‌شوند."}
          </small>
        )}
        <label>
          دلیل تغییر
          <textarea name="reason" required minLength={5} maxLength={500} placeholder="حداقل ۵ نویسه" />
        </label>
        <label className="fn-check">
          <input name="confirm" required type="checkbox" />
          اطلاعات و وضعیت انتشار را تأیید می‌کنم.
        </label>
        {error && <strong role="alert">{error}</strong>}
        <div className="fn-tools">
          <button className="fn-primary" disabled={busy}>
            {busy ? "در حال ذخیره…" : "ذخیره تغییرات"}
          </button>
          <button type="button" disabled={busy} onClick={close}>
            انصراف
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function AmenityPanel({ data, read, run, demo, details }: Context & { details: boolean }) {
  const [catalog, set] = useState<Catalog>();
  const [error, fail] = useState("");
  const [tick, reload] = useState(0);
  const [draft, edit] = useState<Row | "new">();
  const [query, search] = useState("");
  const [category, group] = useState("");
  const [status, state] = useState("");
  const [order, sort] = useState("priority");
  const [page, jump] = useState(1);
  const [message, notify] = useState("");
  const manage = data.me.permissions?.includes("amenities.manage");
  const id =
    details && typeof window !== "undefined" ? new URLSearchParams(location.search).get("id") : null;
  const url = "admin/amenities" + (id ? "?id=" + encodeURIComponent(id) : "");
  useEffect(() => {
    let live = true;
    fail("");
    set(undefined);
    read<Catalog>(url)
      .then((c) => {
        if (live) set(c);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [url, tick, data]);
  const refresh = () => reload((t) => t + 1);
  if (!catalog)
    return (
      <section className="panel fn fn-tools">
        {error ? (
          <>
            <span role="alert">{error}</span>
            <button onClick={refresh}>تلاش مجدد</button>
            <a href={route}>فهرست امکانات</a>
          </>
        ) : (
          "در حال دریافت امکانات…"
        )}
      </section>
    );
  const { rows, history, listings } = catalog;
  const item = rows.find((x) => x.id === id);
  const shown = rows.filter(
    (r) =>
      (!category || r.category === category) &&
      (!status || (status === "unused" ? !r.stays : r.published === (status === "active"))) &&
      normalize(r.name + " " + groups[r.category]).includes(normalize(query)),
  );
  if (order === "usage") shown.sort((a, b) => b.stays - a.stays);
  if (order === "name") shown.sort((a, b) => a.name.localeCompare(b.name, "fa"));
  const pages = Math.max(1, Math.ceil(shown.length / 10)),
    current = Math.min(page, pages);
  const reset = () => {
    group("");
    search("");
    state("");
    sort("priority");
    jump(1);
  };
  const modify = (r: Row) =>
    manage && (
      <button aria-label={"ویرایش " + r.name} onClick={() => edit(r)}>
        <Pencil />
        ویرایش
      </button>
    );
  const active = rows.filter((r) => r.published).length;
  const stats = [
    [ListChecks, "کل امکانات", rows.length],
    [CircleCheck, "فعال", active],
    [Layers3, "دسته‌های استفاده‌شده", new Set(rows.map((r) => r.category)).size],
    [EyeOff, "غیرفعال", rows.length - active],
    [Unlink, "بدون اقامتگاه", rows.filter((r) => !r.stays).length],
  ] as const;
  return (
    <div className="fn stack am-panel" dir="rtl">
      <div className="fn-row">
        <div>
          <small>مدیریت محتوا و عملیات / امکانات اقامتگاه</small>
          <h1>{item ? item.name : "مدیریت امکانات اقامتگاه"}</h1>
        </div>
        <div className="fn-tools">
          {item ? (
            <>
              <a href={route}>
                <ArrowRight />
                فهرست امکانات
              </a>
              {modify(item)}
            </>
          ) : (
            manage && (
              <button className="fn-primary" onClick={() => edit("new")}>
                <Plus />
                افزودن امکان
              </button>
            )
          )}
          <button aria-label="به‌روزرسانی" onClick={refresh}>
            <RefreshCw />
          </button>
        </div>
      </div>
      {message && <strong role="status">{message}</strong>}
      {item ? (
        <>
          <section className="panel stack">
            <div className="fn-row">
              <h3>
                <span className="am-icon">
                  <AmenityIcon icon={item.icon} />
                </span>
                {item.name}
              </h3>
              <Status item={item} />
            </div>
            <div className="am-data">
              {[
                ["دسته‌بندی", groups[item.category]],
                ["ترتیب نمایش", fa(item.sortOrder)],
                ["نسخه", fa(item.revision)],
                ["اقامتگاه متصل", fa(item.stays)],
                ["شناسه", id],
              ].map(([label, value]) => (
                <div key={label}>
                  <small>{label}</small>
                  <bdi>{value}</bdi>
                </div>
              ))}
            </div>
            {!!listings.length && (
              <>
                <h3>
                  <House />
                  اقامتگاه‌های متصل (حداکثر ۵۰ مورد)
                </h3>
                <div className="fn-tools">
                  {listings.map((x) => (
                    <a href={"/properties/" + x.id + "/review"} key={x.id}>
                      {x.name}
                    </a>
                  ))}
                </div>
              </>
            )}
          </section>
          <section className="panel">
            <h3>
              <History />
              آخرین تغییرات (تا ۵۰ مورد)
            </h3>
            {history.map((h) => (
              <div className="am-event" key={h.revision}>
                <div className="fn-row">
                  <b>
                    {actions[h.action]} · {h.target}
                  </b>
                  <small>
                    {h.actor} ·{" "}
                    {new Date(h.atUtc.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
                      timeZone: "Asia/Tehran",
                    })}
                  </small>
                </div>
                {h.reason}
              </div>
            ))}
            {!history.length && <p>تغییری ثبت نشده است.</p>}
          </section>
        </>
      ) : (
        <>
          <div className="fn-summary">
            {stats.map(([Icon, title, count]) => (
              <article key={title}>
                <div>
                  <Icon />
                  {title}
                </div>
                <b>{fa(count)}</b>
              </article>
            ))}
          </div>
          <section className="panel stack">
            <div className="fn-row">
              <h3>
                <ListChecks />
                فهرست امکانات · {fa(shown.length)} مورد
              </h3>
              <button onClick={reset}>پاک کردن فیلترها</button>
            </div>
            <div className="am-filters">
              <label>
                <Search />
                <input
                  placeholder="جست‌وجوی نام یا دسته"
                  aria-label="جست‌وجوی امکانات"
                  value={query}
                  onChange={(e) => {
                    search(e.target.value);
                    jump(1);
                  }}
                />
              </label>
              <select
                aria-label="دسته‌بندی"
                value={category}
                onChange={(e) => {
                  group(e.target.value);
                  jump(1);
                }}
              >
                <option value="">همه دسته‌ها</option>
                {categories}
              </select>
              <select
                aria-label="وضعیت"
                value={status}
                onChange={(e) => {
                  state(e.target.value);
                  jump(1);
                }}
              >
                <option value="">همه وضعیت‌ها</option>
                <option value="active">فعال</option>
                <option value="hidden">غیرفعال</option>
                <option value="unused">بدون اقامتگاه</option>
              </select>
              <select
                aria-label="مرتب‌سازی"
                value={order}
                onChange={(e) => {
                  sort(e.target.value);
                  jump(1);
                }}
              >
                <option value="priority">ترتیب نمایش</option>
                <option value="usage">پراستفاده‌ترین</option>
                <option value="name">نام الفبایی</option>
              </select>
            </div>
            <div>
              <div className="am-line am-head">
                <span>نام و نماد</span>
                <span>دسته‌بندی</span>
                <span>ترتیب نمایش</span>
                <span>اقامتگاه</span>
                <span>وضعیت</span>
                <span>عملیات</span>
              </div>
              {shown.slice((current - 1) * 10, current * 10).map((r) => (
                <div className="am-line" key={r.id}>
                  <a href={route + "/details?id=" + r.id}>
                    <span className="am-icon">
                      <AmenityIcon icon={r.icon} />
                    </span>
                    <b>{r.name}</b>
                  </a>
                  <span>{groups[r.category]}</span>
                  <span>
                    <em>ترتیب </em>
                    {fa(r.sortOrder)}
                  </span>
                  <span>
                    {fa(r.stays)}
                    <em> اقامتگاه</em>
                  </span>
                  <Status item={r} />
                  <div className="fn-tools">
                    <a href={route + "/details?id=" + r.id}>جزئیات</a>
                    {modify(r)}
                  </div>
                </div>
              ))}
              {!shown.length && (
                <p className="fn-empty">
                  {rows.length ? "امکانی با این مشخصات پیدا نشد." : "هنوز امکانی ثبت نشده است."}
                </p>
              )}
            </div>
            {pages > 1 && (
              <div className="fn-row">
                <button disabled={current === 1} onClick={() => jump(current - 1)}>
                  قبلی
                </button>
                صفحه {fa(current)} از {fa(pages)}
                <button disabled={current === pages} onClick={() => jump(current + 1)}>
                  بعدی
                </button>
              </div>
            )}
          </section>
        </>
      )}
      {process.env.NODE_ENV === "development" && demo && <small>محیط آزمایشی جامان · فهرست امکانات نمونه است.</small>}
      {draft && (
        <Editor
          item={draft === "new" ? undefined : draft}
          run={run}
          close={() => edit(undefined)}
          saved={() => {
            edit(undefined);
            notify("تغییرات امکانات ذخیره شد.");
            refresh();
          }}
        />
      )}
    </div>
  );
}
