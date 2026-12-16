import {matchesList} from "../Shared/stays";
import { useEffect, useRef, useState } from "react";
import {
  Plus,
  RefreshCw,
  Search,
  TicketPercent,
  CalendarDays,
  BadgeCheck,
  Wallet,
  Tag,
  Pencil,
  X,
  ArrowRight,
  History,
  ChevronLeft,
  Copy,
  Trash2,
} from "lucide-react";
import { fa, money } from "../Shared/stays";
import type { Props } from "./ui";
import "./review-panel.css";
import "./campaign-panel.css";

export type Terms = {
  code: string;
  percentBps: number | null;
  fixedIrr: number | null;
  minIrr: number;
  minNights: number;
  maxUses: number;
  capIrr: number | null;
  perGuest: number | null;
  enabled: boolean;
};
type Code = { terms: Terms; uses: number; spentIrr: number };
export type Row = {
  id: string;
  name: string;
  startsUtc: string;
  endsUtc: string;
  ownerId: string | null;
  revision: number;
  enabled: boolean;
  suspended: boolean;
  state: string;
  budgetIrr: number | null;
  spentIrr: number;
  stayIds: string[];
  codes: Code[];
};
export type Page = {
  rows: Row[];
  enabled: boolean;
  listings: { id: string; title: string; owner: string; city: string }[];
  history: { actor: string; action: string; reason: string; atUtc: string; revision: number }[];
  uses: { code: string; title: string; status: string; amountIrr: number; createdUtc: string }[];
};
type Context = Pick<Props, "data" | "read" | "run"> & { details: boolean };
const states: Record<string, string> = {
  active: "فعال",
  paused: "متوقف",
  scheduled: "زمان‌بندی شده",
  expired: "پایان‌یافته",
  exhausted: "اتمام ظرفیت",
  suspended: "تعلیق مدیر",
};
const events: Record<string, string> = {
  created: "ایجاد",
  edited: "ویرایش",
  paused: "توقف",
  enabled: "فعال‌سازی",
  suspended: "تعلیق",
  released: "رفع تعلیق",
};
export const utc = (s: string) => new Date(s.replace(/Z?$/, "Z"));
const stamp = (s: string) =>
  utc(s).toLocaleString("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "short", timeStyle: "short" });
export const tehran = (d: Date) => new Date(d.getTime() + 210 * 60000).toISOString().slice(0, 16);
export const initial = (): Terms => ({
  code: "",
  percentBps: 1000,
  fixedIrr: null,
  minIrr: 0,
  minNights: 1,
  maxUses: 100,
  capIrr: null,
  perGuest: 1,
  enabled: true,
});
export const value = (t: Terms) =>
  t.fixedIrr != null ? money(t.fixedIrr) : fa((t.percentBps || 0) / 100) + "٪";
function Badge({ row }: { row: Row }) {
  return (
    <span
      className={
        "rv-badge " +
        (row.state === "active"
          ? "published"
          : row.state === "scheduled"
            ? "pending"
            : row.suspended
              ? "rejected"
              : "")
      }
    >
      {states[row.state]}
    </span>
  );
}
function Usage({ row }: { row: Row }) {
  return (
    <div className="cp-spend">
      <b>{money(row.spentIrr)}</b>
      <progress max={row.budgetIrr || 1} value={row.spentIrr} />
      <small>از {row.budgetIrr ? money(row.budgetIrr) : "بدون بودجه"}</small>
    </div>
  );
}

function Editor({
  row,
  page,
  admin,
  run,
  close,
  saved,
}: {
  row?: Row;
  page: Page;
  admin: boolean;
  run: Props["run"];
  close: () => void;
  saved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [id] = useState(() => row?.id || crypto.randomUUID());
  const [codes, setCodes] = useState<Terms[]>(() =>
    row?.codes.length ? row.codes.map((c) => c.terms) : [initial()],
  );
  const [stays, select] = useState(row?.stayIds || []),
    [query, search] = useState("");
  const [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  const [sample, test] = useState(2000000),
    [nights, stayLength] = useState(2);
  const [enabled, toggle] = useState(row?.enabled ?? false);
  const [suspended, block] = useState(row?.suspended ?? false);
  const [budget, amount] = useState((row?.budgetIrr || 100000000) / 10);
  const [times] = useState(() => [
    tehran(row ? utc(row.startsUtc) : new Date()),
    tehran(row ? utc(row.endsUtc) : new Date(Date.now() + 30 * 86400000)),
  ]);
  const [start, setStart] = useState(times[0]);
  const [end, setEnd] = useState(times[1]);
  const zoneTime = (value: string) => new Date(value + "+03:30");
  const choices = page.listings.filter(
    (s) =>
      (!row?.ownerId || s.owner === row.ownerId) &&
      matchesList(query,s.title,s.city,s.owner),
  );
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  function patch(i: number, fields: Partial<Terms>) {
    setCodes((list) => list.map((t, j) => (i === j ? { ...t, ...fields } : t)));
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="cp-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="rv-bar">
        <h2 id="cp-title">{row ? "ویرایش کمپین و کدها" : "ایجاد کمپین"}</h2>
        <button aria-label="بستن" disabled={busy} onClick={close}>
          <X />
        </button>
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          if (!stays.length) {
            fail("حداقل یک اقامتگاه انتخاب کنید");
            return;
          }
          const f = new FormData(e.currentTarget);
          const time = (value: string, original?: string) =>
            original && tehran(utc(original)) === value
              ? utc(original).toISOString()
              : zoneTime(value).toISOString();
          if (start >= end) {
            fail("زمان پایان باید بعد از شروع باشد");
            return;
          }
          setBusy(true);
          fail("");
          const ok = await run(
            admin ? "admin/campaigns" : "host/campaigns",
            {
              id,
              action: row ? "edit" : "create",
              revision: row?.revision || 0,
              name: f.get("name"),
              startsUtc: time(start, row?.startsUtc),
              endsUtc: time(end, row?.endsUtc),
              enabled,
              suspended,
              budgetIrr: budget * 10,
              stayIds: stays,
              codes,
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
        <div className="cp-grid">
          <label>
            نام کمپین
            <input name="name" required minLength={2} maxLength={160} defaultValue={row?.name} />
          </label>
          <label>
            بودجه کل (تومان)
            <input
              name="budget"
              type="number"
              min={Math.max(1, (row?.spentIrr || 0) / 10)}
              max={90000000000000}
              required
              value={budget || ""}
              onChange={(e) => amount(+e.target.value)}
            />
          </label>
          <label>
            شروع به وقت تهران
            <input
              name="start"
              type="datetime-local"
              dir="ltr"
              required
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
            <small>{start && zoneTime(start).toLocaleString("fa-IR", { timeZone: "Asia/Tehran" })}</small>
          </label>
          <label>
            پایان به وقت تهران
            <input
              name="end"
              type="datetime-local"
              dir="ltr"
              required
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
            <small>{end && zoneTime(end).toLocaleString("fa-IR", { timeZone: "Asia/Tehran" })}</small>
          </label>
        </div>
        <details className="cp-stays" open={!row}>
          <summary>اقامتگاه‌های مشمول · {fa(stays.length)} انتخاب</summary>
          <input
            placeholder="جست‌وجوی عنوان، شهر یا مالک"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <div>
            {choices.map((x) => (
              <label key={x.id} className="rv-check">
                <input
                  name="stay"
                  type="checkbox"
                  checked={stays.includes(x.id)}
                  onChange={(e) =>
                    select(e.target.checked ? [...stays, x.id] : stays.filter((s) => s !== x.id))
                  }
                />
                {x.title} · {x.city} {admin ? "· " + x.owner : ""}
              </label>
            ))}
            {!choices.length && <small>اقامتگاهی پیدا نشد.</small>}
          </div>
        </details>
        <div className="rv-bar">
          <h3>
            <TicketPercent />
            کدهای تخفیف
          </h3>
          <button
            type="button"
            disabled={codes.length >= 100}
            onClick={() => setCodes([...codes, initial()])}
          >
            <Plus />
            افزودن کد
          </button>
        </div>
        {codes.map((t, i) => {
          const old = row?.codes[i];
          const reduction =
            t.fixedIrr ??
            Math.min(Math.floor((sample * (t.percentBps || 0)) / 10000) * 10, t.capIrr ?? Infinity);
          const gross = sample * 10;
          const preview = !t.enabled
            ? "کد غیرفعال است"
            : gross < t.minIrr || nights < t.minNights
              ? "حداقل خرید یا تعداد شب کافی نیست"
              : reduction <= 0 || reduction >= gross
                ? "مبلغ نهایی باید مثبت باشد"
                : reduction > budget * 10 - (row?.spentIrr || 0)
                  ? "بودجه کافی نیست"
                  : (old?.uses || 0) >= t.maxUses
                    ? "ظرفیت تکمیل است"
                    : "تخفیف " + money(reduction) + " · پرداخت " + money(gross - reduction);
          return (
            <div key={i} className="cp-code">
              <div className="rv-bar">
                <label className="rv-check">
                  <input
                    type="checkbox"
                    checked={t.enabled}
                    onChange={(e) => patch(i, { enabled: e.target.checked })}
                  />
                  کد {fa(i + 1)} فعال باشد
                </label>
                {old ? (
                  <small>{fa(old.uses)} بار استفاده · نام کد ثابت است</small>
                ) : (
                  codes.length > 1 && (
                    <button type="button" onClick={() => setCodes(codes.filter((_, j) => i !== j))}>
                      <Trash2 />
                      حذف
                    </button>
                  )
                )}
              </div>
              <div className="cp-grid cp-terms">
                <label>
                  کد تخفیف
                  <input
                    dir="ltr"
                    name="coupon"
                    required
                    readOnly={!!old}
                    value={t.code}
                    minLength={3}
                    maxLength={60}
                    placeholder="JAMAN10"
                    onChange={(e) => patch(i, { code: e.target.value.toUpperCase().trim() })}
                  />
                </label>
                <label>
                  نوع تخفیف
                  <select
                    name="type"
                    value={t.fixedIrr == null ? "percent" : "fixed"}
                    onChange={(e) =>
                      patch(
                        i,
                        e.target.value === "percent"
                          ? { fixedIrr: null, percentBps: 1000 }
                          : { fixedIrr: 1000000, percentBps: null, capIrr: null },
                      )
                    }
                  >
                    <option value="percent">درصدی</option>
                    <option value="fixed">مبلغ ثابت</option>
                  </select>
                </label>
                {t.fixedIrr == null ? (
                  <label>
                    درصد
                    <input
                      type="number"
                      name="percent"
                      min={0.01}
                      max={100}
                      step={0.01}
                      required
                      value={t.percentBps ? t.percentBps / 100 : ""}
                      onChange={(e) => patch(i, { percentBps: Math.round(+e.target.value * 100) })}
                    />
                  </label>
                ) : (
                  <label>
                    مبلغ (تومان)
                    <input
                      type="number"
                      name="fixed"
                      min={1}
                      required
                      value={t.fixedIrr / 10 || ""}
                      onChange={(e) => patch(i, { fixedIrr: +e.target.value * 10 })}
                    />
                  </label>
                )}
                {t.fixedIrr == null && (
                  <label>
                    سقف مبلغ (تومان)
                    <input
                      type="number"
                      name="cap"
                      min={1}
                      placeholder="بدون سقف"
                      value={t.capIrr ? t.capIrr / 10 : ""}
                      onChange={(e) => patch(i, { capIrr: e.target.value ? +e.target.value * 10 : null })}
                    />
                  </label>
                )}
                <label>
                  حداقل رزرو (تومان)
                  <input
                    type="number"
                    name="minimum"
                    min={0}
                    required
                    value={t.minIrr / 10}
                    onChange={(e) => patch(i, { minIrr: +e.target.value * 10 })}
                  />
                </label>
                <label>
                  حداقل شب
                  <input
                    type="number"
                    required
                    min={1}
                    max={90}
                    value={t.minNights || ""}
                    onChange={(e) => patch(i, { minNights: +e.target.value })}
                  />
                </label>
                <label>
                  کل دفعات مجاز
                  <input
                    type="number"
                    required
                    min={Math.max(1, old?.uses || 0)}
                    max={10000000}
                    value={t.maxUses || ""}
                    onChange={(e) => patch(i, { maxUses: +e.target.value })}
                  />
                </label>
                <label>
                  سهم هر مسافر
                  <input
                    type="number"
                    min={1}
                    max={t.maxUses}
                    placeholder="بدون محدودیت"
                    value={t.perGuest ?? ""}
                    onChange={(e) => patch(i, { perGuest: e.target.value ? +e.target.value : null })}
                  />
                </label>
              </div>
              <strong className="cp-preview">{preview}</strong>
            </div>
          );
        })}
        <h3>پیش‌نمایش مبلغ برای همه کدها</h3>
        <div className="cp-grid">
          <label>
            مبلغ برای محاسبهٔ تخفیف (تومان)
            <input
              type="number"
              min={1}
              max={900000000000}
              required
              value={sample || ""}
              onChange={(e) => test(+e.target.value)}
            />
          </label>
          <label>
            تعداد شب
            <input
              type="number"
              min={1}
              max={90}
              required
              value={nights || ""}
              onChange={(e) => stayLength(+e.target.value)}
            />
          </label>
        </div>
        <small>
          مبالغ بالا نمونه‌اند. اعتبار زمانی، اقامتگاه و سهم مسافر هنگام رزرو بررسی می‌شوند. تخفیف از مبلغ
          رزرو پیش از محاسبه کمیسیون کم می‌شود.
        </small>
        <div className="rv-tools">
          <label className="rv-check">
            <input
              name="enabled"
              type="checkbox"
              checked={enabled}
              onChange={(e) => toggle(e.target.checked)}
            />
            فعال در بازه تعیین‌شده
          </label>
          {admin && row && (
            <label className="rv-check">
              <input
                name="suspended"
                type="checkbox"
                checked={suspended}
                onChange={(e) => block(e.target.checked)}
              />
              تعلیق و قفل ویرایش مالک
            </label>
          )}
        </div>
        <label>
          دلیل تغییر
          <textarea name="reason" required minLength={5} maxLength={500} placeholder="حداقل ۵ نویسه" />
        </label>
        <label className="rv-check">
          <input name="confirm" required type="checkbox" />
          شرایط، بودجه و مبلغ تخفیف را تأیید می‌کنم.
        </label>
        {error && <strong role="alert">{error}</strong>}
        <div className="rv-tools">
          <button className="rv-primary" disabled={busy}>
            {busy ? "در حال ثبت…" : "ذخیره کمپین"}
          </button>
          <button type="button" disabled={busy} onClick={close}>
            انصراف
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function CampaignPanel({ data, read, run, details }: Context) {
  const admin = data.me.role === "admin";
  const manage = !admin || data.me.permissions?.includes("campaigns.manage");
  const route = admin ? "/admin/campaigns" : "/host/campaigns";
  const id =
    details && typeof window !== "undefined" ? new URLSearchParams(location.search).get("id") : null;
  const path = route.slice(1) + (id ? "?id=" + encodeURIComponent(id) : "");
  const [page, set] = useState<Page>(),
    [error, fail] = useState(""),
    [tick, reload] = useState(0);
  const [message, notify] = useState(""),
    [draft, edit] = useState<Row | "new">();
  const [q, search] = useState(""),
    [status, filter] = useState(""),
    [index, jump] = useState(1);
  const refresh = () => reload((t) => t + 1);
  useEffect(() => {
    let live = true;
    fail("");
    read<Page>(path)
      .then((value) => {
        if (live) set(value);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [path, data, tick]);
  if (error)
    return (
      <section className="rv panel">
        <p role="alert">{error}</p>
        <button onClick={refresh}>تلاش مجدد</button>
        <a href={route}>فهرست کمپین‌ها</a>
      </section>
    );
  if (!page) return <p>در حال دریافت کمپین‌ها…</p>;
  const { rows, listings, history, uses } = page;
  const byId=new Map(listings.map(s=>[s.id,s]));
  const selected = id ? rows[0] : undefined;
  const visible = rows.filter(
    (r) =>
      (!status || r.state === status) &&
      matchesList(q,r.name,r.ownerId||"جامان",...r.codes.map(c=>c.terms.code),...r.stayIds.flatMap(id=>[byId.get(id)?.title,byId.get(id)?.city])),
  );
  const pages = Math.max(1, Math.ceil(visible.length / 10)),
    current = Math.min(index, pages);
  const stats = [
    [TicketPercent, "کل کمپین‌ها", fa(rows.length)],
    [BadgeCheck, "فعال", fa(rows.filter((x) => x.state === "active").length)],
    [CalendarDays, "زمان‌بندی شده", fa(rows.filter((x) => x.state === "scheduled").length)],
    [Tag, "کدهای ثبت‌شده", fa(rows.reduce((n, x) => n + x.codes.length, 0))],
    [Wallet, "مصرف بودجه (تومان)", fa(rows.reduce((n, x) => n + x.spentIrr, 0) / 10)],
  ] as const;
  const modify = (r: Row) =>
    manage &&
    (admin || !r.suspended) && (
      <button
        aria-label={"ویرایش " + r.name}
        onClick={() => (admin ? edit(r) : location.assign(route + "/edit?id=" + r.id))}
      >
        <Pencil />
        ویرایش
      </button>
    );
  return (
    <div className="rv cp" dir="rtl">
      <div className="rv-bar">
        <div>
          {admin && <small>مدیریت محتوا و عملیات / بازاریابی</small>}
          {(admin || selected) && <h1>{selected ? selected.name : "کمپین‌ها و کدهای تخفیف"}</h1>}
        </div>
        <div className="rv-tools">
          {selected ? (
            <>
              <a href={route}>
                <ArrowRight />
                همه کمپین‌ها
              </a>
              {!admin && !selected.suspended && (
                <a
                  href={
                    route +
                    "/edit?id=" +
                    selected.id +
                    "&operation=" +
                    (selected.enabled ? "pause" : "resume")
                  }
                >
                  {selected.enabled ? "توقف کمپین" : "فعال‌سازی کمپین"}
                </a>
              )}
              {modify(selected)}
            </>
          ) : (
            manage && (
              <button
                className="rv-primary"
                onClick={() => (admin ? edit("new") : location.assign(route + "/new"))}
              >
                <Plus />
                ایجاد کمپین
              </button>
            )
          )}
          <button aria-label="به‌روزرسانی" onClick={refresh}>
            <RefreshCw />
          </button>
        </div>
      </div>
      {!page.enabled && <strong role="alert">اعمال کد روی رزروها در تنظیمات سرور غیرفعال است.</strong>}
      {message && <strong role="status">{message}</strong>}
      {!selected ? (
        <>
          <div className="rv-stats">
            {stats.map(([Icon, label, count]) => (
              <div key={label}>
                <span>
                  <Icon />
                  {label}
                </span>
                <b>{count}</b>
              </div>
            ))}
          </div>
          <section className="rv-box">
            <div className="rv-filters">
              <label>
                <Search />
                <input
                  placeholder="نام کمپین، ویلا، شهر، مالک یا کد تخفیف"
                  aria-label="جست‌وجوی کمپین"
                  value={q}
                  onChange={(e) => {
                    search(e.target.value);
                    jump(1);
                  }}
                />
              </label>
              <select
                aria-label="وضعیت کمپین"
                value={status}
                onChange={(e) => {
                  filter(e.target.value);
                  jump(1);
                }}
              >
                <option value="">همه وضعیت‌ها</option>
                {Object.entries(states).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <button
                onClick={() => {
                  search("");
                  filter("");
                  jump(1);
                }}
              >
                پاک کردن فیلترها
              </button>
            </div>
            <div className="cp-line cp-head">
              <span>کمپین و کدها</span>
              <span>بازه به وقت تهران</span>
              <span>بودجه مصرفی</span>
              <span>وضعیت</span>
              <span>عملیات</span>
            </div>
            {visible.slice((current - 1) * 10, current * 10).map((r) => (
              <div className="cp-line" key={r.id}>
                <div>
                  <b>{r.name}</b>
                  <small>
                    {admin ? r.ownerId || "جامان" : "کمپین من"} · {fa(r.stayIds.length)} اقامتگاه
                  </small>
                  <div className="rv-tools">
                    {r.codes.slice(0, 2).map((c) => (
                      <code key={c.terms.code}>{c.terms.code}</code>
                    ))}
                    {r.codes.length > 2 && "+" + fa(r.codes.length - 2)}
                  </div>
                </div>
                <div>
                  {stamp(r.startsUtc)}
                  <small>تا {stamp(r.endsUtc)}</small>
                </div>
                <Usage row={r} />
                <Badge row={r} />
                <div className="rv-tools">
                  <a href={route + "/details?id=" + r.id}>
                    جزئیات
                    <ChevronLeft />
                  </a>
                  {modify(r)}
                </div>
              </div>
            ))}
            {!visible.length && (
              <p>{rows.length ? "کمپینی با این مشخصات پیدا نشد." : "هنوز کمپینی ثبت نشده است."}</p>
            )}
            {pages > 1 && (
              <div className="rv-bar">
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
      ) : (
        <>
          <section className="rv-box">
            <div className="rv-bar">
              <h3>اطلاعات کمپین {admin && "· " + (selected.ownerId || "جامان")}</h3>
              <Badge row={selected} />
            </div>
            <div className="rv-meta">
              <div>
                از {stamp(selected.startsUtc)} تا {stamp(selected.endsUtc)} به وقت تهران
              </div>
              <Usage row={selected} />
              <small>
                نسخه {fa(selected.revision)} · {selected.id}
              </small>
            </div>
            <p>
              اقامتگاه‌های مشمول ·{" "}
              {listings
                .filter((x) => selected.stayIds.includes(x.id))
                .map((x) => x.title + " (" + x.city + ")")
                .join("، ")}
            </p>
            <h3>
              <TicketPercent />
              کدهای تخفیف
            </h3>
            {selected.codes.map(({ terms: t, uses, spentIrr }) => (
              <div key={t.code} className="cp-code">
                <div className="rv-bar">
                  <button
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(t.code);
                        notify("کد کپی شد.");
                      } catch {
                        notify("کد را انتخاب و کپی کنید.");
                      }
                    }}
                  >
                    <Copy />
                    <bdi>{t.code}</bdi>
                  </button>
                  <b>
                    {value(t)} {t.capIrr ? "تا سقف " + money(t.capIrr) : ""}
                  </b>
                  <span>
                    {!t.enabled
                      ? "کد متوقف است"
                      : uses >= t.maxUses
                        ? "اتمام ظرفیت"
                        : selected.state === "active" && page.enabled
                          ? "فعال"
                          : "خارج از زمان یا شرایط فعالیت"}
                  </span>
                </div>
                <p>
                  حداقل {fa(t.minNights)} شب · حداقل مبلغ {money(t.minIrr)} · سهم هر مسافر{" "}
                  {t.perGuest ? fa(t.perGuest) : "بدون محدودیت"}
                </p>
                <small>
                  مصرف {fa(uses)} از {fa(t.maxUses)} مرتبه · مجموع تخفیف {money(spentIrr)}
                </small>
              </div>
            ))}
          </section>
          <section className="rv-box">
            <h3>
              <Wallet />
              آخرین مصرف‌ها (تا ۵۰ مورد)
            </h3>
            {uses.map((x, i) => (
              <div key={i} className="rv-bar rv-trip">
                <bdi>{x.code}</bdi>
                <span>{x.title}</span>
                <span>{money(x.amountIrr)}</span>
                <span>
                  {x.status === "cancelled"
                    ? "لغو و بازگشت سهمیه"
                    : x.status === "requested"
                      ? "در انتظار تأیید"
                      : "تأیید شده"}
                </span>
                <small>{stamp(x.createdUtc)}</small>
              </div>
            ))}
            {!uses.length && <p>هنوز کدی استفاده نشده است.</p>}
          </section>
          <section className="rv-box">
            <h3>
              <History />
              سابقه تغییرات (تا ۵۰ مورد)
            </h3>
            {history.map((h) => (
              <div key={h.revision} className="rv-post">
                <div className="rv-bar">
                  <b>
                    {events[h.action.slice(9)]} · {h.actor}
                  </b>
                  <small>{stamp(h.atUtc)}</small>
                </div>
                {h.reason}
              </div>
            ))}
            {!history.length && <p>تغییری ثبت نشده است.</p>}
          </section>
        </>
      )}
      {draft && (
        <Editor
          row={draft === "new" ? undefined : draft}
          page={page}
          admin={admin}
          run={run}
          close={() => edit(undefined)}
          saved={() => {
            edit(undefined);
            notify("تغییرات کمپین ذخیره شد.");
            refresh();
          }}
        />
      )}
    </div>
  );
}
