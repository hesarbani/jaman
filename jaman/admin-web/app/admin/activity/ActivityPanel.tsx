import { useEffect, useRef, useState } from "react";
import {
  ScrollText,
  Users,
  ShieldBan,
  CircleAlert,
  Search,
  Download,
  RefreshCw,
  X,
  ChevronLeft,
  ChevronRight,
  Eye,
} from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { fa } from "../../../../../Shared/stays";
import { actions } from "./actions";
import "./activity.css";

type Row = {
  id: string;
  action: string;
  actorName: string | null;
  actorId: string;
  atUtc: string;
  target: string | null;
  requestId: string | null;
  resourceId: string;
  statusCode: number | null;
  sessionId: string | null;
  reason: string;
  revision: number | null;
};
type Report = {
  total: number;
  managers: number;
  denied: number;
  failed: number;
  size: number;
  page: number;
  snapshot: string;
  items: Row[];
};
const categories: Record<string, string> = {
  account: "حساب کاربران",
  host: "مالکان",
  session: "نشست‌ها",
  role: "نقش‌ها",
  fraud: "تقلب",
  stay: "اقامتگاه‌ها",
  booking: "رزروها",
  ticket: "تیکت‌ها",
  audit: "گزارش مدیران",
  payment: "پرداخت‌ها",
  wallet: "کیف پول",
  commission: "کمیسیون جامان",
  payout: "تسویه مالکان",
  refund: "استرداد وجه",
  reconciliation: "مغایرت‌گیری بانکی",
  financialreport: "گزارش مالی",
  location: "مدیریت مقصدها",
  amenity: "امکانات اقامتگاه",
  review: "نظرات و امتیازات",
  campaign: "کمپین‌ها و کدهای تخفیف",
  verification: "احراز هویت کاربران",
  ai: "هوش مصنوعی",
  backup: "پشتیبان‌گیری و بازیابی",
  monitoring: "مانیتورینگ سیستم",
  integration: "سرویس‌های خارجی",
  broadcast: "اعلان گروهی",
  content: "بنر و محتوای سایت",
  dispute: "اختلاف مالک و مسافر",
};
const states = { success: "موفق", denied: "رد دسترسی", failed: "ناموفق", legacy: "سابقه قدیمی" };
const state = (r: Row) =>
  r.statusCode === null
    ? "legacy"
    : [401, 403].includes(r.statusCode)
      ? "denied"
      : r.statusCode >= 400
        ? "failed"
        : "success";
