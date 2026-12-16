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
import { fa } from "../../../../../../Shared/stays";
import { price, date, download } from "../../../finance/FinancePanel";
import "../../../finance/finance.css";
import "../payouts/payouts.css";
type Context = Pick<Props, "data" | "read" | "run" | "demo">;
type Row = {
  id: string;
  paymentId: string;
  bookingId: string;
  title: string;
  payer: string;
  provider: string;
  state: string;
  createdUtc: string;
  amountIrr: string;
  reference: string | null;
  gateway: string | null;
};
type List = {
  total: number;
  size: number;
  page: number;
  items: Row[];
  groups: { state: string; count: number; amountIrr: string }[];
};
type Detail = Omit<Row, "id"> & {
  refundId: string | null;
  revision: number;
  host: string;
  paymentStatus: string;
  paymentIrr: string;
  capturedIrr: string;
  returnedIrr: string;
  limitIrr: string;
  availableIrr: string;
  pendingIrr: string;
  fingerprint: string;
  enabled: boolean;
  blocks: string[];
  actions: string[];
  processedUtc: string | null;
  cancellationReason: string | null;
  history: { revision: number; actorId: string; action: string; atUtc: string; reason: string | null }[];
};
const root = "/admin/finance/refunds",
  api = "admin/refunds";
