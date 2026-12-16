import { useEffect, useRef, useState } from "react";
import {
  Percent,
  Plus,
  Clock3,
  Layers,
  CalendarDays,
  Search,
  Calculator,
  FileDown,
  ShieldCheck,
  X,
  ChevronLeft,
  ChevronRight,
  Check,
  ReceiptText,
  ArrowLeft,
  History,
} from "lucide-react";
import { fa } from "../../../../../Shared/stays";
import type { Props } from "../../../../../Web/ui";
import { date, price, download } from "../FinancePanel";
import "../finance.css";
import "./commission.css";

type Context = Pick<Props, "data" | "read" | "run" | "demo">;
type Target = {
  key: string;
  label: string;
  hostId: string | null;
  stayId: string | null;
  revision: number;
};
type Rule = {
  id: string;
  contract: string;
  scopeKey: string;
  revision: number;
  state: string;
  rateBps: number | null;
  minIrr: string;
  maxIrr: string | null;
  startsOn: string;
  endsOn: string | null;
  requestedBy: string;
  createdUtc: string;
  reason: string | null;
  decidedBy: string | null;
  decidedUtc: string | null;
  decisionReason: string | null;
};
type Share = {
  id: string;
  contract: string | null;
  revision: number | null;
  scopeKey: string | null;
  bookingId: string;
  title: string;
  status: string;
  rateBps: number;
  feeIrr: string;
  grossIrr: string;
  netIrr: string;
  createdUtc: string;
};
type Result = {
  enabled: boolean;
  today: string;
  targets: Target[];
  standard: Pick<Rule, "rateBps" | "revision" | "contract"> | null;
  page: {
    total: number;
    size: number;
    page: number;
    groups: { state: string; count: number; feeIrr?: string; grossIrr?: string }[];
    items: (Rule | Share)[];
  };
};
type Preview = {
  date: string;
  scopeKey: string | null;
  contract: string | null;
  revision: number | null;
  rateBps: number | null;
  feeIrr: string | null;
  grossIrr: string;
  netIrr: string | null;
  enabled: boolean;
};
type Task = { action: string; row?: Rule };
const root = "/finance/commissions",
  path = "admin/commissions";
const labels: Record<string, string> = {
  rules: "قراردادها و نرخ‌ها",
  calculator: "محاسبه سهم",
  report: "گزارش رزروها",
  active: "جاری",
  scheduled: "زمان‌بندی شده",
  pending: "در انتظار تأیید",
  rejected: "رد شده",
  expired: "پایان‌یافته",
  superseded: "جایگزین شده",
  cancelled: "لغو شده",
  confirmed: "تأیید شده",
  requested: "در انتظار مالک",
  propose: "پیشنهاد نرخ جدید",
  approve: "تأیید نرخ",
  reject: "رد پیشنهاد",
  cancel: "لغو پیشنهاد",
  export: "خروجی Excel",
  detail: "جزئیات قرارداد",
};
const digits = (v: string) => v.replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16)).replace("٫", ".");
const rate = (bps: number | null) =>
  bps === null ? "تعیین نشده" : (bps / 100).toLocaleString("fa-IR", { maximumFractionDigits: 2 }) + "٪";
const day = (v: string) => new Date(v + "T12:00Z").toLocaleDateString("fa-IR", { timeZone: "Asia/Tehran" });
const money = (n: string | bigint) => price(n) + " تومان";
const validAmount = (v: string) => /^\d{1,19}$/.test(v) && BigInt(v) <= 9223372036854775807n;
const scopeLabel = (targets: Target[], value: string) =>
  targets.find((t) => t.key === value)?.label || value;
const ruleLabel = (r: Rule) =>
  r.rateBps === null ? (r.scopeKey === "global" ? "توقف نرخ عمومی" : "حذف نرخ اختصاصی") : rate(r.rateBps);
