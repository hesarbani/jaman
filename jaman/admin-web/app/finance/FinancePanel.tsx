import { useEffect, useRef, useState } from "react";
import {
  Layers,
  CreditCard,
  Clock3,
  ShieldAlert,
  RotateCcw,
  FileDown,
  Eye,
  X,
  Search,
  ChevronLeft,
  ChevronRight,
  ArrowUpLeft,
  CheckCircle2,
  AlertTriangle,
  ReceiptText,
  ArrowRightLeft,
} from "lucide-react";
import { fa } from "../../../../Shared/stays";
import type { Props } from "../../../../Web/ui";
import "./finance.css";

type Context = Pick<Props, "data" | "read" | "run" | "demo">;
type Row = {
  id: string;
  paymentId: string;
  bookingId: string;
  title: string;
  guest: string;
  payer: string;
  owner: string;
  host: string;
  provider: string;
  reference: string | null;
  kind: string;
  status: string;
  amountIrr: string;
  atUtc: string;
  review: string | null;
  mismatch: boolean;
};
type Group = { status: string; kind: string; count: number; amountIrr: string };
type Report = { total: number; page: number; size: number; items: Row[]; groups: Group[] };
type Movement = {
  id: string;
  externalId?: string;
  provider?: string;
  kind?: string;
  createdUtc: string;
  amountIrr: string;
  status: string;
  transactionId?: string;
};
type Detail = {
  item: Row;
  status: string;
  issues: string[];
  arrival: string;
  departure: string;
  totalIrr: string;
  received: string;
  returned: string;
  net: string;
  transactions: Movement[];
  refunds: Movement[];
  reviews: {
    id: string;
    revision: number;
    state: string;
    reason: string;
    actorId: string;
    createdUtc: string;
  }[];
};
const titles: Record<string, string> = {
  payments: "پرداخت‌ها",
  transactions: "تراکنش‌ها",
  reviews: "پیگیری و مغایرت‌ها",
};
const states: Record<string, string> = {
  success: "موفق",
  paid: "پرداخت شده",
  failed: "ناموفق",
  pending: "در انتظار",
  expired: "منقضی",
  partial: "استرداد جزئی",
  refunded: "برگشت وجه",
  open: "در بررسی",
  escalated: "ارجاع شده",
  closed: "بررسی بسته",
  mismatch: "دارای مغایرت",
  unreviewed: "بدون پیگیری",
  confirmed: "تأیید شده",
  cancelled: "لغو شده",
  requested: "درخواست شده",
};
const types: Record<string, string> = {
  payment: "پرداخت رزرو",
  authorize: "مجوز برداشت",
  capture: "دریافت وجه",
  refund: "بازگشت وجه",
  void: "ابطال مجوز",
};
export const date = (v: string) =>
  new Date(v.endsWith("Z") ? v : v + "Z").toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "short",
    timeStyle: "short",
  });
const day = (v: string) =>
  new Date(v + "T12:00:00Z").toLocaleDateString("fa-IR", { timeZone: "Asia/Tehran" });