const states: Record<string, string> = {
  waiting: "در انتظار بررسی",
  reviewed: "در انتظار تأیید دوم",
  held: "متوقف",
  approved: "در انتظار درگاه",
  paid: "مسترد شده",
  rejected: "رد شده",
  failed: "ناموفق",
  candidate: "پرداخت رزرو لغوشده",
};
const labels: Record<string, string> = {
  request: "ثبت درخواست",
  review: "تأیید اولیه",
  approve: "تأیید نهایی",
  reject: "رد درخواست",
  resume: "بازگشت به صف بررسی",
  hold: "توقف استرداد",
  export: "خروجی Excel",
  simulate: "شبیه‌سازی بازگشت وجه",
};
const tips: Record<string, string> = {
  request: "این ثبت به منزله تأیید اولیه است. مدیر دیگری باید درخواست را تأیید کند.",
  review: "تأیید نهایی باید توسط مدیر دیگری انجام شود.",
  approve:
    "پس از تأیید، درخواست در انتظار درگاه قرار می‌گیرد. تا دریافت نتیجه قطعی، وضعیت پرداخت تغییری نمی‌کند.",
  reject: "مبلغ این درخواست آزاد می‌شود. این تصمیم برگشت‌پذیر نیست.",
  resume: "تأیید قبلی اعتبار ندارد و بررسی از ابتدا شروع می‌شود.",
  hold: "روند تأیید متوقف می‌شود و مبلغ در انتظار می‌ماند.",
  export: "همه نتایج فیلتر فعلی با مبلغ ریالی در فایل ثبت می‌شوند.",
  simulate: process.env.NODE_ENV === "development" ? "فقط برای پرداخت نمونه، یک تراکنش و یک سند آزمایشی ثبت می‌شود. مبلغی به بانک ارسال نمی‌شود." : "این عملیات در دسترس نیست.",
};
const gateway = (v: string | null) =>
  v
    ? ({ success: "موفق", failed: "ناموفق", pending: "در حال پردازش" } as Record<string, string>)[v]
    : "بدون تراکنش";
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
export default function RefundPanel({ data, read, run, demo, details }: Context & { details: boolean }) {
  const can = (s: string) => data.me.permissions?.includes(s);
  const params = new URLSearchParams(location.search),
    id = details ? params.get("id") : null;
  const fields = Object.fromEntries(
    ["q", "status", "from", "to"].filter((k) => params.get(k)).map((k) => [k, params.get(k)!]),
  );
  const page = Number(params.get("page")) || 1;
  const link = (n: number) => root + "?" + new URLSearchParams({ ...fields, page: String(n) });
  const url = id
    ? api + "/" + encodeURIComponent(id) + (params.get("payment") === "true" ? "?payment=true" : "")
    : api + "?" + link(page).split("?")[1];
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
    d = result && "refundId" in result ? result : null;
  return (
    <div className="fn stack po">
      <div className="fn-row">
        <h1>{id ? "پرونده استرداد وجه" : "مدیریت استرداد وجه"}</h1>
        <div className="fn-tools">
          {id && (
            <a href={link(page)}>
              بازگشت به صف <ArrowLeft />
            </a>
          )}
          <button aria-label="به‌روزرسانی" onClick={() => refresh(tick + 1)}>
            <RefreshCw />
          </button>
          {list && fields.status !== "candidate" && can("refunds.export") && (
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
        {can("payouts.read") && <a href="/admin/finance/payouts">تسویه مالکان</a>}
        <a href={root} aria-current="page">
          استرداد وجه
        </a>
        {can("reconciliation.read") && <a href="/admin/finance/reconciliation">مغایرت‌گیری بانکی</a>}
        {can("financialreports.read") && <a href="/admin/finance/reports">گزارش مالی</a>}
      </nav>
      <div className="fn-sandbox">
        <ShieldCheck />
        {process.env.NODE_ENV === "development" && demo ? "نسخه آزمایشی · " : ""}تأیید دو مدیر مستقل لازم است. اتصال به درگاه واقعی فعال نیست.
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
          <div className="fn-tools">
            <a href={root}>همه درخواست‌ها</a>
            <a href={root + "?status=candidate"}>پرداخت‌های رزروهای لغوشده</a>
          </div>
          {fields.status !== "candidate" && (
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
          )}
          <form className="panel fn-filter" action={root} method="get">
            <label>
              جست‌وجو
              <input
                name="q"
                maxLength={100}
                defaultValue={fields.q}
                placeholder="مسافر، اقامتگاه، شناسه یا مرجع"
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
              <h2>
                {fields.status === "candidate" ? "پرداخت رزروهای لغوشده" : "درخواست‌های استرداد"} ·{" "}
                {fa(list.total)}
              </h2>
              <small>
                {fields.status === "candidate"
                  ? "مبلغ پرداخت اولیه نمایش داده می‌شود. سقف مجاز را در پرونده بررسی کنید."
                  : "سقف خروجی ۵٬۰۰۰ ردیف"}
              </small>
            </div>
            <div className="po-line po-head">
              <span>مسافر / اقامتگاه</span>
              <span>شناسه / تاریخ</span>
              <span>مبلغ (تومان)</span>
              <span>درگاه</span>
              <span>وضعیت</span>
              <span>عملیات</span>
            </div>
            {list.items.map((x) => (
              <article key={x.id} className="po-line">
                <div>
                  <strong>{x.payer}</strong>
                  <small>{x.title}</small>
                </div>
                <div>
                  <bdi>{x.id.slice(0, 8)}</bdi>
                  <small>{date(x.createdUtc)}</small>
                </div>
                <div>
                  <strong>{price(x.amountIrr)}</strong>
                  <small>{x.state === "candidate" ? "مبلغ پرداخت" : "مبلغ استرداد"}</small>
                </div>
                <div>
                  <bdi>{x.provider}</bdi>
                  <small>{x.state === "candidate" ? "پرداخت اولیه" : gateway(x.gateway)}</small>
                </div>
                <Badge state={x.state} />
                <div className="fn-tools">
                  <a
                    href={
                      root +
                      "/details?" +
                      new URLSearchParams({
                        ...fields,
                        page: String(page),
                        id: x.id,
                        ...(x.state === "candidate" ? { payment: "true" } : {}),
                      })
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
                  {d.payer} · {d.refundId ? "مبلغ درخواست" : "مانده مجاز"}{" "}
                  <span style={{ whiteSpace: "nowrap" }}>{money(d.amountIrr)}</span>
                </h2>
                <small>
                  {d.title} · مالک {d.host} · {date(d.createdUtc)}
                </small>
              </div>
              <Badge state={d.state} />
            </div>
            <div className="po-facts">
              {[
                ["دریافت موفق", d.capturedIrr],
                ["سقف طبق لغو", d.limitIrr],
                ["مسترد شده", d.returnedIrr],
                ["سایر درخواست‌های باز", d.pendingIrr],
              ].map(([k, v]) => (
                <div key={k}>
                  <small>{k}</small>
                  <strong>{money(v)}</strong>
                </div>
              ))}
            </div>
            {d.cancellationReason && <p>دلیل لغو · {d.cancellationReason}</p>}
            <div className="fn-tools">
              {can("bookings.read") && (
                <a href={"/reservations/" + d.bookingId}>رزرو {d.bookingId.slice(0, 8)}</a>
              )}
              {can("payments.read") && (
                <a href={"/finance?q=" + d.paymentId}>پرداخت {d.paymentId.slice(0, 8)}</a>
              )}
              <a href={root + "?q=" + d.paymentId}>سوابق این پرداخت</a>
              {d.refundId && (
                <a href={root + "/details?payment=true&id=" + d.paymentId}>بررسی درخواست جدید</a>
              )}
            </div>
          </section>
          <div className="po-grid">
            <section className="panel stack">
              <h2>وضعیت درگاه و تطبیق مبلغ</h2>
              {[
                ["شناسه درخواست", d.refundId || "ثبت نشده"],
                ["شناسه پرداخت", d.paymentId],
                ["درگاه اصلی", d.provider],
                ["نتیجه استرداد", gateway(d.gateway)],
                ["مرجع درگاه", d.reference || "—"],
                ["زمان تراکنش", d.processedUtc ? date(d.processedUtc) : "—"],
                ["مانده مجاز برای این درخواست", money(d.availableIrr)],
              ].map(([title, value]) => (
                <div key={title} className="fn-row">
                  <span>{title}</span>
                  <bdi>{value}</bdi>
                </div>
              ))}
              <small>
                از مبلغ دریافت‌شده و سقف لغو، مقدار کمتر مبناست. استردادهای موفق و سایر درخواست‌های باز از
                آن کم می‌شوند.
              </small>
            </section>
            <section className="panel stack">
              <h2>تصمیم مدیر</h2>
              {["paid", "failed", "rejected"].includes(d.state) ? (
                <p>پرونده بسته شده است.</p>
              ) : (
                <>
                  {!d.enabled && <p>عملیات استرداد در این محیط غیرفعال است.</p>}
                  {d.blocks.map((v) => (
                    <div key={v} className="po-check po-red">
                      <XCircle />
                      {v}
                    </div>
                  ))}
                  {!d.blocks.length && (
                    <div className="po-check">
                      <CheckCircle2 />
                      مبلغ و اسناد پرداخت با لغو رزرو تطبیق دارند.
                    </div>
                  )}
                  {d.state === "reviewed" && <p>تأیید نهایی به مدیر دیگری با مجوز مستقل نیاز دارد.</p>}
                  {d.state === "approved" && (
                    <p>مجوز استرداد ثبت شده است و هنوز نتیجه قطعی درگاه نداریم.</p>
                  )}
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
                  {!d.actions.length && <small>عملیاتی در این مرحله برای حساب شما وجود ندارد.</small>}
                </>
              )}
              <h3>سابقه تصمیم‌ها</h3>
              {!d.history.length && <small>تصمیمی ثبت نشده است.</small>}
              {d.history.map((h) => (
                <div key={h.revision} className="po-history">
                  <strong>
                    {labels[h.action]} · <bdi>{h.actorId}</bdi>
                  </strong>
                  <small>{date(h.atUtc)}</small>
                  {h.reason && <p>{h.reason}</p>}
                </div>
              ))}
            </section>
          </div>
        </>
      )}{" "}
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
    [amount, change] = useState(d?.amountIrr || "0"),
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
                      paymentId: d.paymentId,
                      refundId: d.refundId,
                      amountIrr: amount,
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
            {d.payer} · {money(amount || "0")}
          </strong>
        )}
        <p>{tips[action]}</p>
        {action === "request" && d && (
          <label>
            مبلغ استرداد به ریال
            <input
              dir="ltr"
              inputMode="numeric"
              required
              maxLength={19}
              value={amount}
              onChange={(e) => {
                const value = e.target.value
                  .replace(/[۰-۹]/g, (x) => String(x.charCodeAt(0) - 1776))
                  .replace(/[٠-٩]/g, (x) => String(x.charCodeAt(0) - 1632));
                if (/^\d*$/.test(value)) change(value);
              }}
            />
            <small>حداکثر {money(d.availableIrr)}</small>
            {amount && (BigInt(amount) <= 0n || BigInt(amount) > BigInt(d.availableIrr)) && (
              <span role="alert">مبلغ باید مثبت و در محدوده مجاز باشد.</span>
            )}
          </label>
        )}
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
          <button
            className="fn-primary"
            disabled={
              busy ||
              reason.trim().length < 5 ||
              (action === "request" &&
                (!amount || BigInt(amount) <= 0n || BigInt(amount) > BigInt(d!.availableIrr)))
            }
          >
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
