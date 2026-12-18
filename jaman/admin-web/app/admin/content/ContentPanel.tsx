"use client";
import {matchesList} from "../../../../../Shared/stays";
import { useEffect, useState, useRef } from "react";
import {
  PanelsTopLeft,
  Eye,
  Clock,
  Archive,
  FilePenLine,
  Plus,
  ChevronLeft,
  History,
  RefreshCw,
} from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { fa } from "../../../../../Shared/stays";
import { BlockView, type Block } from "../../../../../Web/SiteBlocks";
import { jpeg } from "../../../../../Web/SupportImage";
import "../../../../../Web/review-panel.css";
import "../../../../../Web/dispute-panel.css";
import "./content.css";

type Labels = Record<string, string>;
const kinds: Labels = {
  hero: "بنر اصلی",
  banner: "بنر تصویری",
  notice: "اطلاعیه",
  article: "مطلب و صفحه",
  faq: "پرسش متداول",
};
const slots: Labels = { home: "صفحه اصلی", search: "نتایج جست‌وجو", support: "راهنما و پشتیبانی",
  footerIntro: "فوتر · معرفی جامان", footerCity: "فوتر · مقصدهای سفر", footerTravel: "فوتر · رزرو اقامتگاه",
  footerHelp: "فوتر · خدمات مسافران", footerAbout: "فوتر · با جامان", footerContact: "فوتر · تماس",
  footerSocial: "فوتر · شبکه اجتماعی", footerApp: "فوتر · دانلود اپلیکیشن" };
const actions: Labels = {
  draft: "ذخیره پیش‌نویس",
  publish: "تأیید انتشار",
  archive: "بایگانی",
  restore: "بازیابی به پیش‌نویس",
};
const states: Labels = {
  draft: "پیش‌نویس",
  live: "منتشر شده",
  scheduled: "زمان‌بندی شده",
  expired: "منقضی",
  archive: "بایگانی",
};
const options = (items: Labels) =>
  Object.entries(items).map(([v, t]) => (
    <option key={v} value={v}>
      {t}
    </option>
  ));
type Fields = Block & { slot: string; position: number; startUtc?: string | null; endUtc?: string | null };
type Row = {
  id: string;
  title: string;
  kind: string;
  slot: string;
  position: number;
  revision: number;
  action: string;
  startUtc?: string;
  endUtc?: string;
  atUtc: string;
  actorId: string;
  reason: string;
};
type Page = {
  rows: Row[];
  selected?: Fields & { revision: number; contentId: string };
  live: Record<string, number>;
  now: string;
};
const route = "/admin/content",
  detail = route + "/details",
  api = "admin/content";