export const price = (v: string | bigint) => {
  const amount = BigInt(v),
    n = amount < 0n ? -amount : amount;
  return (
    (amount < 0n ? "−" : "") +
    (n / 10n).toLocaleString("fa-IR") +
    (n % 10n ? "٫" + fa(Number(n % 10n)) : "")
  );
};
function Badge({ code }: { code: string }) {
  return <span className={"fn-badge " + code}>{states[code] || code}</span>;
}
function Summary({ groups, tx }: { groups: Group[]; tx: boolean }) {
  const sum = (list: Group[]) => list.reduce((n, x) => n + BigInt(x.amountIrr), 0n);
  const count = (list: Group[]) => list.reduce((n, x) => n + x.count, 0);
  const successful = groups.filter((x) =>
    tx
      ? x.status === "success" && x.kind === "capture"
      : ["paid", "partial", "refunded"].includes(x.status),
  );
  const returned = groups.filter((x) =>
    tx ? x.status === "success" && x.kind === "refund" : x.status === "refunded",
  );
  const pending = groups.filter((x) => x.status === "pending"),
    failed = groups.filter((x) => x.status === "failed" || x.status === "expired");
  const cards = [
    [
      tx ? "خالص دریافت" : "کل تلاش‌های پرداخت",
      Layers,
      tx ? price(sum(successful) - sum(returned)) : fa(count(groups)),
      tx ? "تومان · دریافت منهای استرداد" : "مورد در بازه انتخابی",
    ],
    [
      tx ? "دریافت موفق" : "پرداخت موفق اولیه",
      CreditCard,
      fa(count(successful)),
      price(sum(successful)) + " تومان",
    ],
    ["در انتظار", Clock3, fa(count(pending)), price(sum(pending)) + " تومان"],
    [tx ? "ناموفق" : "ناموفق یا منقضی", ShieldAlert, fa(count(failed)), price(sum(failed)) + " تومان"],
    [tx ? "بازگشت وجه" : "استرداد کامل", RotateCcw, fa(count(returned)), price(sum(returned)) + " تومان"],
  ] as const;
  return (
    <div className="fn-summary">
      {cards.map(([label, Icon, n, meta]) => (
        <article key={label}>
          <div>
            <Icon />
            {label}
          </div>
          <b>{n}</b>
          <small>{meta}</small>
        </article>
      ))}
    </div>
  );
}
export function download(file: string, filename?: string) {
  const bytes = Uint8Array.from(atob(file), (c) => c.charCodeAt(0));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
  );
  a.download = filename ?? "jaman-finance-" + new Date().toISOString().slice(0, 10) + ".xlsx";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