const stamp = (s: string) =>
  new Date(s).toLocaleString("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "short", timeStyle: "medium" });
const resource = (r: Row) =>
  r.resourceId === "00000000-0000-0000-0000-000000000000" ? null : r.resourceId;
const name = (r: Row) => actions[r.action] || r.action;
const blank = { q: "", actorId: "", category: "", outcome: "", from: "", to: "" };
function save(csv: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  link.download = "jaman-activity-" + new Date().toISOString().slice(0, 10) + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export default function ActivityPanel({ data, read, run }: Pick<Props, "data" | "read" | "run">) {
  const can = (permission: string) => data.me.permissions?.includes(permission);
  const initial = { ...blank, actorId: new URLSearchParams(location.search).get("actorId") || "" };
  const [draft, edit] = useState(initial),
    [filter, set] = useState(initial),
    [page, go] = useState(1),
    [snapshot, at] = useState(""),
    [tick, bump] = useState(0);
  const [report, show] = useState<Report>(),
    [error, fail] = useState(""),
    [modal, open] = useState<Row | "export">(),
    [busy, wait] = useState(false),
    [reason, why] = useState(""),
    [issue, warn] = useState(""),
    [notice, tell] = useState("");
  const ref = useRef<HTMLDialogElement>(null);
  const fields = Object.fromEntries(Object.entries(filter).filter(([, v]) => v));
  const path =
    "admin/activity?" +
    new URLSearchParams({ ...fields, page: String(page), ...(snapshot ? { snapshot } : {}) });
  useEffect(() => {
    let live = true;
    fail("");
    show(undefined);
    read<Report>(path)
      .then((value) => {
        if (live) show(value);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [data, path, tick]);
  useEffect(() => {
    if (modal) {
      const dialog = ref.current!;
      dialog.showModal();
      return () => dialog.close();
    }
  }, [modal]);
  function apply(value: typeof blank) {
    set(value);
    edit(value);
    go(1);
    at("");
    bump((v) => v + 1);
    tell("");
  }
  const people = data.people.filter((p) => p.role === "admin");
  const r = modal === "export" ? undefined : modal;
  const dirty = Object.keys(blank).some(
    (key) => draft[key as keyof typeof blank] !== filter[key as keyof typeof blank],
  );
  const pages = report ? Math.ceil(report.total / report.size) : 0;
  function move(n: number) {
    at(report!.snapshot);
    go(n);
  }
  return (
    <div className="activity stack">
      <div className="ac-row">
        <div>
          <strong>دفتر فعالیت مدیران</strong>
          <small>زمان‌ها به وقت تهران {report && " · تا " + stamp(report.snapshot)}</small>
        </div>
        <div className="ac-tools">
          <button onClick={() => apply(filter)}>
            <RefreshCw />
            تازه‌سازی
          </button>
          {can("audit.export") && (
            <button
              className="ac-main"
              disabled={!report?.total || dirty || report.total > 5000}
              onClick={() => {
                why("");
                warn("");
                open("export");
              }}
            >
              <Download />
              خروجی CSV
            </button>
          )}
        </div>
      </div>
      <div className="ac-summary">
        {(
          [
            ["کل رویدادها", report?.total, ScrollText],
            ["مدیران فعال", report?.managers, Users],
            ["رد دسترسی", report?.denied, ShieldBan],
            ["سایر خطاها", report?.failed, CircleAlert],
          ] as const
        ).map(([label, count, Icon]) => (
          <div key={label} className="panel">
            <Icon />
            <div>
              {label}
              <b>{count === undefined ? "—" : fa(count)}</b>
            </div>
          </div>
        ))}
      </div>
      <form
        className="panel ac-filters"
        onSubmit={(e) => {
          e.preventDefault();
          apply({ ...draft, q: draft.q.trim() });
        }}
      >
        <label>
          جست‌وجو
          <input
            type="search"
            placeholder="نام مدیر، هدف یا شناسه درخواست"
            value={draft.q}
            maxLength={100}
            onChange={(e) => edit({ ...draft, q: e.target.value })}
          />
        </label>
        <label>
          مدیر
          <select value={draft.actorId} onChange={(e) => edit({ ...draft, actorId: e.target.value })}>
            <option value="">همه مدیران</option>
            {draft.actorId && !people.some((p) => p.id === draft.actorId) && (
              <option value={draft.actorId}>{draft.actorId}</option>
            )}
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          بخش
          <select value={draft.category} onChange={(e) => edit({ ...draft, category: e.target.value })}>
            <option value="">همه بخش‌ها</option>
            {Object.entries(categories)
              .filter(([k]) => k !== "fraud" || can("fraud.read"))
              .map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
          </select>
        </label>
        <label>
          نتیجه
          <select value={draft.outcome} onChange={(e) => edit({ ...draft, outcome: e.target.value })}>
            <option value="">همه نتایج</option>
            {Object.entries(states).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        {(["from", "to"] as const).map((k) => (
          <label key={k}>
            {k === "from" ? "از" : "تا"} تاریخ میلادی
            <input
              type="date"
              dir="ltr"
              min={(k === "to" && draft.from) || "1900-01-01"}
              max={(k === "from" && draft.to) || "9998-12-31"}
              value={draft[k]}
              onChange={(e) => edit({ ...draft, [k]: e.target.value })}
            />
          </label>
        ))}
        <div className="ac-tools">
          <button className="ac-main">
            <Search />
            اعمال فیلتر
          </button>
          <button type="button" onClick={() => apply(blank)}>
            پاک کردن
          </button>
        </div>
      </form>
      {notice && <div role="status">{notice}</div>}
      {dirty && <small>برای دیدن نتایج جدید، فیلترها را اعمال کنید.</small>}
      {report && report.total > 5000 && can("audit.export") && (
        <small>برای دریافت خروجی، نتایج را به ۵۰۰۰ رویداد محدود کنید.</small>
      )}
      <section className="panel ac-list" aria-label="رویدادها">
        {error ? (
          <div className="ac-empty" role="alert">
            {error}
            <button onClick={() => bump((v) => v + 1)}>تلاش دوباره</button>
          </div>
        ) : !report ? (
          <p className="ac-empty" role="status">
            در حال دریافت رویدادها…
          </p>
        ) : !report.items.length ? (
          <div className="ac-empty">
            <ScrollText />
            رویدادی برای این فیلترها ثبت نشده است.<button onClick={() => apply(blank)}>نمایش همه</button>
          </div>
        ) : (
          <>
            <div className="ac-line ac-head">
              <span>مدیر</span>
              <span>فعالیت</span>
              <span>هدف</span>
              <span>تاریخ و ساعت</span>
              <span>نتیجه</span>
              <span>بررسی</span>
            </div>
            {report.items.map((x) => (
              <div className="ac-line" key={x.id}>
                <div>
                  <strong>{x.actorName || x.actorId}</strong>
                  {x.actorName && (
                    <small>
                      <bdi>{x.actorId}</bdi>
                    </small>
                  )}
                </div>
                <div>
                  <strong>{name(x)}</strong>
                  <small>{categories[x.action.split(".")[0]]}</small>
                </div>
                <bdi title={x.target || resource(x) || ""}>{x.target || resource(x) || "—"}</bdi>
                <time dateTime={x.atUtc}>{stamp(x.atUtc)}</time>
                <span className={"ac-tag " + state(x)}>{states[state(x)]}</span>
                <button aria-label={"جزئیات " + name(x)} onClick={() => open(x)}>
                  <Eye />
                  جزئیات
                </button>
              </div>
            ))}
            <div className="ac-row ac-pages">
              <small>
                صفحه {fa(page)} از {fa(pages)} · {fa(report.total)} رویداد
              </small>
              <div className="ac-tools">
                <button disabled={page <= 1} onClick={() => move(page - 1)}>
                  <ChevronRight />
                  قبلی
                </button>
                <button disabled={page >= pages} onClick={() => move(page + 1)}>
                  بعدی
                  <ChevronLeft />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
      {modal && (
        <dialog
          ref={ref}
          className="ac-dialog"
          aria-labelledby="ac-title"
          onCancel={(e) => {
            if (busy) e.preventDefault();
            else open(undefined);
          }}
        >
          <div className="ac-row">
            <h2 id="ac-title">{r ? "جزئیات رویداد" : "دریافت خروجی CSV"}</h2>
            <button aria-label="بستن" disabled={busy} onClick={() => open(undefined)}>
              <X />
            </button>
          </div>
          {r ? (
            <>
              <dl>
                {[
                  ["مدیر", r.actorName],
                  ["شناسه مدیر", r.actorId],
                  ["زمان تهران", stamp(r.atUtc)],
                  ["فعالیت", name(r)],
                  ["کد عملیات", r.action],
                  ["نتیجه", states[state(r)]],
                  ["کد پاسخ", r.statusCode],
                  ["هدف", r.target],
                  ["نسخه", r.revision],
                  ["شناسه منبع", resource(r)],
                  ["شناسه نشست مدیر", r.sessionId],
                  ["شناسه درخواست", r.requestId],
                  ["شناسه رویداد", r.id],
                  ["دلیل ثبت‌شده", r.reason],
                ].map(
                  ([label, value]) =>
                    value !== null &&
                    value !== "" && (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>
                          <bdi>{value}</bdi>
                        </dd>
                      </div>
                    ),
                )}
              </dl>
              {state(r) === "legacy" && <p>برای این سابقه، نتیجه درخواست و برخی جزئیات ثبت نشده‌اند.</p>}
              <div className="ac-tools">
                {can("users.read") && (
                  <a href={"/users/" + encodeURIComponent(r.actorId) + "?from=roles"}>پرونده مدیر</a>
                )}
                {can("users.read") && r.target && /^(account|host|session)\./.test(r.action) && (
                  <a href={"/users/" + encodeURIComponent(r.target)}>حساب هدف</a>
                )}
                {can("sessions.read") && (
                  <a href={"/admin/security?userId=" + encodeURIComponent(r.actorId)}>نشست‌های مدیر</a>
                )}
              </div>
            </>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!report || busy) return;
                wait(true);
                warn("");
                const ok = await run(
                  "admin/activity/export",
                  { filter: { ...fields, snapshot: report.snapshot }, reason: reason.trim() },
                  "PUT",
                  save,
                  warn,
                );
                wait(false);
                if (ok) {
                  open(undefined);
                  apply(filter);
                  tell("خروجی گزارش برای دانلود آماده شد.");
                }
              }}
            >
              <p>
                همه {fa(report?.total || 0)} رویداد مطابق فیلترهای اعمال‌شده صادر می‌شوند. متن دلیل‌ها و
                شناسه نشست مدیر در فایل نیست. دریافت خروجی در گزارش ثبت می‌شود.
              </p>
              <label>
                دلیل دریافت خروجی
                <textarea
                  required
                  minLength={5}
                  maxLength={500}
                  value={reason}
                  onChange={(e) => why(e.target.value)}
                  placeholder="حداقل ۵ نویسه، بدون اطلاعات محرمانه"
                />
              </label>
              {issue && <p role="alert">{issue}</p>}
              <button className="ac-main" disabled={busy || !report || reason.trim().length < 5}>
                <Download />
                {busy ? "در حال آماده‌سازی…" : "تأیید و دانلود"}
              </button>
            </form>
          )}
        </dialog>
      )}
    </div>
  );
}