const utc = (v: string) => new Date(v.replace(/Z?$/, "Z"));
const stamp = (v: string) =>
  utc(v).toLocaleString("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "short", timeStyle: "short" });
const local = (v?: string | null) => (v ? new Date(+utc(v) + 12600000).toISOString().slice(0, 16) : "");
const toUtc = (v: string) => (v ? new Date(v + ":00+03:30").toISOString() : null);
function status(r: Row, now: string) {
  if (r.action === "archive") return "archive";
  if (r.action !== "publish") return "draft";
  if (r.startUtc && utc(r.startUtc) > utc(now)) return "scheduled";
  return r.endUtc && utc(r.endUtc) <= utc(now) ? "expired" : "live";
}
function State({ r, page }: { r: Row; page: Page }) {
  const s = status(r, page.now);
  return (
    <div>
      <span
        className={
          "rv-badge " +
          (s === "live" ? "published" : s === "scheduled" ? "pending" : s === "expired" ? "rejected" : "")
        }
      >
        {states[s]}
      </span>
      {page.live[r.id] && page.live[r.id] !== r.revision && (
        <small>نسخه {fa(page.live[r.id])} روی سایت</small>
      )}
    </div>
  );
}
export default function ContentPanel({
  data,
  read,
  run,
  details,
}: Pick<Props, "data" | "read" | "run"> & { details: boolean }) {
  const [dirty, markDirty] = useState(false);
  const params = new URLSearchParams(location.search),
    id = details ? params.get("id") : null,
    version = params.get("version");
  const [page, set] = useState<Page>(),
    [error, fail] = useState(""),
    [tick, retry] = useState(0),
    [action, choose] = useState("");
  const [q, search] = useState(""),
    [kind, type] = useState(""),
    [slot, place] = useState(""),
    [state, filter] = useState(""),
    [n, move] = useState(1);
  const manage = data.me.permissions?.includes("content.manage"),
    publish = data.me.permissions?.includes("content.publish");
  const path =
    api +
    (id
      ? "?id=" + encodeURIComponent(id) + (version ? "&version=" + encodeURIComponent(version) : "")
      : "");
  useEffect(() => {
    let live = true;
    fail("");
    set(undefined);
    read<Page>(path).then(
      (r) => {
        if (live) set(r);
      },
      (e) => {
        if (live) fail(e.message);
      },
    );
    return () => {
      live = false;
    };
  }, [path, tick]);
  const latest = id ? page?.rows[0] : undefined,
    selected = page?.selected;
  const old = selected && latest && selected.revision !== latest.revision;
  const rows =
    page?.rows.filter(
      (r) =>
        (!kind || r.kind === kind) &&
        (!slot || slot === r.slot) &&
        (!state || status(r, page.now) === state) &&
        matchesList(q,r.title,r.id,r.actorId),
    ) ?? [];
  const metrics = page
    ? ([
        [PanelsTopLeft, "همه محتوا", page.rows.length],
        [Eye, "روی سایت", Object.keys(page.live).length],
        [Clock, "زمان‌بندی شده", page.rows.filter((r) => status(r, page.now) === "scheduled").length],
        [FilePenLine, "پیش‌نویس", page.rows.filter((r) => status(r, page.now) === "draft").length],
        [Archive, "بایگانی", page.rows.filter((r) => r.action === "archive").length],
      ] as const)
    : [];
  const link = detail + "?id=" + id;
  return (
    <div className="rv dp cms" dir="rtl">
      <div className="rv-bar">
        <div>
          <small>مدیریت محتوایی و عملیاتی / محتوای سایت</small>
          <div className="row"><a href="/admin/blog">وبلاگ</a><a href="/admin/pages">برگه‌ها</a><a href="/admin/blog/seo">ابزارهای سئو</a></div>
          <h1>
            {details ? (id ? "جزئیات و نسخه‌های محتوا" : "محتوای جدید") : "مدیریت بنرها و محتوای سایت"}
          </h1>
        </div>
        <div className="rv-tools">
          {details ? (
            <a href={route}>فهرست محتوا</a>
          ) : (
            <>
              {manage && (
                <a href={detail} className="rv-primary">
                  <Plus />
                  افزودن محتوا
                </a>
              )}
              <button onClick={() => retry(tick + 1)}>
                <RefreshCw />
                به‌روزرسانی
              </button>
            </>
          )}
        </div>
      </div>
      {error ? (
        <p role="alert">
          {error} <button onClick={() => retry(tick + 1)}>تلاش دوباره</button>
        </p>
      ) : !page ? (
        <p role="status">دریافت اطلاعات…</p>
      ) : !details ? (
        <>
          <div className="rv-stats">
            {metrics.map(([Icon, label, count]) => (
              <div key={label}>
                <span>
                  <Icon />
                  {label}
                </span>
                <b>{fa(count)}</b>
              </div>
            ))}
          </div>
          <section className="rv-box">
            <div className="rv-filters" onChange={() => move(1)}>
              <input
                type="search"
                aria-label="جستجوی محتوا"
                placeholder="عنوان، شناسه یا نام کاربری مدیر"
                value={q}
                onChange={(e) => search(e.target.value)}
              />
              <select aria-label="نوع محتوا" value={kind} onChange={(e) => type(e.target.value)}>
                <option value="">همه انواع</option>
                {options(kinds)}
              </select>
              <select aria-label="جایگاه" value={slot} onChange={(e) => place(e.target.value)}>
                <option value="">همه جایگاه‌ها</option>
                {options(slots)}
              </select>
              <select aria-label="آخرین وضعیت" value={state} onChange={(e) => filter(e.target.value)}>
                <option value="">همه وضعیت‌ها</option>
                {options(states)}
              </select>
              <button
                onClick={() => {
                  search("");
                  type("");
                  place("");
                  filter("");
                  move(1);
                }}
              >
                پاک کردن
              </button>
            </div>
            <div className="dp-line rv-head">
              <span>عنوان و نوع</span>
              <span>جایگاه</span>
              <span>آخرین وضعیت</span>
              <span>بازه انتشار</span>
              <span>ویرایشگر</span>
              <span>عملیات</span>
            </div>
            {rows.slice((n - 1) * 10, n * 10).map((r) => (
              <article key={r.id} className="dp-line">
                <div>
                  <b>{r.title}</b>
                  <small>
                    {kinds[r.kind]} · نسخه {fa(r.revision)}
                  </small>
                </div>
                <div>
                  {slots[r.slot]}
                  <small>ترتیب {fa(r.position)}</small>
                </div>
                <State r={r} page={page} />
                <div>
                  {r.startUtc ? stamp(r.startUtc) : "با تأیید انتشار"}
                  <small>{r.endUtc ? "تا " + stamp(r.endUtc) : "بدون انقضا"}</small>
                </div>
                <div>
                  {r.actorId}
                  <small>{stamp(r.atUtc)}</small>
                </div>
                <a href={detail + "?id=" + r.id}>
                  جزئیات
                  <ChevronLeft />
                </a>
              </article>
            ))}
            {!rows.length && (
              <div className="cms-empty">
                <PanelsTopLeft size={38} />
                <h3>{page.rows.length ? "موردی پیدا نشد" : "هنوز محتوایی ثبت نشده است"}</h3>
                <p>
                  {page.rows.length
                    ? "فیلترهای فهرست را تغییر دهید."
                    : "بنر، اطلاعیه، مطلب یا پاسخ پرسش‌های متداول را ابتدا به صورت پیش‌نویس ذخیره کنید."}
                </p>
                {manage && !page.rows.length && <a href={detail}>ساخت اولین پیش‌نویس</a>}
              </div>
            )}
            {rows.length > 10 && (
              <div className="rv-bar">
                <button disabled={n === 1} onClick={() => move(n - 1)}>
                  قبلی
                </button>
                صفحه {fa(n)} از {fa(Math.ceil(rows.length / 10))}
                <button disabled={n * 10 >= rows.length} onClick={() => move(n + 1)}>
                  بعدی
                </button>
              </div>
            )}
          </section>
        </>
      ) : (
        <>
          {latest && selected && (
            <section className="rv-box">
              <div className="rv-bar">
                <h2>{selected.title}</h2>
                <State r={latest} page={page} />
              </div>
              <p>
                شناسه <bdi>{id}</bdi> · نمایش نسخه {fa(selected.revision)} از {fa(latest.revision)}
              </p>
              <div className="rv-tools">
                {old ? (
                  <>
                    <a href={link}>بازگشت به آخرین نسخه</a>
                    {manage && <button onClick={() => choose("restore")}>بازیابی این نسخه</button>}
                  </>
                ) : (
                  <>
                    {publish && ["draft", "restore"].includes(latest.action) && (
                      <button disabled={dirty} className="rv-primary" onClick={() => choose("publish")}>
                        انتشار نسخه ذخیره‌شده
                      </button>
                    )}
                    {publish && latest.action !== "archive" && (
                      <button disabled={dirty} className="rv-danger" onClick={() => choose("archive")}>
                        بایگانی
                      </button>
                    )}
                    {dirty && (
                      <small>
                        تغییرات ذخیره نشده‌اند. برای ادامه پیش‌نویس را ذخیره کنید یا{" "}
                        <a href={link}>تغییرات را کنار بگذارید</a>
                      </small>
                    )}
                    {selected.kind === "article" && page.live[latest.id] && (
                      <span>
                        نشانی مطلب <bdi>/pages?id={id}</bdi>
                      </span>
                    )}
                  </>
                )}
              </div>
            </section>
          )}
          {!id && !manage ? (
            <p>مجوز ایجاد محتوا ندارید.</p>
          ) : (
            <Editor
              key={selected?.revision ?? 0}
              initial={selected}
              markDirty={markDirty}
              writable={!!manage && !old}
              run={run}
            />
          )}
          {latest && (
            <section className="rv-box">
              <h3>
                <History />
                تاریخچه نسخه‌ها
              </h3>
              {page.rows.map((r) => (
                <div key={r.revision} className="rv-post rv-bar">
                  <div>
                    <b>
                      {actions[r.action]} · نسخه {fa(r.revision)}{" "}
                      {page.live[r.id] === r.revision ? "· روی سایت" : ""}
                    </b>
                    <p>{r.reason}</p>
                    <small>
                      {r.actorId} · {stamp(r.atUtc)}
                    </small>
                  </div>
                  <a href={link + "&version=" + r.revision}>مشاهده نسخه {fa(r.revision)}</a>
                </div>
              ))}
            </section>
          )}
          {action && latest && selected && (
            <Confirm
              {...{ action, run }}
              payload={{ id, revision: latest.revision, source: selected.revision }}
              close={() => choose("")}
            />
          )}
        </>
      )}
    </div>
  );
}

function Editor({
  markDirty,
  initial,
  writable,
  run,
}: {
  markDirty: (value: boolean) => void;
  initial: Page["selected"];
  writable: boolean;
  run: Props["run"];
}) {
  const [id] = useState(() => initial?.contentId ?? crypto.randomUUID());
  const [value, set] = useState<Fields>(
    initial ?? { kind: "banner", slot: "home", position: 10, title: "", body: "" },
  );
  const [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [confirm, ask] = useState(false);
  const [mobile, resize] = useState(false);
  const update = (patch: Partial<Fields>) => {
    markDirty(true);
    set((old) => ({ ...old, ...patch }));
  };
  const max = value.kind === "article" ? 6000 : value.kind === "faq" ? 1500 : 240;
  const footer = value.slot.startsWith("footer");
  const intro = value.slot === "footerIntro";
  const external = ["footerApp","footerSocial"].includes(value.slot);
  const contact = value.slot === "footerContact";
  const needsBody = intro || ["article", "faq"].includes(value.kind);
  return (
    <div className="cms-grid">
      <form
        className="rv-box cms-editor"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && writable) ask(true);
        }}
      >
        <h3>{writable ? "ویرایش پیش‌نویس" : "مشخصات نسخه"}</h3>
        <fieldset disabled={!writable || busy}>
          <label>
            نوع محتوا
            <select
              name="kind" disabled={footer}
              value={value.kind}
              onChange={(e) =>
                update({ kind: e.target.value, slot: e.target.value === "hero" ? "home" : value.slot })
              }
            >
              {options(kinds)}
            </select>
          </label>
          <label>
            جایگاه نمایش
            <select
              name="slot"
              value={value.slot}
              onChange={(e) => {
                const slot=e.target.value;
                if(slot.startsWith("footer"))update({slot,kind:"notice",image:null,alt:null,label:null,
                  body:slot==="footerIntro"?value.body:"",link:null});
                else update({slot,kind:value.kind==="hero"&&slot!=="home"?"notice":value.kind,link:footer?null:value.link});
              }}
            >
              {options(slots)}
            </select>
          </label>
          <label className="cms-full">
            {footer && <small style={{display:"block"}}>{intro?"اولین معرفی منتشرشده به ترتیب نمایش در فوتر قرار می‌گیرد.":"برای هر پیوند یک ردیف بسازید. پس از انتشار، پیوندهای این گروه جایگزین پیش‌فرض می‌شوند."}</small>}
            {footer&&!intro?"متن پیوند":value.kind === "faq" ? "پرسش" : "عنوان"}
            <input
              name="title"
              required
              minLength={3}
              maxLength={120}
              value={value.title}
              onChange={(e) => update({ title: e.target.value })}
            />
          </label>
          {(!footer||intro)&&<label className="cms-full">
            {value.kind === "faq" ? "پاسخ" : "متن"} · {fa(value.body.length)} از {fa(max)}
            <textarea
              name="body"
              required={needsBody}
              minLength={needsBody ? 3 : 0}
              maxLength={max}
              rows={value.kind === "article" ? 9 : 4}
              value={value.body}
              onChange={(e) => update({ body: e.target.value })}
            />
          </label>}
          {writable && !footer && (
            <label className="cms-full">
              تصویر {value.kind === "banner" ? "الزامی" : "اختیاری"} · JPG یا PNG تا ۱۰ مگابایت
              <input
                type="file"
                accept="image/jpeg,image/png"
                required={!value.image && value.kind === "banner"}
                onChange={async (e) => {
                  const input = e.currentTarget,
                    file = input.files?.[0];
                  if (!file) return;
                  lock(true);
                  fail("");
                  try {
                    update({ image: await jpeg(file) });
                  } catch (err) {
                    input.value = "";
                    fail((err as Error).message);
                  } finally {
                    lock(false);
                  }
                }}
              />
            </label>
          )}
          {value.image && (
            <>
              <label className="cms-full">
                متن جایگزین تصویر
                <input
                  name="alt"
                  required
                  maxLength={160}
                  value={value.alt || ""}
                  onChange={(e) => update({ alt: e.target.value })}
                />
              </label>
              {writable && (
                <button
                  type="button"
                  className="rv-danger"
                  onClick={(e) => {
                    const input = e.currentTarget.form?.querySelector<HTMLInputElement>("input[type=file]");
                    if (input) input.value = "";
                    update({ image: null, alt: null });
                  }}
                >
                  حذف تصویر
                </button>
              )}
            </>
          )}
          <label className="cms-full">
            ترتیب نمایش · عدد کوچک‌تر زودتر نمایش داده می‌شود
            <input
              type="number"
              min={0}
              max={999}
              required
              value={value.position}
              onChange={(e) => update({ position: Number(e.target.value) })}
            />
          </label>
          {!footer&&<label>
            متن دکمه
            <input
              name="label"
              required={!!value.link}
              maxLength={40}
              value={value.label || ""}
              onChange={(e) => update({ label: e.target.value })}
            />
          </label>}
          {!intro&&<label>
            {external?"نشانی رسمی HTTPS":contact?"تلفن یا ایمیل":"مقصد داخلی"}
            <input
              name="link"
              dir="ltr"
              list={external||contact?undefined:"cms-links"}
              required={footer||!!value.label}
              maxLength={200}
              placeholder={external?"https://…":contact?"tel:+98… / mailto:…":value.slot==="footerCity"?"/search?q=رامسر":"/search"}
              value={value.link || ""}
              onChange={(e) => update({ link: e.target.value })}
            />
          </label>}
          <datalist id="cms-links">
            {["/", "/search", "/support", "/account/bookings", "/account/favorites", ...(footer?["/blog","/compare","/trip-planner","/account/messages","/account/loyalty","/account/price-alerts"]:[])].map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
          <small className="cms-full">
            {intro?"متن معرفی را در حداکثر ۲۴۰ نویسه وارد کنید.":external?"فقط نشانی رسمی جامان را وارد کنید.":contact?"نشانی را با tel: یا mailto: شروع کنید.":footer?"مسیر داخلی مانند ‎/blog یا ‎/search?q=رامسر را وارد کنید.":"نشانی داخلی را از فهرست انتخاب کنید یا مسیر یک اقامتگاه یا مطلب را بدون دامنه وارد کنید."}
          </small>
          <label>
            شروع نمایش
            <input
              type="datetime-local"
              name="start"
              value={local(value.startUtc)}
              onChange={(e) => update({ startUtc: toUtc(e.target.value) })}
            />
          </label>
          <label>
            پایان نمایش
            <input
              type="datetime-local"
              name="end"
              value={local(value.endUtc)}
              onChange={(e) => update({ endUtc: toUtc(e.target.value) })}
            />
          </label>
          <small className="cms-full">
            تاریخ‌ها میلادی و ساعت‌ها به وقت تهران هستند. اگر بازه خالی باشد، نمایش از تأیید انتشار تا
            بایگانی ادامه دارد.
          </small>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        {writable && (
          <button type="submit" className="rv-primary" disabled={busy || value.body.length > max}>
            ذخیره پیش‌نویس
          </button>
        )}
      </form>
      <section className="rv-box cms-preview">
        <div className="rv-bar">
          <h3>
            <Eye />
            پیش‌نمایش
          </h3>
          <button onClick={() => resize(!mobile)}>{mobile ? "نمای عریض" : "نمای موبایل"}</button>
        </div>
        <p>
          {slots[value.slot]} · {kinds[value.kind]} · ترتیب {fa(value.position)}
        </p>
        <div style={{ maxWidth: mobile ? 340 : "100%", margin: "auto" }}>
          {footer?<div style={{background:"#eef7f4",padding:18,borderRadius:14,overflowWrap:"anywhere"}}><b>{value.title}</b><p dir={intro?"rtl":"ltr"}>{intro?value.body:value.link}</p></div>:<BlockView
            item={{ ...value, title: value.title || "عنوان محتوا" }}
            preview
            full={value.kind === "article"}
          />}
        </div>
        <p>
          <small>پیش‌نمایش با تغییر فرم به‌روز می‌شود. انتشار فقط روی نسخه ذخیره‌شده انجام می‌شود.</small>
        </p>
      </section>
      {confirm && (
        <Confirm
          run={run}
          action="draft"
          payload={{ id, revision: initial?.revision ?? 0, value }}
          close={() => ask(false)}
        />
      )}
    </div>
  );
}
function Confirm({
  action,
  run,
  payload,
  close,
}: {
  action: string;
  run: Props["run"];
  payload: object;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, lock] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={actions[action]}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const reason = new FormData(e.currentTarget).get("reason");
          lock(true);
          fail("");
          const ok = await run(
            api,
            { ...payload, action, reason },
            "PUT",
            (key) => location.assign(detail + "?id=" + key),
            fail,
          );
          if (!ok) lock(false);
        }}
      >
        <h2>{actions[action]}</h2>
        <p>
          {action === "archive"
            ? "نمایش عمومی و انتشارهای آینده این محتوا متوقف می‌شوند."
            : action === "publish"
              ? "آخرین نسخه ذخیره‌شده طبق بازه نمایش برای بازدیدکنندگان قابل مشاهده می‌شود."
              : "این تغییر به عنوان نسخه تازه ذخیره می‌شود و به تأیید انتشار نیاز دارد."}
        </p>
        <label>
          دلیل اقدام
          <textarea name="reason" minLength={3} maxLength={500} required />
        </label>
        <label className="rv-check">
          <input name="confirm" required type="checkbox" />
          این اقدام را تأیید می‌کنم
        </label>
        {error && <div role="alert">{error}</div>}
        <div className="rv-tools">
          <button className="rv-primary" disabled={busy} type="submit">
            تأیید و ثبت
          </button>
          <button type="button" disabled={busy} onClick={close}>
            انصراف
          </button>
        </div>
      </form>
    </dialog>
  );
}
