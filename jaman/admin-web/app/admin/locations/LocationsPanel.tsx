import { useEffect, useRef, useState } from "react";
import {
  MapPinned,
  Map as MapIcon,
  Building2,
  House,
  EyeOff,
  Plus,
  ChevronLeft,
  RefreshCw,
  Pencil,
  Search,
  ArrowRight,
  Layers3,
  History,
  X,
} from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { fa } from "../../../../../Shared/stays";
import { actions } from "../activity/actions";
import "../../finance/finance.css";
import "./locations.css";

type Context = Pick<Props, "data" | "read" | "run" | "demo">;
const labels = { province: "استان", city: "شهر", district: "منطقه" };
type Level = keyof typeof labels;
const levels = Object.keys(labels) as Level[];
type Row = {
  id: string;
  level: Level;
  parentId: string | null;
  name: string;
  slug: string | null;
  latitude: number | null;
  longitude: number | null;
  sortOrder: number;
  published: boolean;
  visible: boolean;
  revision: number;
  children: number;
  stays: number;
};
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
type Draft = { level: Level; parentId?: string; item?: Row };
const route = "/admin/locations";
const key = (r: Row) => r.level + ":" + r.id;
const href = (r: Row) => route + "/details?level=" + r.level + "&id=" + r.id;
const parent = (level: Level) => levels[levels.indexOf(level) - 1];
const next = (level: Level) => levels[levels.indexOf(level) + 1];
const normalize = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/ك/g, "ک")
    .replace(/ي/g, "ی")
    .replace(/[\s‌]+/g, " ");
