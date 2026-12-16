import { useState, useEffect, useRef } from "react";
import {
  Clock3,
  ShieldCheck,
  PauseCircle,
  Landmark,
  CheckCircle2,
  FileDown,
  RefreshCw,
  Search,
  XCircle,
  ArrowLeft,
} from "lucide-react";
import type { Props } from "../../../../../../Web/ui";
import { bank, payoutStates as states, type Payout } from "../../../../../../Web/payouts";
import { fa } from "../../../../../../Shared/stays";
import { price, date, download } from "../../../finance/FinancePanel";
import "../../../finance/finance.css";
import "./payouts.css";
type Context = Pick<Props, "data" | "read" | "run" | "demo">;
type Row = Payout & { name: string; walletCode: string; verified: boolean; items: number };
type List = {
  total: number;
  size: number;
  page: number;
  items: Row[];
  groups: { state: string; count: number; amountIrr: string }[];
};
type Detail = Omit<Row, "items" | "verified" | "state"> & {
  userId: string;
  walletId: string;
  stage: string;
  status: string;
  revision: number;
  balanceIrr: string;
  reservedIrr: string;
  coverIrr: string;
  fingerprint: string;
  enabled: boolean;
  delayDays: number;
  actions: string[];
  checks: { title: string; passed: boolean }[];
  items: {
    bookingId: string;
    title: string;
    departure: string;
    grossIrr: string;
    feeIrr: string | null;
    amountIrr: string;
    paymentId: string | null;
    matched: boolean;
  }[];
  history: {
    revision: number;
    actorId: string;
    action: string;
    atUtc: string;
    lastFour: string;
    amountIrr: string;
    reason: string | null;
  }[];
};
const root = "/admin/finance/payouts",
  api = "admin/payouts";