const empty = { q: "", from: "", to: "", kind: "", status: "", review: "", provider: "", guest: "" };
export default function FinancePanel({ data, read, run, demo, view }: Context & { view: string }) {
  const query = new URLSearchParams(location.search);
  const start = { ...empty, guest: query.get("guest") || "", q: query.get("q") || "" };
  const [filter, set] = useState(start),
    [draft, edit] = useState(start),
    [page, go] = useState(1),
    [size, limit] = useState(10);
  const [report, show] = useState<Report>(),
    [error, fail] = useState(""),
    [tick, bump] = useState(0),
    [notice, tell] = useState(""),
    [modal, open] = useState<Row | "export">();
  const tx = view === "transactions";
  const can = (key: string) => data.me.permissions?.includes(key);
  const fields = Object.fromEntries(Object.entries(filter).filter(([, v]) => v));
  const path =
    "admin/payments?" + new URLSearchParams({ view, ...fields, page: String(page), size: String(size) });
  useEffect(() => {
    let live = true;
    show(undefined);
    fail("");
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
  }, [path, tick, data]);
  const dirty = JSON.stringify(filter) !== JSON.stringify(draft);
  function apply(next: typeof empty) {
    set(next);
    edit(next);
    go(1);
    tell("");
    bump((n) => n + 1);
  }
  const pages = report ? Math.ceil(report.total / size) : 0;
  function select(key: "kind" | "status" | "review", title: string, choices: string[], labels = states) {
    return (
      <label>
        {title}
        <select value={draft[key]} onChange={(e) => edit({ ...draft, [key]: e.target.value })}>
          <option value="">همه</option>
          {choices.map((k) => (
            <option key={k} value={k}>
              {labels[k]}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <div className="fn stack">
      <div className="fn-row">
        <h1>مدیریت پرداخت‌ها و تراکنش‌ها</h1>
        {can("payments.export") && (
          <button
            className="fn-primary"
            disabled={dirty || !report?.total || report.total > 5000}
            onClick={() => open("export")}
          >
            <FileDown />
            خروجی Excel
          </button>
        )}
      </div>
      <nav aria-label="مدیریت مالی" className="fn-nav">
        {Object.entries(titles).map(([v, label]) => (
          <a
            key={v}
            href={
              (v === "payments" ? "/finance" : "/finance/" + v) +
              (filter.guest ? "?guest=" + encodeURIComponent(filter.guest) : "")
            }
            aria-current={view === v ? "page" : undefined}
          >
            {label}
          </a>
        ))}
        {can("wallets.read") && <a href="/finance/wallets">کیف پول‌ها</a>}
        {can("commissions.read") && <a href="/finance/commissions">کمیسیون جامان</a>}
        {can("payouts.read") && <a href="/admin/finance/payouts">تسویه مالکان</a>}
        {can("refunds.read") && <a href="/admin/finance/refunds">استرداد وجه</a>}
        {can("reconciliation.read") && <a href="/admin/finance/reconciliation">مغایرت‌گیری بانکی</a>}
        {can("financialreports.read") && <a href="/admin/finance/reports">گزارش مالی</a>}
      </nav>
      {process.env.NODE_ENV === "development" && demo && (
        <div className="fn-sandbox">
          <ShieldAlert />
          داده‌های مالی آزمایشی هستند. انتقال وجه و ارتباط بانکی فعال نیست.
        </div>
      )}
      {report && <Summary tx={tx} groups={report.groups} />}
      <form
        className="fn-filter"
        onSubmit={(e) => {
          e.preventDefault();
          apply({ ...draft, q: draft.q.trim(), provider: draft.provider.trim() });
        }}
      >
        <label className="fn-q">
          جست‌وجو
          <input
            type="search"
            maxLength={160}
            placeholder="کد، مرجع، نام مسافر، مالک یا اقامتگاه"
            value={draft.q}
            onChange={(e) => edit({ ...draft, q: e.target.value })}
          />
        </label>
        {(["from", "to"] as const).map((k) => (
          <label key={k}>
            {k === "from" ? "از" : "تا"} تاریخ میلادی
            <input
              type="date"
              dir="ltr"
              value={draft[k]}
              min={(k === "to" && draft.from) || "1900-01-01"}
              max={(k === "from" && draft.to) || "9998-12-31"}
              onChange={(e) => edit({ ...draft, [k]: e.target.value })}
            />
          </label>
        ))}
        {tx && select("kind", "نوع تراکنش", ["authorize", "capture", "refund", "void"], types)}
        {select(
          "status",
          tx ? "وضعیت تراکنش" : "وضعیت پرداخت",
          tx
            ? ["success", "pending", "failed"]
            : ["paid", "pending", "failed", "expired", "partial", "refunded"],
        )}
        {select("review", "پیگیری", ["mismatch", "unreviewed", "open", "escalated", "closed"])}
        <label>
          درگاه
          <input
            placeholder="نام کامل درگاه"
            maxLength={60}
            value={draft.provider}
            onChange={(e) => edit({ ...draft, provider: e.target.value })}
          />
        </label>
        <div className="fn-tools">
          <button className="fn-primary">
            <Search />
            اعمال
          </button>
          <button type="button" onClick={() => apply(empty)}>
            پاک کردن
          </button>
        </div>
      </form>
      {filter.guest && (
        <div>
          فقط پرداخت‌های مسافر <bdi>{filter.guest}</bdi>
        </div>
      )}
      {view === "reviews" && (
        <small>
          پرداخت‌های دارای مغایرت یا سابقه پیگیری نمایش داده می‌شوند. بستن بررسی، اختلاف مبالغ را حذف
          نمی‌کند.
        </small>
      )}
      {dirty && <small>برای به‌روزرسانی نتیجه، فیلترها را اعمال کنید.</small>}
      {can("payments.export") && report && report.total > 5000 && (
        <small>برای دریافت Excel، نتایج را به ۵۰۰۰ ردیف محدود کنید.</small>
      )}
      {notice && <div role="status">{notice}</div>}
      <section className="panel fn-list" aria-label={titles[view]}>
        {error ? (
          <div className="fn-empty" role="alert">
            {error}
            <button onClick={() => bump((n) => n + 1)}>تلاش دوباره</button>
          </div>
        ) : !report ? (
          <p role="status" className="fn-empty">
            در حال دریافت اطلاعات مالی…
          </p>
        ) : !report.items.length ? (
          <div className="fn-empty">
            <ReceiptText />
            موردی پیدا نشد.<button onClick={() => apply(empty)}>پاک کردن فیلترها</button>
          </div>
        ) : (
          <>
            <div className="fn-line fn-head">
              {[
                tx ? "کد تراکنش" : "کد پرداخت",
                "رزرو",
                tx ? "نوع" : "درگاه",
                "مبلغ (تومان)",
                "مسافر",
                "مالک",
                "وضعیت",
                "زمان تهران",
                "عملیات",
              ].map((v) => (
                <span key={v}>{v}</span>
              ))}
            </div>
            {report.items.map((r) => (
              <div key={r.id} className="fn-line">
                <bdi title={r.id}>{r.id.slice(0, 8)}</bdi>
                <div title={r.title}>
                  <bdi>{r.bookingId.slice(0, 8)}</bdi>
                  <small>{r.title}</small>
                </div>
                <div className="fn-kind">
                  {tx ? (
                    <>
                      <ArrowRightLeft />
                      {types[r.kind]}
                      <small>{r.reference}</small>
                    </>
                  ) : (
                    r.provider
                  )}
                </div>
                <strong>
                  {price(r.amountIrr)}
                  <small className="fn-unit"> تومان</small>
                </strong>
                {[
                  [r.payer, r.guest, "مسافر"],
                  [r.host, r.owner, "مالک"],
                ].map(([n, id, t]) => (
                  <div className="fn-person" key={t}>
                    <i aria-hidden>{n[0]}</i>
                    <div>
                      {n}
                      <small>{t}</small>
                    </div>
                  </div>
                ))}
                <div>
                  <Badge code={r.status} />
                  {r.mismatch && (
                    <small className="fn-warning">
                      <AlertTriangle />
                      مغایرت
                    </small>
                  )}
                  {r.review && <small>{states[r.review]}</small>}
                </div>
                <time>{date(r.atUtc)}</time>
                <button
                  className="fn-eye"
                  aria-label={"جزئیات " + r.id.slice(0, 8)}
                  onClick={() => open(r)}
                >
                  <Eye />
                  <span>جزئیات</span>
                </button>
              </div>
            ))}
          </>
        )}
        {report && (
          <div className="fn-row fn-footer">
            <label>
              نمایش{" "}
              <select
                aria-label="تعداد در صفحه"
                value={size}
                onChange={(e) => {
                  limit(+e.target.value);
                  go(1);
                }}
              >
                {[10, 20, 50].map((n) => (
                  <option key={n} value={n}>
                    {fa(n)}
                  </option>
                ))}
              </select>{" "}
              ردیف
            </label>
            <small>
              {fa(report.total)} مورد · صفحه {fa(page)} از {fa(pages || 1)}
            </small>
            <div className="fn-tools">
              <button disabled={page <= 1} onClick={() => go(page - 1)} aria-label="قبلی">
                <ChevronRight />
              </button>
              {Array.from(
                { length: Math.min(pages, 5) },
                (_, i) => Math.max(1, Math.min(page - 2, pages - 4)) + i,
              ).map((n) => (
                <button key={n} aria-current={page === n ? "page" : undefined} onClick={() => go(n)}>
                  {fa(n)}
                </button>
              ))}
              <button disabled={page >= pages} onClick={() => go(page + 1)} aria-label="بعدی">
                <ChevronLeft />
              </button>
            </div>
          </div>
        )}
      </section>
      <small>
        {tx
          ? "خالص دریافت از تفاضل برداشت و بازگشت موفق در نتایج فیلترشده محاسبه می‌شود. مجوز برداشت و ابطال، انتقال وجه نیستند."
          : "شاخص‌ها بر اساس زمان ایجاد پرداخت هستند. پرداخت موفق اولیه شامل پرداخت‌های مستردشده نیز هست. مبالغ واقعی دریافت و بازگشت در بخش تراکنش‌ها قابل مشاهده‌اند."}
      </small>
      {modal && (
        <FinanceDialog
          {...{ data, run, read, modal }}
          count={report?.total || 0}
          filter={{ ...fields, view }}
          close={(message) => {
            open(undefined);
            if (message) {
              tell(message);
              bump((n) => n + 1);
            }
          }}
        />
      )}
    </div>
  );
}

function FinanceDialog({
  modal,
  data,
  read,
  run,
  close,
  filter,
  count,
}: Omit<Context, "demo"> & {
  modal: Row | "export";
  filter: Record<string, string>;
  count: number;
  close: (message?: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [detail, show] = useState<Detail>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [reason, why] = useState(""),
    [confirmed, confirm] = useState(false),
    [state, change] = useState("");
  const exporting = modal === "export";
  const can = (key: string) => data.me.permissions?.includes(key);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    let live = true;
    if (modal !== "export")
      read<Detail>("admin/payments/" + modal.paymentId)
        .then((result) => {
          if (live) show(result);
        })
        .catch((e) => {
          if (live) fail(e.message);
        });
    return () => {
      live = false;
      dialog.close();
    };
  }, [modal]);
  const r = detail?.item,
    last = detail?.reviews[0];
  const choices =
    !last || last.state === "closed"
      ? ["open"]
      : [
          ...(last.state === "open" ? ["escalated"] : []),
          ...(last.actorId !== data.me.id ? ["closed"] : []),
        ];
  return (
    <dialog
      ref={ref}
      className="fn-modal"
      aria-labelledby="fn-title"
      onCancel={(e) => {
        if (busy) e.preventDefault();
        else close();
      }}
    >
      <div className="fn-row">
        <h2 id="fn-title">{exporting ? "خروجی Excel" : "جزئیات پرداخت"}</h2>
        <button aria-label="بستن" disabled={busy} onClick={() => close()}>
          <X />
        </button>
      </div>
      {exporting ? (
        <p>
          دریافت همه {fa(count)} ردیف مطابق فیلترهای فعلی، با مبلغ به ریال و زمان تهران. دلیل‌ها و
          یادداشت‌ها در فایل قرار نمی‌گیرند.
        </p>
      ) : !detail && !error ? (
        <p role="status">در حال دریافت جزئیات…</p>
      ) : null}
      {detail && r && modal !== "export" && (
        <>
          <div className="fn-row">
            <h3>{r.title}</h3>
            <Badge code={r.status} />
          </div>
          {detail.issues.length > 0 && (
            <div className="fn-issues">
              <strong>نیازمند تطبیق</strong>
              {detail.issues.map((x) => (
                <div key={x}>{x}</div>
              ))}
            </div>
          )}
          <dl>
            {[
              ["شناسه پرداخت", r.id],
              ["درگاه", r.provider],
              ["زمان پرداخت", date(r.atUtc)],
              ["شناسه رزرو", r.bookingId],
              ["وضعیت رزرو", states[detail.status]],
              ["اقامت", day(detail.arrival) + " تا " + day(detail.departure)],
              ["مسافر", r.payer + " · " + r.guest],
              ["مالک", r.host + " · " + r.owner],
              ["مبلغ رزرو", price(detail.totalIrr) + " تومان"],
              ["مبلغ پرداخت", price(r.amountIrr) + " تومان"],
              ["دریافت موفق", price(detail.received) + " تومان"],
              ["برگشت موفق", price(detail.returned) + " تومان"],
              ["خالص دریافت", price(detail.net) + " تومان"],
            ].map(([label, v]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <bdi>{v}</bdi>
                </dd>
              </div>
            ))}
          </dl>
          <div className="fn-tools">
            {can("bookings.read") && (
              <a href={"/reservations/" + r.bookingId}>
                رزرو <ArrowUpLeft />
              </a>
            )}
            {can("users.read") && (
              <>
                <a href={"/users/" + encodeURIComponent(r.guest)}>
                  مسافر <ArrowUpLeft />
                </a>
                <a href={"/users/" + encodeURIComponent(r.owner)}>
                  مالک <ArrowUpLeft />
                </a>
              </>
            )}
            {can("refunds.read") && (
              <>
                <a href={"/admin/finance/refunds?q=" + r.id}>سوابق استرداد</a>
                <a href={"/admin/finance/refunds/details?payment=true&id=" + r.id}>بررسی امکان استرداد</a>
              </>
            )}
            <a href={"/finance/transactions?q=" + r.id}>
              تراکنش‌های این پرداخت <ArrowUpLeft />
            </a>
          </div>
          {(
            [
              ["تاریخچه تراکنش‌ها", detail.transactions],
              ["درخواست‌های استرداد", detail.refunds],
            ] as const
          ).map(([title, list]) => (
            <section key={title}>
              <h3>
                {title} · {fa(list.length)}
              </h3>
              {list.map((t) => (
                <article key={t.id} className={"fn-entry" + (modal.id === t.id ? " selected" : "")}>
                  <div className="fn-row">
                    <strong>
                      {types[t.kind || "refund"]} · {price(t.amountIrr)} تومان
                    </strong>
                    <Badge code={t.status} />
                  </div>
                  <small>
                    {date(t.createdUtc)} · شناسه <bdi>{t.id}</bdi>
                  </small>
                  {t.externalId && (
                    <div>
                      مرجع {t.provider} · <bdi>{t.externalId}</bdi>
                    </div>
                  )}
                  {t.transactionId && (
                    <small>
                      تراکنش مرتبط · <bdi>{t.transactionId}</bdi>
                    </small>
                  )}
                </article>
              ))}
            </section>
          ))}
          <h3>پیگیری مالی · {r.review ? states[r.review] : "بدون پیگیری"}</h3>
          {detail.reviews.map((x) => (
            <article key={x.id} className="fn-entry">
              <strong>
                {states[x.state]} · <bdi>{x.actorId}</bdi>
              </strong>
              <small>{date(x.createdUtc)}</small>
              <p>{x.reason}</p>
            </article>
          ))}
          {can("payments.review") && (
            <p>بستن پرونده با مدیر دیگری است. پیگیری، وضعیت پرداخت یا مبلغ را تغییر نمی‌دهد.</p>
          )}
        </>
      )}
      {(exporting || (detail && can("payments.review") && choices.length > 0)) && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || !confirmed || reason.trim().length < 5) return;
            wait(true);
            fail("");
            const ok = exporting
              ? await run("admin/payments/export", { filter, reason: reason.trim() }, "PUT", download, fail)
              : await run(
                  "admin/payments/review",
                  { paymentId: r!.id, revision: last?.revision || 0, state, reason: reason.trim() },
                  "PUT",
                  undefined,
                  fail,
                );
            wait(false);
            if (ok) close(exporting ? "فایل Excel آماده شد." : "پیگیری پرداخت ثبت شد.");
          }}
        >
          {!exporting && (
            <label>
              عملیات پیگیری
              <select
                required
                value={state}
                onChange={(e) => {
                  change(e.target.value);
                  confirm(false);
                }}
              >
                <option value="">انتخاب کنید</option>
                {choices.map((k) => (
                  <option value={k} key={k}>
                    {k === "open"
                      ? "آغاز بررسی"
                      : k === "escalated"
                        ? "ارجاع برای بررسی بیشتر"
                        : "بستن بررسی"}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {exporting ? "دلیل دریافت خروجی" : "دلیل و نتیجه پیگیری"}
            <textarea
              required
              minLength={5}
              maxLength={500}
              placeholder="حداقل ۵ نویسه، بدون اطلاعات بانکی یا محرمانه"
              value={reason}
              onChange={(e) => why(e.target.value)}
            />
          </label>
          <label className="fn-check">
            <input type="checkbox" checked={confirmed} onChange={(e) => confirm(e.target.checked)} />
            ثبت این عملیات در گزارش مدیران را تأیید می‌کنم.
          </label>
          <button
            className="fn-primary"
            disabled={busy || !confirmed || reason.trim().length < 5 || (!exporting && !state)}
          >
            <CheckCircle2 />
            {busy ? "در حال ثبت…" : exporting ? "تأیید و دانلود" : "ثبت پیگیری"}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