function Badge({ row }: { row: Row }) {
  return (
    <span className={"fn-badge " + (row.visible ? "" : row.published ? "pending" : "failed")}>
      {row.visible ? "منتشر شده" : row.published ? "بالادست غیرفعال" : "غیرفعال"}
    </span>
  );
}
function Editor({
  draft,
  rows,
  path,
  close,
  run,
  saved,
}: {
  draft: Draft;
  rows: Row[];
  path: (r: Row) => string;
  close: () => void;
  run: Context["run"];
  saved: () => void;
}) {
  const { item, level } = draft;
  const dialog = useRef<HTMLDialogElement>(null);
  const [published, setPublished] = useState(item?.published ?? true);
  const [parentId, setParent] = useState(item?.parentId || draft.parentId || "");
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const [id] = useState(() => item?.id || crypto.randomUUID());
  const options = rows.filter((x) => x.level === parent(level));
  const upper = options.find((x) => x.id === parentId);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="fn-modal"
      aria-labelledby="edit-location"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="fn-row">
        <h2 id="edit-location">
          {item ? "ویرایش" : "افزودن"} {labels[level]}
        </h2>
        <button disabled={busy} onClick={close} aria-label="بستن">
          <X />
        </button>
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const f = new FormData(e.currentTarget);
          const number = (k: string) => (f.get(k) ? Number(f.get(k)) : null);
          setBusy(true);
          fail("");
          const ok = await run(
            "admin/locations",
            {
              action: item ? "edit" : "create",
              level,
              id,
              parentId: parentId || null,
              name: f.get("name"),
              slug: f.get("slug") || null,
              latitude: number("lat"),
              longitude: number("lng"),
              sortOrder: number("order"),
              published,
              reason: f.get("reason"),
              revision: item?.revision || 0,
            },
            "PUT",
            undefined,
            fail,
          );
          setBusy(false);
          if (ok) saved();
        }}
      >
        {level !== "province" && (
          <label>
            {labels[parent(level)]} بالادست
            <select
              required
              disabled={!!item?.stays || busy}
              value={parentId}
              onChange={(e) => setParent(e.target.value)}
            >
              <option value="">انتخاب کنید</option>
              {options.map((x) => (
                <option key={x.id} value={x.id}>
                  {path(x)}
                  {x.visible ? "" : " (غیرفعال)"}
                </option>
              ))}
            </select>
            {!!item?.stays && <small>به دلیل اتصال اقامتگاه، تغییر بالادست ممکن نیست.</small>}
          </label>
        )}
        <div className="loc-fields">
          <label>
            نام فارسی
            <input
              name="name"
              required
              minLength={2}
              maxLength={level === "city" ? 60 : 100}
              defaultValue={item?.name}
            />
          </label>
          <label>
            نامک انگلیسی (اختیاری)
            <input
              name="slug"
              dir="ltr"
              maxLength={120}
              placeholder="example-city"
              defaultValue={item?.slug || ""}
            />
          </label>
          <label>
            عرض جغرافیایی
            <input
              name="lat"
              dir="ltr"
              type="number"
              step="0.000001"
              min={-90}
              max={90}
              defaultValue={item?.latitude ?? ""}
            />
          </label>
          <label>
            طول جغرافیایی
            <input
              name="lng"
              dir="ltr"
              type="number"
              step="0.000001"
              min={-180}
              max={180}
              defaultValue={item?.longitude ?? ""}
            />
          </label>
          <label>
            ترتیب نمایش
            <input
              name="order"
              type="number"
              required
              min={0}
              max={9999}
              defaultValue={item?.sortOrder ?? 0}
            />
          </label>
          <label className="fn-check">
            <input
              type="checkbox"
              name="published"
              checked={published}
              onChange={(e) => setPublished(e.target.checked)}
            />
            انتشار مقصد
          </label>
        </div>
        <small>مختصات اختیاری و فقط برای مدیران است. هر دو مقدار را با حداکثر ۶ رقم اعشار وارد کنید.</small>
        {published && upper && !upper.visible && (
          <strong className="fn-warning">تا فعال شدن بالادست، این مقصد نمایش داده نمی‌شود.</strong>
        )}
        {item && item.published !== published && (
          <strong className="fn-warning">
            {fa(item.stays)} اقامتگاه متصل است.{" "}
            {published
              ? "فقط مسیرهای فعال دوباره نمایش داده می‌شوند."
              : "جست‌وجو و رزرو جدید در این شاخه متوقف می‌شود. رزروهای قبلی محفوظ می‌مانند."}
          </strong>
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

export default function LocationsPanel({ data, read, run, demo, details }: Context & { details: boolean }) {
  const [catalog, set] = useState<Catalog>();
  const [error, fail] = useState("");
  const [tick, reload] = useState(0);
  const [draft, edit] = useState<Draft>();
  const [query, search] = useState("");
  const [level, filter] = useState("");
  const [status, state] = useState("");
  const [branch, choose] = useState("");
  const [page, jump] = useState(1);
  const [message, notify] = useState("");
  const manage = data.me.permissions?.includes("locations.manage");
  const params = new URLSearchParams(
    details && typeof window !== "undefined" ? window.location.search : "",
  );
  const id = params.get("id"),
    kind = params.get("level");
  const url = "admin/locations" + (id ? "?" + new URLSearchParams({ id, level: kind || "" }) : "");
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
            <a href={route}>مقصدها</a>
          </>
        ) : (
          "در حال دریافت مقصدها…"
        )}
      </section>
    );
  const { rows, history, listings } = catalog;
  const index = new Map(rows.map((r) => [key(r), r]));
  const up = (r?: Row) => (r ? index.get(parent(r.level) + ":" + r.parentId) : undefined);
  const chain = (r: Row) => [up(up(r)), up(r), r].filter((x): x is Row => !!x);
  const path = (r: Row) =>
    chain(r)
      .map((x) => x.name)
      .join(" / ");
  const detail = index.get(kind + ":" + id);
  const selected = index.get(branch);
  const provinces = rows.filter((r) => r.level === "province");
  const cities = rows.filter((r) => r.level === "city");
  const shown = rows.filter(
    (r) =>
      (!selected || up(r) === selected) &&
      (!level || level === r.level) &&
      (!status || status === (r.visible ? "visible" : r.published ? "blocked" : "hidden")) &&
      normalize(path(r) + " " + (r.slug || "")).includes(normalize(query)),
  );
  const pages = Math.max(1, Math.ceil(shown.length / 10)),
    current = Math.min(page, pages);
  const select = (r?: Row) => {
    choose(r ? key(r) : "");
    filter("");
    search("");
    state("");
    jump(1);
  };
  const add = (l: Level, r?: Row) => (
    <button
      key={l}
      disabled={l === "city" ? !provinces.length : l === "district" ? !cities.length : false}
      className={l === (selected ? next(selected.level) : "province") ? "fn-primary" : ""}
      onClick={() =>
        edit({
          level: l,
          parentId: r?.id || (selected && next(selected.level) === l ? selected.id : undefined),
        })
      }
    >
      <Plus />
      افزودن {labels[l]}
    </button>
  );
  const modify = (r: Row) => (
    <button aria-label={"ویرایش " + r.name} onClick={() => edit({ level: r.level, item: r })}>
      <Pencil />
      ویرایش
    </button>
  );
  const stats = [
    [MapIcon, "استان‌ها", provinces.length],
    [Building2, "شهرها", cities.length],
    [MapPinned, "مناطق", rows.length - provinces.length - cities.length],
    [House, "اقامتگاه متصل", provinces.reduce((sum, r) => sum + r.stays, 0)],
    [EyeOff, "خارج از انتشار", rows.filter((r) => !r.visible).length],
  ] as const;
  return (
    <div className="fn stack locations" dir="rtl">
      <div className="fn-row">
        <div>
          <small>مدیریت محتوا و عملیات / مقصدها</small>
          <h1>{detail ? detail.name : "استان‌ها، شهرها و مناطق"}</h1>
        </div>
        <div className="fn-tools">
          {detail ? (
            <>
              <a href={route}>
                <ArrowRight />
                همه مقصدها
              </a>
              {manage && modify(detail)}
              {manage && next(detail.level) && add(next(detail.level), detail)}
            </>
          ) : (
            manage && levels.map((l) => add(l))
          )}
          <button aria-label="به‌روزرسانی" onClick={refresh}>
            <RefreshCw />
          </button>
        </div>
      </div>
      {message && <strong role="status">{message}</strong>}
      {detail ? (
        <>
          <section className="panel stack">
            <div className="fn-row">
              <h3>{path(detail)}</h3>
              <Badge row={detail} />
            </div>
            <div className="loc-data">
              {[
                ["نوع", labels[detail.level]],
                ["نامک", detail.slug],
                ["ترتیب نمایش", fa(detail.sortOrder)],
                ["نسخه", fa(detail.revision)],
                ["عرض جغرافیایی", detail.latitude],
                ["طول جغرافیایی", detail.longitude],
                ["زیرمجموعه", fa(detail.children)],
                ["اقامتگاه متصل", fa(detail.stays)],
                ["شناسه", id],
              ].map(([label, value]) => (
                <div key={label}>
                  <small>{label}</small>
                  <bdi>{value ?? "—"}</bdi>
                </div>
              ))}
            </div>
            <div className="fn-tools">
              {rows
                .filter((r) => up(r) === detail)
                .map((r) => (
                  <a href={href(r)} key={r.id}>
                    {r.name}
                    <ChevronLeft />
                  </a>
                ))}
            </div>
            {!!listings.length && (
              <>
                <h3>اقامتگاه‌های متصل (حداکثر ۵۰ مورد)</h3>
                <div className="fn-tools">
                  {listings.map((x) => (
                    <span className="fn-entry" key={x.id}>
                      {x.name}
                    </span>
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
              <div className="loc-event" key={h.revision}>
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
          <div className="loc-layout">
            <section className="panel loc-tree">
              <h3>
                <Layers3 />
                درخت مقصدها
              </h3>
              <button aria-current={!selected ? "page" : undefined} onClick={() => select()}>
                همه مقصدها <span>{fa(rows.length)}</span>
              </button>
              {provinces.map((p) => (
                <div key={p.id}>
                  <button aria-current={selected === p ? "page" : undefined} onClick={() => select(p)}>
                    {p.name}
                    {!p.visible && <EyeOff />}
                    <span>{fa(p.children)} شهر</span>
                  </button>
                  {selected &&
                    chain(selected).includes(p) &&
                    cities
                      .filter((c) => up(c) === p)
                      .map((c) => (
                        <button
                          className="loc-city"
                          key={c.id}
                          aria-current={selected === c ? "page" : undefined}
                          onClick={() => select(c)}
                        >
                          {c.name}
                          {!c.visible && <EyeOff />}
                          <span>{fa(c.children)} منطقه</span>
                        </button>
                      ))}
                </div>
              ))}
            </section>
            <section className="panel stack loc-body">
              <div className="fn-row">
                <h3>
                  {selected ? path(selected) : "فهرست مقصدها"} · {fa(shown.length)} مورد
                </h3>
                <button onClick={() => select()}>پاک کردن فیلترها</button>
              </div>
              <div className="loc-filters">
                <label>
                  <Search />
                  <input
                    placeholder="جست‌وجوی نام یا نامک"
                    aria-label="جست‌وجوی مقصد"
                    value={query}
                    onChange={(e) => {
                      search(e.target.value);
                      jump(1);
                    }}
                  />
                </label>
                {!selected && (
                  <select
                    aria-label="سطح"
                    value={level}
                    onChange={(e) => {
                      filter(e.target.value);
                      jump(1);
                    }}
                  >
                    <option value="">همه سطوح</option>
                    {levels.map((l) => (
                      <option key={l} value={l}>
                        {labels[l]}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  aria-label="وضعیت"
                  value={status}
                  onChange={(e) => {
                    state(e.target.value);
                    jump(1);
                  }}
                >
                  <option value="">همه وضعیت‌ها</option>
                  <option value="visible">منتشر شده</option>
                  <option value="hidden">غیرفعال</option>
                  <option value="blocked">بالادست غیرفعال</option>
                </select>
              </div>
              <div>
                <div className="loc-line loc-head">
                  <span>مقصد و مسیر</span>
                  <span>زیرمجموعه</span>
                  <span>اقامتگاه</span>
                  <span>انتشار</span>
                  <span>عملیات</span>
                </div>
                {shown.slice((current - 1) * 10, current * 10).map((r) => (
                  <div className="loc-line" key={key(r)}>
                    <a href={href(r)}>
                      <b>{r.name}</b>
                      <small>
                        {up(r) ? path(up(r)!) : "استان"}
                        {r.slug ? " · " + r.slug : ""}
                      </small>
                    </a>
                    {next(r.level) ? (
                      <button onClick={() => select(r)}>
                        {fa(r.children)} {labels[next(r.level)]}
                        <ChevronLeft />
                      </button>
                    ) : (
                      <span>منطقه</span>
                    )}
                    <span>
                      {fa(r.stays)}
                      <em> اقامتگاه</em>
                    </span>
                    <Badge row={r} />
                    <div className="fn-tools">
                      <a href={href(r)}>جزئیات</a>
                      {manage && modify(r)}
                    </div>
                  </div>
                ))}
                {!shown.length && (
                  <p className="fn-empty">
                    {rows.length ? "مقصدی با این مشخصات پیدا نشد." : "هنوز استانی ثبت نشده است."}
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
          </div>
        </>
      )}
      {process.env.NODE_ENV === "development" && demo && <small>محیط آزمایشی جامان · فهرست مقصدها نمونه است.</small>}
      {draft && (
        <Editor
          draft={draft}
          rows={rows}
          path={path}
          run={run}
          close={() => edit(undefined)}
          saved={() => {
            edit(undefined);
            notify("تغییرات مقصد ذخیره شد.");
            refresh();
          }}
        />
      )}
    </div>
  );
}