const labels: Record<string, string> = {
  review: "تأیید اولیه",
  approve: "تأیید نهایی",
  reject: "رد درخواست",
  resume: "بازگشت به صف بررسی",
  hold: "توقف تسویه",
  export: "خروجی Excel",
};
const tips: Record<string, string> = {
  review: "تأیید نهایی باید توسط مدیر دیگری انجام شود.",
  approve: "این تصمیم مجوز واریز را ثبت می‌کند. مبلغ همچنان در کیف پول رزرو می‌ماند.",
  reject: "مبلغ و ردیف‌های رزرو آزاد می‌شوند. این تصمیم برگشت‌پذیر نیست.",
  resume: "تأییدهای قبلی اعتبار ندارند و بررسی از ابتدا شروع می‌شود.",
  hold: "روند تأیید متوقف می‌شود و مبلغ رزرو می‌ماند.",
  export: "همه نتایج فیلتر فعلی با مبلغ ریالی در فایل ثبت می‌شوند.",
};
const money = (s: string) => price(s) + " تومان";
const summary = [
  ["waiting", Clock3],
  ["reviewed", ShieldCheck],
  ["held", PauseCircle],
  ["approved", Landmark],
  ["paid", CheckCircle2],
] as const;
function Badge({ state }: { state: string }) {
  return (
    <span
      className={
        "fn-badge " +
        (["failed", "cancelled", "held", "rejected"].includes(state)
          ? "failed"
          : state === "waiting"
            ? "pending"
            : state === "reviewed"
              ? "partial"
              : "")
      }
    >
      {states[state]}
    </span>
  );
}
export default function PayoutPanel({ data, read, run, demo, details }: Context & { details: boolean }) {
  const can = (s: string) => data.me.permissions?.includes(s);
  const params = new URLSearchParams(location.search),
    id = details ? params.get("id") : null;
  const fields = Object.fromEntries(
    ["hostId", "q", "status", "from", "to"].filter((k) => params.get(k)).map((k) => [k, params.get(k)!]),
  );
  const page = Number(params.get("page")) || 1;
  const link = (n: number) => root + "?" + new URLSearchParams({ ...fields, page: String(n) });
  const url = id ? api + "/" + encodeURIComponent(id) : api + "?" + link(page).split("?")[1];
  const [tick, refresh] = useState(0),
    [result, set] = useState<List | Detail>(),
    [error, fail] = useState(""),
    [action, ask] = useState(""),
    [notice, tell] = useState("");
  useEffect(() => {
    let active = true;
    set(undefined);
    fail("");
    read<List | Detail>(url)
      .then((r) => {
        if (active) set(r);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [url, tick, data]);
  const list = result && "groups" in result ? result : null,
    d = result && "stage" in result ? result : null;
  return (
    <div className="fn stack po">
      <div className="fn-row">
        <h1>{id ? "بررسی درخواست تسویه" : "تأیید تسویه مالکان"}</h1>
        <div className="fn-tools">
          {id && (
            <a href={link(page)}>
              بازگشت به صف <ArrowLeft />
            </a>
          )}
          <button aria-label="به‌روزرسانی" onClick={() => refresh(tick + 1)}>
            <RefreshCw />
          </button>
          {list && can("payouts.export") && (
            <button
              className="fn-primary"
              disabled={!list.total || list.total > 5000}
              onClick={() => ask("export")}
            >
              <FileDown />
              خروجی Excel
            </button>
          )}
        </div>
      </div>
      <nav className="fn-nav" aria-label="مدیریت مالی">
        {can("payments.read") && <a href="/finance">پرداخت‌ها</a>}
        {can("wallets.read") && <a href="/finance/wallets">کیف پول‌ها</a>}
        {can("commissions.read") && <a href="/finance/commissions">کمیسیون جامان</a>}
        <a href={root} aria-current="page">
          تسویه مالکان
        </a>
        {can("refunds.read") && <a href="/admin/finance/refunds">استرداد وجه</a>}
        {can("reconciliation.read") && <a href="/admin/finance/reconciliation">مغایرت‌گیری بانکی</a>}
        {can("financialreports.read") && <a href="/admin/finance/reports">گزارش مالی</a>}
      </nav>
      <div className="fn-sandbox">
        <ShieldCheck />
        {process.env.NODE_ENV === "development" && demo ? "نسخه آزمایشی · " : ""}تأیید دو مدیر مستقل لازم است. تأیید نهایی باعث انتقال بانکی نمی‌شود.
      </div>
      {notice && <strong role="status">{notice}</strong>}
      {error ? (
        <div role="alert">
          {error}
          <button onClick={() => refresh(tick + 1)}>تلاش دوباره</button>
          <a href={root}>همه درخواست‌ها</a>
        </div>
      ) : !result ? (
        <div className="fn-empty">در حال دریافت اطلاعات…</div>
      ) : null}
      {list && (
        <>
          <div className="fn-summary">
            {summary.map(([key, Icon]) => {
              const g = list.groups.find((g) => g.state === key);
              return (
                <article key={key}>
                  <div>
                    <Icon />
                    {states[key]}
                  </div>
                  <b>{fa(g?.count || 0)}</b>
                  <small>{money(g?.amountIrr || "0")}</small>
                </article>
              );
            })}
          </div>
          <form className="panel fn-filter" action={root} method="get">
            {fields.hostId && <input type="hidden" name="hostId" value={fields.hostId} />}
            <label>
              جست‌وجو
              <input
                name="q"
                maxLength={100}
                defaultValue={fields.q}
                placeholder="مالک، کیف پول یا شناسه درخواست"
              />
            </label>
            <label>
              وضعیت
              <select name="status" defaultValue={fields.status}>
                <option value="">همه وضعیت‌ها</option>
                {Object.entries(states).map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              از تاریخ (میلادی)
              <input type="date" name="from" defaultValue={fields.from} />
            </label>
            <label>
              تا تاریخ (میلادی)
              <input type="date" name="to" defaultValue={fields.to} />
            </label>
            <div className="fn-tools">
              <button className="fn-primary">
                <Search />
                جست‌وجو
              </button>
              <a href={root}>پاک کردن</a>
            </div>
          </form>
          <section className="panel fn-list">
            <div className="fn-row">
              <h2>درخواست‌های تسویه · {fa(list.total)}</h2>
              {fields.hostId && <small>مالک · {fields.hostId}</small>}
              <small>سقف خروجی ۵٬۰۰۰ ردیف</small>
            </div>
            <div className="po-line po-head">
              <span>مالک / کیف پول</span>
              <span>درخواست / تاریخ</span>
              <span>مبلغ خالص (تومان)</span>
              <span>حساب مقصد</span>
              <span>وضعیت</span>
              <span>عملیات</span>
            </div>
            {list.items.map((x) => (
              <article key={x.id} className="po-line">
                <div>
                  <strong>{x.name}</strong>
                  <small>{x.walletCode}</small>
                </div>
                <div>
                  <bdi>{x.id.slice(0, 8)}</bdi>
                  <small>{date(x.createdUtc)}</small>
                </div>
                <div>
                  <strong>{price(x.amountIrr)}</strong>
                  <small>{fa(x.items)} رزرو</small>
                </div>
                <div>
                  <bdi dir="ltr">{bank(x.lastFour)}</bdi>
                  <small className={x.verified ? "" : "po-red"}>
                    {x.verified ? "تأیید شده" : "تأیید نشده"}
                  </small>
                </div>
                <Badge state={x.state} />
                <div className="fn-tools">
                  <a
                    href={
                      root + "/details?" + new URLSearchParams({ ...fields, page: String(page), id: x.id })
                    }
                  >
                    بررسی <ArrowLeft />
                  </a>
                </div>
              </article>
            ))}
            {!list.items.length && <div className="fn-empty">درخواستی با این مشخصات پیدا نشد.</div>}
            <div className="fn-row fn-footer">
              {page > 1 && <a href={link(page - 1)}>صفحه قبل</a>}
              <span>
                صفحه {fa(page)} از {fa(Math.max(1, Math.ceil(list.total / list.size)))}
              </span>
              {page * list.size < list.total && <a href={link(page + 1)}>صفحه بعد</a>}
            </div>
          </section>
        </>
      )}
      {d && (
        <>
          <section className="panel stack">
            <div className="fn-row">
              <div>
                <h2>
                  {d.name} · {money(d.amountIrr)}
                </h2>
                <small>
                  ثبت {date(d.createdUtc)} · <bdi>{d.id}</bdi>
                </small>
              </div>
              <Badge state={d.status === "pending" || d.stage === "rejected" ? d.stage : d.status} />
            </div>
            <div className="po-facts">
              {[
                [
                  "حساب مقصد",
                  <bdi dir="ltr" key="bank">
                    {bank(d.lastFour)}
                  </bdi>,
                ],
                ["مانده کیف پول", money(d.balanceIrr)],
                ["کل مبلغ رزرو شده", money(d.reservedIrr)],
                ["مانده پس از سایر درخواست‌ها", money(d.coverIrr)],
              ].map(([title, value]) => (
                <div key={String(title)}>
                  <small>{title}</small>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            <div className="fn-tools">
              {can("users.read") && <a href={"/users/" + encodeURIComponent(d.userId)}>پرونده مالک</a>}
              {can("wallets.read") && (
                <a href={"/finance/wallets/statement?id=" + d.walletId}>صورتحساب {d.walletCode}</a>
              )}
              {can("commissions.read") && <a href="/finance/commissions/report">گزارش کمیسیون</a>}
              {d.paidUtc && <span>واریز {date(d.paidUtc)}</span>}
            </div>
          </section>
          <div className="po-grid">
            <section className="panel stack">
              <div className="fn-row">
                <h2>کنترل‌های تسویه</h2>
                <small>مهلت پس از خروج · {fa(d.delayDays)} روز</small>
              </div>
              {d.status === "pending" ? (
                [...d.checks]
                  .sort((a, b) => Number(a.passed) - Number(b.passed))
                  .map((x) => (
                    <div key={x.title} className={"po-check " + (!x.passed ? "po-red" : "")}>
                      {x.passed ? <CheckCircle2 aria-label="موفق" /> : <XCircle aria-label="مانع تأیید" />}
                      {x.title}
                    </div>
                  ))
              ) : (
                <p>پرونده بسته شده است.</p>
              )}
            </section>
            <section className="panel stack">
              <h2>تصمیم مدیر</h2>
              {!d.enabled ? (
                <p>تغییر وضعیت در این محیط غیرفعال است.</p>
              ) : d.status !== "pending" ? (
                <p>تصمیم جدید امکان‌پذیر نیست.</p>
              ) : (
                <>
                  {d.checks.some((c) => !c.passed) && (
                    <p className="po-red">
                      تا رفع موارد مشخص‌شده تأیید ممکن نیست. اگر اطلاعات تغییر کرده، پس از توقف درخواست آن
                      را به صف بررسی برگردانید.
                    </p>
                  )}
                  <p>
                    {d.stage === "approved"
                      ? "تأیید نهایی ثبت شده و مبلغ تا واریز بانکی رزرو است."
                      : d.stage === "held"
                        ? "برای بررسی دوباره، درخواست را به صف برگردانید."
                        : d.stage === "reviewed"
                          ? "فقط مدیر دیگری با مجوز تأیید نهایی می‌تواند بررسی دوم را انجام دهد."
                          : "مبلغ خالص رزروها و حساب مقصد را پیش از تأیید بررسی کنید."}
                  </p>
                  <div className="fn-tools">
                    {d.actions.map((a) => (
                      <button
                        key={a}
                        className={a === "reject" ? "po-red" : a === "hold" ? "" : "fn-primary"}
                        onClick={() => ask(a)}
                      >
                        {labels[a]}
                      </button>
                    ))}
                  </div>
                  {!d.actions.length && <small>عملیاتی برای حساب شما در این مرحله وجود ندارد.</small>}
                </>
              )}
              <h3>سابقه تصمیم‌ها</h3>
              {!d.history.length && <small>هنوز تصمیمی ثبت نشده است.</small>}
              {d.history.map((h) => (
                <div className="po-history" key={h.revision}>
                  <strong>
                    {labels[h.action]} · <bdi>{h.actorId}</bdi>
                  </strong>
                  <small>
                    {date(h.atUtc)} · {money(h.amountIrr)} · <bdi dir="ltr">{bank(h.lastFour)}</bdi>
                  </small>
                  {h.reason && <p>{h.reason}</p>}
                </div>
              ))}
            </section>
          </div>
          <section className="panel stack">
            <h2>ریز رزروها · {fa(d.items.length)}</h2>
            {!d.items.length && <p>رزروی به این درخواست متصل نشده است.</p>}
            {d.items.map((x) => (
              <article key={x.bookingId} className="po-history stack">
                <div className="fn-row">
                  <strong>{x.title}</strong>
                  <span className={x.matched ? "" : "po-red"}>
                    {x.matched ? "سند تطبیق دارد" : "نیاز به بررسی سند"}
                  </span>
                </div>
                <div className="po-facts">
                  <div>
                    خروج
                    <small>
                      {new Date(x.departure + "T12:00Z").toLocaleDateString("fa-IR", {
                        timeZone: "Asia/Tehran",
                      })}
                    </small>
                  </div>
                  <div>
                    ناخالص<small>{money(x.grossIrr)}</small>
                  </div>
                  <div>
                    کمیسیون<small>{x.feeIrr ? money(x.feeIrr) : "ثبت نشده"}</small>
                  </div>
                  <div>
                    سهم مالک<small>{money(x.amountIrr)}</small>
                  </div>
                </div>
                <div className="fn-tools">
                  {can("bookings.read") && (
                    <a href={"/reservations/" + x.bookingId}>رزرو {x.bookingId.slice(0, 8)}</a>
                  )}
                  {x.paymentId && can("payments.read") && <a href={"/finance?q=" + x.paymentId}>پرداخت</a>}
                </div>
              </article>
            ))}
          </section>
        </>
      )}
      {action && (
        <Decision
          action={action}
          d={d}
          fields={fields}
          run={run}
          close={() => ask("")}
          success={() => {
            tell(action === "export" ? "خروجی آماده شد." : labels[action] + " ثبت شد.");
            ask("");
            if (action !== "export") refresh(tick + 1);
          }}
        />
      )}
    </div>
  );
}
function Decision({
  action,
  d,
  fields,
  run,
  close,
  success,
}: {
  action: string;
  d: Detail | null;
  fields: Record<string, string>;
  run: Props["run"];
  close: () => void;
  success: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    [key] = useState(() => crypto.randomUUID()),
    [reason, write] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      className="fn-modal"
      ref={ref}
      aria-labelledby="po-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          wait(true);
          fail("");
          try {
            const ok =
              action === "export"
                ? await run(
                    api + "/export",
                    { filter: { ...fields, page: 1 }, reason: reason.trim() },
                    "PUT",
                    download,
                    fail,
                  )
                : d &&
                  (await run(
                    api,
                    {
                      id: key,
                      settlementId: d.id,
                      revision: d.revision,
                      fingerprint: d.fingerprint,
                      action,
                      reason: reason.trim(),
                    },
                    "PUT",
                    undefined,
                    fail,
                  ));
            if (ok) success();
          } catch {
            fail("ارتباط برقرار نشد. وضعیت درخواست را دوباره بررسی کنید.");
          } finally {
            wait(false);
          }
        }}
      >
        <h2 id="po-title">{labels[action]}</h2>
        {d && (
          <strong>
            {d.name} · {money(d.amountIrr)} · <bdi dir="ltr">{bank(d.lastFour)}</bdi>
          </strong>
        )}
        <p>{tips[action]}</p>
        <label>
          دلیل ثبت در گزارش مدیران
          <textarea
            required
            minLength={5}
            maxLength={500}
            value={reason}
            onChange={(e) => write(e.target.value)}
            placeholder="حداقل ۵ نویسه، بدون اطلاعات محرمانه بانکی"
          />
        </label>
        <label className="fn-check">
          <input type="checkbox" required />
          اطلاعات و نتیجه این عملیات را بررسی کرده‌ام.
        </label>
        {error && <div role="alert">{error}</div>}
        <div className="fn-tools">
          <button className="fn-primary" disabled={busy || reason.trim().length < 5}>
            ثبت و ادامه
          </button>
          <button type="button" disabled={busy} onClick={close}>
            انصراف
          </button>
        </div>
      </form>
    </dialog>
  );
}