function Scope({
  targets,
  value,
  onChange,
  all = false,
  disabled = false,
}: {
  targets: Target[];
  value: string;
  onChange: (v: string) => void;
  all?: boolean;
  disabled?: boolean;
}) {
  return (
    <label>
      دامنه قرارداد
      <select disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)}>
        {all && <option value="">همه دامنه‌ها</option>}
        <option value="global">نرخ عمومی جامان</option>
        {["host", "stay"].map((k) => (
          <optgroup key={k} label={k === "host" ? "مالک" : "اقامتگاه"}>
            {targets
              .filter((t) => t.key.startsWith(k + ":"))
              .map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
function Split({ gross, fee }: { gross: string; fee: string }) {
  const share = BigInt(fee),
    total = BigInt(gross);
  return (
    <div className="cm-split">
      <div className="fn-row">
        <span>
          سهم جامان <b>{money(share)}</b>
        </span>
        <span>
          سهم مالک <b>{money(total - share)}</b>
        </span>
      </div>
      <div className="cm-track">
        <i style={{ width: Number((share * 10000n) / total) / 100 + "%" }} />
      </div>
      <small>مبلغ پایه {money(gross)}</small>
    </div>
  );
}
function CalculatorBox({ result, read }: { result: Result; read: Context["read"] }) {
  const [scope, pick] = useState("global"),
    [amount, write] = useState(""),
    [dateValue, setDate] = useState(result.today),
    [preview, show] = useState<Preview>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  return (
    <div className="panel cm-calculator">
      <h3>
        <Calculator />
        محاسبه با نرخ‌های تأییدشده
      </h3>
      <p>
        برای بررسی اولویت قراردادها، اقامتگاه را انتخاب کنید. تاریخ مبنا زمان ثبت رزرو به وقت تهران است.
      </p>
      <form
        onChange={() => {
          show(undefined);
          fail("");
        }}
        onSubmit={async (e) => {
          e.preventDefault();
          wait(true);
          fail("");
          show(undefined);
          try {
            show(
              await read<Preview>(
                path + "/preview?" + new URLSearchParams({ scope, amountIrr: amount, day: dateValue }),
              ),
            );
          } catch (err) {
            fail((err as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        <Scope targets={result.targets} value={scope} onChange={pick} disabled={busy} />
        <label>
          مبلغ نهایی رزرو به ریال
          <input
            disabled={busy}
            inputMode="numeric"
            maxLength={19}
            value={amount}
            onChange={(e) => write(digits(e.target.value))}
          />
        </label>
        <label>
          تاریخ ثبت میلادی
          <input
            disabled={busy}
            type="date"
            min={result.today}
            max="9998-12-31"
            required
            value={dateValue}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <button className="fn-primary" disabled={busy || !validAmount(amount) || BigInt(amount) <= 0n}>
          محاسبه سهم
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <section role="status">
          {preview.feeIrr === null ? (
            <p>در این تاریخ نرخ قابل اعمالی پیدا نشد. کمیسیونی برای رزرو محاسبه نمی‌شود.</p>
          ) : (
            <>
              <h3>
                {preview.contract} · نسخه {fa(preview.revision!)} · {rate(preview.rateBps)}
              </h3>
              <p>
                {scopeLabel(result.targets, preview.scopeKey!)} · {day(preview.date)}
              </p>
              <Split gross={preview.grossIrr} fee={preview.feeIrr} />
            </>
          )}
        </section>
      )}
    </div>
  );
}
const blank = { q: "", scope: "", status: "", from: "", to: "" };
export default function CommissionPanel({ view, read, data, run, demo }: Context & { view: string }) {
  const report = view === "report",
    calc = view === "calculator";
  const can = (key: string) => !!data.me.permissions?.includes(key);
  const [filter, set] = useState(blank),
    [draft, edit] = useState(blank),
    [page, go] = useState(1),
    [tick, bump] = useState(0),
    [result, show] = useState<Result>(),
    [error, fail] = useState(""),
    [task, open] = useState<Task>(),
    [msg, tell] = useState("");
  const params = Object.fromEntries(Object.entries(filter).filter(([, v]) => v));
  const url = path + "?" + new URLSearchParams({ ...params, page: String(page), report: String(report) });
  useEffect(() => {
    let live = true;
    fail("");
    show(undefined);
    read<Result>(url)
      .then((r) => {
        if (live) show(r);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [url, tick, data]);
  const dirty = JSON.stringify(filter) !== JSON.stringify(draft);
  const p = result?.page,
    counts = (s: string) => p?.groups.find((g) => g.state === s)?.count || 0;
  const confirmed = p?.groups.find((g) => g.state === "confirmed");
  const cards = report
    ? ([
        ["کل محاسبات", fa(p?.total || 0), Layers],
        ["رزرو تأییدشده", fa(counts("confirmed")), ShieldCheck],
        ["سهم جامان · تومان", price(confirmed?.feeIrr || "0"), Percent],
        [
          "سهم مالک · تومان",
          price(BigInt(confirmed?.grossIrr || "0") - BigInt(confirmed?.feeIrr || "0")),
          ReceiptText,
        ],
        ["لغو شده", fa(counts("cancelled")), History],
      ] as const)
    : ([
        ["نرخ عمومی امروز", rate(result?.standard?.rateBps ?? null), Percent],
        ["نسخه‌های جاری", fa(counts("active")), ShieldCheck],
        ["منتظر تأیید", fa(counts("pending")), Clock3],
        ["زمان‌بندی شده", fa(counts("scheduled")), CalendarDays],
        ["کل نسخه‌ها", fa(p?.groups.reduce((n, g) => n + g.count, 0) || 0), Layers],
      ] as const);
  function apply(v: typeof blank) {
    edit(v);
    set(v);
    go(1);
    bump((n) => n + 1);
    tell("");
  }
  return (
    <div className="fn cm stack">
      <div className="fn-row">
        <h1>تعیین کمیسیون جامان</h1>
        {!report && !calc && can("commissions.manage") && (
          <button className="fn-primary" disabled={!result} onClick={() => open({ action: "propose" })}>
            <Plus />
            پیشنهاد نرخ جدید
          </button>
        )}
        {report && can("commissions.export") && (
          <button
            className="fn-primary"
            disabled={dirty || !p?.total || p.total > 5000}
            onClick={() => open({ action: "export" })}
          >
            <FileDown />
            خروجی Excel
          </button>
        )}
      </div>
      <nav aria-label="مدیریت کمیسیون" className="fn-nav">
        {["rules", "calculator", "report"].map((v) => (
          <a
            key={v}
            href={root + (v === "rules" ? "" : "/" + v)}
            aria-current={v === view ? "page" : undefined}
          >
            {labels[v]}
          </a>
        ))}
        {can("payments.read") && <a href="/finance">پرداخت‌ها</a>}
        {can("wallets.read") && <a href="/finance/wallets">کیف پول‌ها</a>}
        {can("payouts.read") && <a href="/admin/finance/payouts">تسویه مالکان</a>}
        {can("refunds.read") && <a href="/admin/finance/refunds">استرداد وجه</a>}
        {can("reconciliation.read") && <a href="/admin/finance/reconciliation">مغایرت‌گیری بانکی</a>}
        {can("financialreports.read") && <a href="/admin/finance/reports">گزارش مالی</a>}
      </nav>
      {process.env.NODE_ENV === "development" && demo && (
        <div className="fn-sandbox">
          <ShieldCheck />
          نسخه آزمایشی · محاسبه کمیسیون وجهی از کیف پول برداشت نمی‌کند.
        </div>
      )}
      {result && !result.enabled && (
        <p className="fn-issues">فعال‌سازی نرخ و ثبت کمیسیون برای رزرو جدید در این محیط غیرفعال است.</p>
      )}
      {msg && <div role="status">{msg}</div>}
      {error ? (
        <div className="panel fn-empty" role="alert">
          {error}
          <button onClick={() => bump((n) => n + 1)}>تلاش دوباره</button>
        </div>
      ) : !result || !p ? (
        <div className="panel fn-empty" role="status">
          در حال دریافت داده‌ها…
        </div>
      ) : calc ? (
        <CalculatorBox result={result} read={read} />
      ) : (
        <>
          <div className="fn-summary">
            {cards.map(([label, value, Icon]) => (
              <article key={label}>
                <div>
                  <Icon />
                  {label}
                </div>
                <b>{value}</b>
              </article>
            ))}
          </div>
          {report ? (
            <small>
              جمع سهم‌ها فقط برای رزروهای تأییدشده در نتایج است. مبلغ‌ها برآورد زمان رزرو هستند و وصول وجه
              یا تسویه را نشان نمی‌دهند.
            </small>
          ) : (
            <section className="cm-order panel">
              <strong>اولویت انتخاب نرخ</strong>
              <span>اقامتگاه</span>
              <ArrowLeft />
              <span>مالک</span>
              <ArrowLeft />
              <span>نرخ عمومی</span>
              <small>اولین قرارداد معتبر هنگام ثبت رزرو اعمال می‌شود.</small>
            </section>
          )}
          <form
            className="fn-filter cm-filter"
            onSubmit={(e) => {
              e.preventDefault();
              apply({ ...draft, q: draft.q.trim() });
            }}
          >
            <label className="fn-q">
              جست‌وجو
              <input
                type="search"
                maxLength={120}
                value={draft.q}
                onChange={(e) => edit({ ...draft, q: e.target.value })}
                placeholder={report ? "شناسه رزرو، قرارداد یا اقامتگاه" : "قرارداد، شناسه نسخه یا مالک"}
              />
            </label>
            <Scope
              targets={result.targets}
              value={draft.scope}
              onChange={(scope) => edit({ ...draft, scope })}
              all
            />
            <label>
              وضعیت
              <select value={draft.status} onChange={(e) => edit({ ...draft, status: e.target.value })}>
                <option value="">همه وضعیت‌ها</option>
                {(report
                  ? ["requested", "confirmed", "cancelled"]
                  : ["active", "pending", "scheduled", "expired", "superseded", "rejected", "cancelled"]
                ).map((s) => (
                  <option key={s} value={s}>
                    {labels[s]}
                  </option>
                ))}
              </select>
            </label>
            {(["from", "to"] as const).map((k) => (
              <label key={k}>
                {report ? "ثبت" : "شروع"} {k === "from" ? "از" : "تا"} (میلادی)
                <input
                  type="date"
                  min={(k === "to" && draft.from) || "1900-01-01"}
                  max={(k === "from" && draft.to) || "9998-12-31"}
                  value={draft[k]}
                  onChange={(e) => edit({ ...draft, [k]: e.target.value })}
                />
              </label>
            ))}
            <div className="fn-tools">
              <button className="fn-primary">
                <Search />
                اعمال
              </button>
              <button type="button" onClick={() => apply(blank)}>
                پاک کردن
              </button>
            </div>
          </form>
          {dirty && <small>برای دیدن نتایج جدید فیلترها را اعمال کنید.</small>}
          {report && p.total > 5000 && <small>برای خروجی، حداکثر ۵۰۰۰ ردیف انتخاب کنید.</small>}
          <section className="panel fn-list">
            {!p.items.length ? (
              <div className="fn-empty">
                <Percent />
                <strong>
                  {Object.keys(params).length
                    ? "موردی پیدا نشد"
                    : report
                      ? "هنوز کمیسیونی برای رزرو ثبت نشده است"
                      : "هنوز نرخی ثبت نشده است"}
                </strong>
                <small>
                  {Object.keys(params).length
                    ? "فیلترهای انتخابی را بررسی کنید."
                    : report
                      ? "پس از تأیید نرخ، رزروهای جدید مشمول اینجا نمایش داده می‌شوند."
                      : "برای شروع، نرخ قرارداد را پیشنهاد دهید. مدیر دیگری باید آن را تأیید کند."}
                </small>
              </div>
            ) : (
              <>
                <div className={"cm-line cm-head" + (report ? " cm-share" : "")}>
                  {(report
                    ? ["اقامتگاه و رزرو", "قرارداد", "نرخ", "مبلغ پایه", "سهم جامان", "سهم مالک", "وضعیت"]
                    : ["قرارداد", "دامنه", "نرخ", "شروع و پایان", "وضعیت", "عملیات"]
                  ).map((label) => (
                    <strong key={label}>{label}</strong>
                  ))}
                </div>
                {p.items.map((r) =>
                  "state" in r ? (
                    <article className="cm-line" key={r.id}>
                      <div>
                        <strong>{r.contract}</strong>
                        <small>نسخه {fa(r.revision)}</small>
                      </div>
                      <div>{scopeLabel(result.targets, r.scopeKey)}</div>
                      <b>{ruleLabel(r)}</b>
                      <div>
                        {day(r.startsOn)}
                        <small>{r.endsOn ? "تا " + day(r.endsOn) : "بدون پایان"}</small>
                      </div>
                      <div>
                        <span
                          className={
                            "fn-badge " +
                            (["rejected", "cancelled"].includes(r.state)
                              ? "failed"
                              : r.state === "active"
                                ? ""
                                : r.state === "pending"
                                  ? "pending"
                                  : "partial")
                          }
                        >
                          {labels[r.state]}
                        </span>
                      </div>
                      <button onClick={() => open({ row: r, action: "detail" })}>
                        {r.state === "pending" ? "بررسی" : "جزئیات"}
                      </button>
                    </article>
                  ) : (
                    <article key={r.id} className="cm-line cm-share">
                      <div>
                        <strong>{r.title}</strong>
                        <small>{date(r.createdUtc)}</small>
                        {can("bookings.read") ? (
                          <a href={"/reservations/" + r.bookingId}>
                            <bdi>{r.bookingId}</bdi>
                          </a>
                        ) : (
                          <small>
                            <bdi>{r.bookingId}</bdi>
                          </small>
                        )}
                      </div>
                      <div>
                        {r.contract || "سابقه قدیمی"}
                        {r.revision && <small>نسخه {fa(r.revision)}</small>}
                      </div>
                      <b>{rate(r.rateBps)}</b>
                      {[r.grossIrr, r.feeIrr, r.netIrr].map((v, i) => (
                        <div key={i}>
                          <small className="cm-mobile">{["مبلغ پایه", "سهم جامان", "سهم مالک"][i]}</small>
                          {money(v)}
                        </div>
                      ))}
                      <div>{labels[r.status]}</div>
                    </article>
                  ),
                )}
                <div className="fn-row fn-footer">
                  <small>
                    {fa(p.total)} مورد · صفحه {fa(page)} از {fa(Math.ceil(p.total / p.size))}
                  </small>
                  <div className="fn-tools">
                    <button disabled={page <= 1} onClick={() => go(page - 1)}>
                      <ChevronRight />
                      قبلی
                    </button>
                    <button disabled={page * p.size >= p.total} onClick={() => go(page + 1)}>
                      بعدی
                      <ChevronLeft />
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </>
      )}
      {task && result && (
        <RuleDialog
          {...{ task, result, run, params, can }}
          me={data.me.id}
          close={(message) => {
            open(undefined);
            if (message) {
              tell(message);
              bump((n) => n + 1);
              go(1);
            }
          }}
        />
      )}
    </div>
  );
}

function RuleDialog({
  task,
  result,
  run,
  params,
  can,
  me,
  close,
}: {
  task: Task;
  result: Result;
  run: Context["run"];
  params: Record<string, string>;
  can: (key: string) => boolean;
  me: string;
  close: (msg?: string) => void;
}) {
  const r = task.row,
    ref = useRef<HTMLDialogElement>(null);
  const [key] = useState(() => crypto.randomUUID());
  const [action, act] = useState(task.action),
    [scope, pick] = useState(r?.scopeKey || params.scope || "global"),
    [contract, name] = useState(r?.contract || "");
  const [start, begin] = useState(result.today),
    [end, finish] = useState(""),
    [inherit, stop] = useState(false),
    [raw, rateInput] = useState(r?.rateBps == null ? "" : String(r.rateBps / 100));
  const [min, floor] = useState(r?.minIrr || ""),
    [max, cap] = useState(r?.maxIrr || ""),
    [sample, example] = useState("10000000"),
    [reason, why] = useState(""),
    [checked, confirm] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  const create = action === "propose",
    exporting = action === "export";
  const target = result.targets.find((t) => t.key === scope);
  const bps = /^\d{1,3}(\.\d{1,2})?$/.test(raw) ? Math.round(Number(raw) * 100) : -1;
  const bounds =
    validAmount(min || "0") && (!max || (validAmount(max) && BigInt(max) >= BigInt(min || "0")));
  const valid = bps >= 0 && bps <= 10000 && bounds && (bps !== 0 || BigInt(min || "0") === 0n);
  function projected() {
    const gross = BigInt(sample);
    let fee = (gross * BigInt(bps) + 5000n) / 10000n;
    if (fee < BigInt(min || "0")) fee = BigInt(min);
    if (max && fee > BigInt(max)) fee = BigInt(max);
    return fee > gross ? gross : fee;
  }
  const allowed =
    checked &&
    reason.trim().length >= 5 &&
    (!create ||
      (target &&
        contract.trim().length >= 2 &&
        start >= result.today &&
        (inherit || (valid && (!end || end >= start)))));
  return (
    <dialog
      className="fn-modal cm-modal"
      ref={ref}
      aria-labelledby="cm-heading"
      onCancel={(e) => {
        if (busy) e.preventDefault();
        else close();
      }}
    >
      <div className="fn-row">
        <h2 id="cm-heading">{labels[action]}</h2>
        <button disabled={busy} aria-label="بستن" onClick={() => close()}>
          <X />
        </button>
      </div>
      {exporting && (
        <p>
          تمام {fa(result.page.total)} ردیف مطابق فیلترهای اعمال‌شده صادر می‌شوند. مبلغ‌ها به ریال و زمان‌ها
          به وقت تهران هستند.
        </p>
      )}
      {r && !create && (
        <>
          <dl>
            {[
              ["قرارداد", r.contract],
              ["نسخه", fa(r.revision)],
              ["دامنه", scopeLabel(result.targets, r.scopeKey)],
              ["نرخ", ruleLabel(r)],
              ["کف مبلغ", money(r.minIrr)],
              ["سقف مبلغ", r.maxIrr ? money(r.maxIrr) : "بدون سقف"],
              ["شروع", day(r.startsOn)],
              ["پایان", r.endsOn ? day(r.endsOn) : "بدون پایان"],
              ["وضعیت", labels[r.state]],
              ["پیشنهاددهنده", r.requestedBy + " · " + date(r.createdUtc)],
              ["دلیل پیشنهاد", r.reason],
              ["تصمیم‌گیرنده", r.decidedBy && r.decidedBy + " · " + date(r.decidedUtc!)],
              ["دلیل تصمیم", r.decisionReason],
              ["شناسه نسخه", r.id],
            ].map(
              ([k, v]) =>
                v && (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>
                      <bdi>{v}</bdi>
                    </dd>
                  </div>
                ),
            )}
          </dl>
          {action === "detail" && (
            <div className="fn-tools">
              {r.state === "pending" && r.requestedBy === me && can("commissions.manage") && (
                <button onClick={() => act("cancel")}>لغو پیشنهاد</button>
              )}
              {r.state === "pending" && r.requestedBy !== me && can("commissions.approve") && (
                <>
                  <button
                    className="fn-primary"
                    disabled={!result.enabled || (!!r.endsOn && r.endsOn < result.today)}
                    onClick={() => act("approve")}
                  >
                    تأیید نرخ
                  </button>
                  <button onClick={() => act("reject")}>رد پیشنهاد</button>
                </>
              )}
              {r.state !== "pending" && target && can("commissions.manage") && (
                <button className="fn-primary" onClick={() => act("propose")}>
                  ثبت نسخه جدید
                </button>
              )}
            </div>
          )}
          {r.state === "pending" && r.requestedBy === me && (
            <small>مدیر دیگری باید این پیشنهاد را بررسی کند.</small>
          )}
        </>
      )}
      {action !== "detail" && (
        <form
          onChange={() => confirm(false)}
          onSubmit={async (e) => {
            e.preventDefault();
            if (!allowed || busy) return;
            wait(true);
            fail("");
            const proposal = {
              scope,
              contract: contract.trim(),
              revision: target?.revision,
              startsOn: start,
              inherit,
              ...(!inherit
                ? { rateBps: bps, minIrr: min || "0", maxIrr: max || null, endsOn: end || null }
                : {}),
            };
            const ok = exporting
              ? await run(
                  path + "/export",
                  { filter: { ...params, page: 1 }, reason: reason.trim() },
                  "PUT",
                  download,
                  fail,
                )
              : await run(
                  path,
                  { id: create ? key : r!.id, action, reason: reason.trim(), ...(create ? proposal : {}) },
                  "PUT",
                  undefined,
                  fail,
                );
            wait(false);
            if (ok)
              close(
                exporting
                  ? "فایل Excel آماده شد."
                  : create
                    ? "پیشنهاد برای بررسی مدیر دوم ثبت شد."
                    : "تصمیم ثبت شد.",
              );
          }}
        >
          {create && (
            <>
              <Scope targets={result.targets} value={scope} onChange={pick} />
              <label>
                عنوان یا شماره قرارداد
                <input
                  value={contract}
                  maxLength={120}
                  required
                  onChange={(e) => name(e.target.value)}
                  placeholder="شناسه قرارداد یا عنوان مصوبه"
                />
              </label>
              <label>
                عملیات
                <select value={inherit ? "stop" : "set"} onChange={(e) => stop(e.target.value === "stop")}>
                  <option value="set">تعیین درصد کمیسیون</option>
                  <option value="stop">
                    {scope === "global" ? "توقف نرخ عمومی" : "حذف نرخ اختصاصی و بازگشت به سطح بعد"}
                  </option>
                </select>
              </label>
              <div className="cm-grid">
                <label>
                  تاریخ شروع میلادی
                  <input
                    required
                    type="date"
                    min={result.today}
                    max="9998-12-31"
                    value={start}
                    onChange={(e) => begin(e.target.value)}
                  />
                </label>
                {!inherit && (
                  <label>
                    پایان میلادی (اختیاری)
                    <input
                      type="date"
                      min={start}
                      max="9998-12-31"
                      value={end}
                      onChange={(e) => finish(e.target.value)}
                    />
                  </label>
                )}
              </div>
              {!inherit && (
                <>
                  <div className="cm-grid">
                    <label>
                      درصد جامان
                      <input
                        inputMode="decimal"
                        dir="ltr"
                        maxLength={6}
                        value={raw}
                        onChange={(e) => rateInput(digits(e.target.value))}
                        placeholder="۰ تا ۱۰۰"
                      />
                    </label>
                    <label>
                      مبلغ نمونه به ریال
                      <input
                        dir="ltr"
                        inputMode="numeric"
                        value={sample}
                        maxLength={19}
                        onChange={(e) => example(digits(e.target.value))}
                      />
                    </label>
                    <label>
                      کف به ریال (اختیاری)
                      <input
                        inputMode="numeric"
                        dir="ltr"
                        maxLength={19}
                        placeholder="۰"
                        value={min}
                        onChange={(e) => floor(digits(e.target.value))}
                      />
                    </label>
                    <label>
                      سقف به ریال (اختیاری)
                      <input
                        inputMode="numeric"
                        dir="ltr"
                        maxLength={19}
                        placeholder="بدون سقف"
                        value={max}
                        onChange={(e) => cap(digits(e.target.value))}
                      />
                    </label>
                  </div>
                  {raw && !valid && (
                    <small role="alert">
                      درصد بین صفر و صد با حداکثر دو رقم اعشار باشد. سقف نباید کمتر از کف باشد و نرخ صفر کف
                      مثبت ندارد.
                    </small>
                  )}
                  {valid && validAmount(sample) && BigInt(sample) > 0n && (
                    <Split gross={sample} fee={projected().toString()} />
                  )}
                  <small>
                    درصد صفر یعنی معافیت. ابتدا درصد به نزدیک‌ترین ریال گرد می‌شود، سپس کف و سقف اعمال
                    می‌شوند. کمیسیون از مبلغ رزرو بیشتر نمی‌شود.
                  </small>
                </>
              )}
            </>
          )}
          {(create || action === "approve") && (
            <div className="fn-issues">
              نسخه جدید پس از تأیید مدیر دوم و رسیدن تاریخ شروع، جایگزین نسخه‌های قبلی همین دامنه، از جمله
              زمان‌بندی‌های قبلی می‌شود. سوابق رزرو تغییر نمی‌کنند. پس از پایان اعتبار، نرخ دامنه بعدی بررسی
              می‌شود.
            </div>
          )}
          <label>
            دلیل ثبت
            <textarea
              value={reason}
              onChange={(e) => why(e.target.value)}
              maxLength={500}
              required
              placeholder="حداقل ۵ نویسه، بدون اطلاعات محرمانه"
            />
          </label>
          <label className="fn-check" onChange={(e) => e.stopPropagation()}>
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => {
                e.stopPropagation();
                confirm(e.target.checked);
              }}
            />
            جزئیات و ثبت عملیات در گزارش مدیران را تأیید می‌کنم.
          </label>
          <button className="fn-primary" disabled={!allowed || busy}>
            <Check />
            {busy
              ? "در حال ثبت…"
              : create
                ? "ارسال برای تأیید"
                : exporting
                  ? "تأیید و دانلود"
                  : labels[action]}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
