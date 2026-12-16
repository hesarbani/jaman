import { useEffect, useRef, useState } from "react";
import {
  WalletCards,
  ArrowDownLeft,
  ArrowUpRight,
  ShieldCheck,
  LockKeyhole,
  Clock3,
  Search,
  Plus,
  ChevronLeft,
  ChevronRight,
  FileDown,
  History,
  X,
  Check,
  ArrowLeftRight,
  Landmark,
  UserRound,
} from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { fa } from "../../../../../Shared/stays";
import { price, date, download } from "../FinancePanel";
import "../finance.css";
import "./wallets.css";

type Wallet = {
  id: string;
  code: string;
  kind: string;
  name: string | null;
  userId: string | null;
  balance: string;
  incoming: string;
  outgoing: string;
  available: string;
  reserved: string;
  revision: number;
  frozen: boolean;
  pending: string | null;
  createdUtc: string;
};
type RequestRow = {
  id: string;
  walletId: string;
  code: string;
  kind: string;
  userId: string;
  amountIrr: string;
  operation: string;
  direction: string | null;
  requestedBy: string;
  reason: string | null;
  status: string;
  decidedBy: string | null;
  decisionReason: string | null;
  createdUtc: string;
  decidedUtc: string | null;
  transferId: string | null;
  originalId: string | null;
  platformId: string | null;
};
type Entry = {
  id: string;
  counterparty: string;
  amountIrr: string;
  postedUtc: string;
  direction: string;
  originalId: string | null;
  transactionId: string | null;
  commissionId: string | null;
  settlementId: string | null;
  canReverse: boolean;
};
type Page<T> = { items: T[]; page: number; total: number };
type List = Page<Wallet> & { balance: string; reserved: string; pending: number; frozen: number };
type Detail = { item: Wallet; adjustments: boolean; statement: Page<Entry>; history: Page<RequestRow> };
type Task = { action: string; row?: RequestRow; wallet?: Wallet; entry?: Entry };
type Context = Pick<Props, "data" | "read" | "run" | "demo">;
const root = "/finance/wallets",
  path = "admin/wallets";
const statement = (id: string) => root + "/statement?id=" + id;
const queue = (id: string) => root + "/requests?walletId=" + id;
const kinds: Record<string, string> = {
  guest: "مسافر",
  host: "مالک",
  platform: "پلتفرم",
  clearing: "واسط تسویه",
};
const labels: Record<string, string> = {
  create: "ایجاد کیف پول",
  freeze: "مسدودسازی",
  unfreeze: "رفع مسدودی",
  credit: "افزایش اعتبار",
  debit: "کاهش اعتبار",
  reverse: "ثبت سند معکوس",
  cancel: "لغو درخواست",
  approve: "تأیید و اجرا",
  reject: "رد درخواست",
  export: "دریافت گردش Excel",
  active: "فعال",
  frozen: "مسدود",
  pending: "در انتظار تأیید",
  approved: "تأیید شده",
  rejected: "رد شده",
  cancelled: "لغو شده",
  negative: "مانده منفی",
};
const toMoney = (value: string) => price(value) + " تومان";
const fields = (v: Record<string, string>) =>
  Object.fromEntries(Object.entries(v).filter(([, value]) => value));
function Pages({ report, go }: { report: Page<unknown>; go: (page: number) => void }) {
  const count = Math.ceil(report.total / 15);
  return (
    <div className="fn-row fn-footer">
      <small>
        {fa(report.total)} مورد · صفحه {fa(report.page)} از {fa(count || 1)}
      </small>
      <div className="fn-tools">
        <button disabled={report.page === 1} onClick={() => go(report.page - 1)}>
          <ChevronRight />
          قبلی
        </button>
        <button disabled={report.page >= count} onClick={() => go(report.page + 1)}>
          بعدی
          <ChevronLeft />
        </button>
      </div>
    </div>
  );
}
function badge(status: string) {
  return (
    <span
      className={
        "fn-badge " +
        (["frozen", "rejected", "cancelled"].includes(status)
          ? "failed"
          : status === "pending"
            ? "pending"
            : "")
      }
    >
      {labels[status]}
    </span>
  );
}
function Summary({ list, w }: { list?: List; w?: Wallet }) {
  const cards = w
    ? ([
        ["مانده حساب", price(w.balance), WalletCards],
        ["مانده آزاد", price(w.available), ShieldCheck],
        ["در انتظار تسویه", price(w.reserved), Clock3],
        ["کل واریز", price(w.incoming), ArrowDownLeft],
        ["کل برداشت", price(w.outgoing), ArrowUpRight],
      ] as const)
    : list
      ? ([
          ["کل کیف پول‌ها", fa(list.total), WalletCards],
          ["مانده کاربران", price(list.balance), Landmark],
          ["در انتظار تسویه", price(list.reserved), Clock3],
          ["کیف مسدود", fa(list.frozen), LockKeyhole],
          ["درخواست باز", fa(list.pending), History],
        ] as const)
      : [];
  return (
    <div className="fn-summary">
      {cards.map(([label, value, Icon], i) => (
        <article key={label}>
          <div>
            <Icon />
            {label}
          </div>
          <b>{value}</b>
          <small>{w || i === 1 || i === 2 ? "تومان" : i === 4 ? "درخواست" : "کیف پول"}</small>
        </article>
      ))}
    </div>
  );
}
function Requests({
  report,
  open,
  me,
  canApprove,
  short = false,
}: {
  report: Page<RequestRow>;
  open: (t: Task) => void;
  me: string;
  canApprove: boolean;
  short?: boolean;
}) {
  return (
    <>
      {!report.items.length && <p className="fn-empty">درخواستی ثبت نشده است.</p>}
      {report.items.map((row) => (
        <article className="wl-request" key={row.id}>
          <div className="fn-row">
            <strong>
              {labels[row.operation]} {row.originalId && row.direction && " · " + labels[row.direction]}{" "}
              {row.amountIrr !== "0" && "· " + toMoney(row.amountIrr)}
            </strong>
            {badge(row.status)}
          </div>
          <div className="fn-row">
            <div>
              {short ? (
                <bdi>{row.code}</bdi>
              ) : (
                <a href={statement(row.walletId)}>
                  <bdi>{row.code}</bdi> · {kinds[row.kind]} · <bdi>{row.userId}</bdi>
                </a>
              )}
              <small>
                ثبت توسط <bdi>{row.requestedBy}</bdi> · {date(row.createdUtc)}
              </small>
              {row.reason && <p>{row.reason}</p>}
            </div>
            {row.status === "pending" &&
              (me === row.requestedBy ? (
                <button onClick={() => open({ action: "cancel", row })}>لغو درخواست</button>
              ) : canApprove ? (
                <div className="fn-tools">
                  <button className="fn-primary" onClick={() => open({ action: "approve", row })}>
                    <Check />
                    تأیید و اجرا
                  </button>
                  <button onClick={() => open({ action: "reject", row })}>رد درخواست</button>
                </div>
              ) : null)}
          </div>
          {row.decidedBy && (
            <p>
              تصمیم <bdi>{row.decidedBy}</bdi> · {date(row.decidedUtc!)}{" "}
              {row.decisionReason && " · " + row.decisionReason}
            </p>
          )}
          <small>
            درخواست <bdi>{row.id}</bdi>
            {row.originalId && (
              <>
                {" "}
                · سند اصلی <bdi>{row.originalId}</bdi>
              </>
            )}
            {row.transferId && (
              <>
                {" "}
                · سند ثبت‌شده <bdi>{row.transferId}</bdi>
              </>
            )}
          </small>
        </article>
      ))}
    </>
  );
}
export default function WalletPanel({ view, data, read, run, demo }: Context & { view: string }) {
  const params = new URLSearchParams(location.search);
  const id = params.get("id") || "",
    walletId = params.get("walletId") || "",
    userId = params.get("userId") || "";
  const detail = view === "statement" && !!id,
    requests = view === "requests";
  const can = (key: string) => !!data.me.permissions?.includes(key);
  const blank = { q: "", kind: "", direction: "", status: "", from: "", to: "" };
  const initial = { ...blank, status: requests && !walletId ? "pending" : "" };
  const [filter, set] = useState(initial),
    [draft, edit] = useState(initial),
    [page, go] = useState(1),
    [tick, bump] = useState(0);
  const [result, show] = useState<List | Page<RequestRow> | Detail>(),
    [error, fail] = useState(""),
    [notice, tell] = useState(""),
    [task, open] = useState<Task>();
  const url =
    path +
    (detail ? "/" + encodeURIComponent(id) : requests ? "/requests" : "") +
    "?" +
    new URLSearchParams({
      ...fields(filter),
      ...(!detail && !requests && userId ? { userId } : {}),
      ...(requests && walletId ? { walletId } : {}),
      page: String(page),
    });
  useEffect(() => {
    let live = true;
    fail("");
    show(undefined);
    read<List | Page<RequestRow> | Detail>(url)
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
  const list = !detail && !requests ? (result as List | undefined) : undefined;
  const report = detail ? (result as Detail | undefined) : undefined;
  const w = report?.item;
  const editable = w?.userId && ["host", "guest"].includes(w.kind) && w.userId !== data.me.id;
  const adjust = editable && can("wallets.adjust") && report?.adjustments && !w?.frozen && !w?.pending;
  const dirty = JSON.stringify(filter) !== JSON.stringify(draft);
  function apply(next: typeof blank) {
    edit(next);
    set(next);
    go(1);
    tell("");
    bump((x) => x + 1);
  }
  const approval = { open, me: data.me.id, canApprove: can("wallets.approve") };
  const stateOptions = requests
    ? ["pending", "approved", "rejected", "cancelled"]
    : ["active", "frozen", "pending", "negative"];
  return (
    <div className="fn wl stack">
      <div className="fn-row">
        <h1>{detail ? "گردش کیف پول" : requests ? "درخواست‌های کیف پول" : "مدیریت کیف پول"}</h1>
        {list && can("wallets.manage") && (
          <button className="fn-primary" onClick={() => open({ action: "create" })}>
            <Plus />
            ایجاد کیف پول
          </button>
        )}
        {report && can("wallets.export") && (
          <button
            className="fn-primary"
            disabled={dirty || !report.statement.total || report.statement.total > 5000}
            onClick={() => open({ action: "export", wallet: w })}
          >
            <FileDown />
            خروجی Excel
          </button>
        )}
      </div>
      <nav aria-label="کیف پول" className="fn-nav">
        <a aria-current={list ? "page" : undefined} href={root}>
          کیف پول‌ها
        </a>
        <a href={root + "/requests"} aria-current={requests ? "page" : undefined}>
          صف تأیید
        </a>
        {detail && (
          <a aria-current="page" href={statement(id)}>
            گردش حساب
          </a>
        )}
        {can("payments.read") && <a href="/finance">پرداخت‌ها</a>}
        {can("commissions.read") && <a href="/finance/commissions">کمیسیون جامان</a>}
        {can("payouts.read") && <a href="/admin/finance/payouts">تسویه مالکان</a>}
        {can("refunds.read") && <a href="/admin/finance/refunds">استرداد وجه</a>}
        {can("reconciliation.read") && <a href="/admin/finance/reconciliation">مغایرت‌گیری بانکی</a>}
        {can("financialreports.read") && <a href="/admin/finance/reports">گزارش مالی</a>}
      </nav>
      {process.env.NODE_ENV === "development" && demo && (
        <div className="fn-sandbox">
          <ShieldCheck />
          دفتر آزمایشی جامان · عملیات این بخش به بانک متصل نیست.
        </div>
      )}
      {notice && <div role="status">{notice}</div>}
      {error && (
        <div role="alert" className="panel fn-empty">
          {error}
          <button onClick={() => bump((x) => x + 1)}>تلاش دوباره</button>
        </div>
      )}
      {!error && !result && (
        <div className="panel fn-empty" role="status">
          در حال دریافت اطلاعات…
        </div>
      )}
      {w && report && (
        <section className="panel wl-profile">
          <div className="fn-row">
            <div>
              <h3>
                {w.name || kinds[w.kind]} · <bdi>{w.code}</bdi> {badge(w.frozen ? "frozen" : "active")}
              </h3>
              <small>
                {kinds[w.kind]} · ایجاد {date(w.createdUtc)} · <bdi>{w.id}</bdi>
              </small>
            </div>
            <div className="fn-tools">
              {w.userId && can("users.read") && (
                <a href={"/users/" + encodeURIComponent(w.userId)}>
                  <UserRound />
                  پرونده کاربر
                </a>
              )}
              <a href={queue(w.id)}>
                <History />
                همه درخواست‌ها
              </a>
            </div>
          </div>
          {w.pending ? (
            <a className="wl-pending" href={queue(w.id)}>
              یک درخواست منتظر تصمیم است. مشاهده درخواست
            </a>
          ) : (
            editable && (
              <div className="fn-tools">
                {can("wallets.manage") && (
                  <button onClick={() => open({ action: w.frozen ? "unfreeze" : "freeze", wallet: w })}>
                    <LockKeyhole />
                    {w.frozen ? "درخواست رفع مسدودی" : "درخواست مسدودی"}
                  </button>
                )}
                {adjust &&
                  ["credit", "debit"].map((action) => (
                    <button key={action} onClick={() => open({ action, wallet: w })}>
                      {labels[action]}
                    </button>
                  ))}
                {can("wallets.adjust") && !report.adjustments && <small>حساب اصلاحات فعال نیست.</small>}
              </div>
            )
          )}
        </section>
      )}
      {(w || list) && <Summary w={w} list={list} />}
      {list && <small>مانده کاربران فقط شامل کیف پول مسافران و مالکان در نتایج فیلترشده است.</small>}
      {w && (
        <small>
          مانده‌ها برای کل حساب هستند. فیلترها فقط گردش و خروجی را تغییر می‌دهند. مانده آزاد، مبالغ در
          انتظار تسویه را کنار می‌گذارد و برای کیف مسدود صفر است.
        </small>
      )}
      {((walletId && requests) || (userId && list)) && (
        <div className="fn-tools">
          <span>
            فیلتر شناسه <bdi>{requests ? walletId : userId}</bdi>
          </span>
          <a href={requests ? root + "/requests" : root}>حذف محدودیت</a>
        </div>
      )}
      <form
        className="fn-filter wl-filter"
        onSubmit={(e) => {
          e.preventDefault();
          apply({ ...draft, q: draft.q.trim() });
        }}
      >
        {!requests && (
          <label className="fn-q">
            جست‌وجو
            <input
              type="search"
              maxLength={100}
              placeholder={detail ? "شناسه سند، مرجع یا کد طرف مقابل" : "نام، شناسه کاربر یا کد کیف پول"}
              value={draft.q}
              onChange={(e) => edit({ ...draft, q: e.target.value })}
            />
          </label>
        )}
        {!detail && !requests && (
          <label>
            نوع حساب
            <select value={draft.kind} onChange={(e) => edit({ ...draft, kind: e.target.value })}>
              <option value="">همه حساب‌ها</option>
              {Object.entries(kinds).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        )}
        {!detail ? (
          <label>
            وضعیت
            <select value={draft.status} onChange={(e) => edit({ ...draft, status: e.target.value })}>
              <option value="">همه وضعیت‌ها</option>
              {stateOptions.map((k) => (
                <option key={k} value={k}>
                  {labels[k]}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <>
            <label>
              جهت
              <select
                value={draft.direction}
                onChange={(e) => edit({ ...draft, direction: e.target.value })}
              >
                <option value="">همه</option>
                <option value="credit">واریز</option>
                <option value="debit">برداشت</option>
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
          </>
        )}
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
      {list && (
        <section className="panel fn-list">
          <div className="wl-line wl-head">
            {["صاحب حساب", "کد کیف پول", "مانده", "در انتظار تسویه", "مانده آزاد", "وضعیت", "عملیات"].map(
              (v) => (
                <span key={v}>{v}</span>
              ),
            )}
          </div>
          {list.items.map((x) => (
            <div key={x.id} className="wl-line wl-item">
              <div className="fn-person">
                <i>{x.userId ? <UserRound /> : <Landmark />}</i>
                <div>
                  <strong>{x.name || kinds[x.kind]}</strong>
                  <small>
                    {kinds[x.kind]} · <bdi>{x.userId || "سیستمی"}</bdi>
                  </small>
                </div>
              </div>
              <bdi>{x.code}</bdi>
              {(
                [
                  ["مانده", x.balance],
                  ["در انتظار تسویه", x.reserved],
                  ["مانده آزاد", x.available],
                ] as const
              ).map(([label, v]) => (
                <div key={label}>
                  <small className="wl-mobile">{label}</small>
                  <bdi>{price(v)}</bdi>
                  <small>تومان</small>
                </div>
              ))}
              <div>
                {badge(x.frozen ? "frozen" : "active")}
                {x.pending && <small>درخواست باز</small>}
              </div>
              <a className="wl-link" href={statement(x.id)}>
                <History />
                گردش حساب
              </a>
            </div>
          ))}
          {!list.total && <p className="fn-empty">کیف پولی پیدا نشد.</p>}
          <Pages report={list} go={go} />
        </section>
      )}
      {requests && result && (
        <section className="panel fn-list">
          <Requests {...approval} report={result as Page<RequestRow>} />
          <Pages report={result as Page<RequestRow>} go={go} />
        </section>
      )}
      {report && w && (
        <>
          <section className="panel fn-list">
            <div className="fn-row wl-heading">
              <h3>اسناد مالی</h3>
              <small>زمان تهران · مبالغ به تومان</small>
            </div>
            {report.statement.total > 5000 && (
              <small>برای خروجی، فیلتر را به حداکثر ۵۰۰۰ سند محدود کنید.</small>
            )}
            {report.statement.items.map((t) => (
              <article key={t.id} className="wl-move">
                <div>
                  <strong className={t.direction === "credit" ? "wl-in" : "wl-out"}>
                    {t.direction === "credit" ? "واریز" : "برداشت"} · {toMoney(t.amountIrr)}
                  </strong>
                  <small>{date(t.postedUtc)}</small>
                </div>
                <div>
                  <bdi>{t.counterparty}</bdi>
                  <small>طرف مقابل</small>
                </div>
                <div>
                  <small>
                    سند <bdi>{t.id}</bdi>
                  </small>
                  {t.originalId && (
                    <small>
                      معکوس سند <bdi>{t.originalId}</bdi>
                    </small>
                  )}
                  {t.settlementId && (
                    <small>
                      تسویه <bdi>{t.settlementId}</bdi>
                    </small>
                  )}
                  {t.commissionId && (
                    <small>
                      کمیسیون <bdi>{t.commissionId}</bdi>
                    </small>
                  )}
                  {t.transactionId &&
                    (can("payments.read") ? (
                      <a href={"/finance/transactions?q=" + t.transactionId}>تراکنش مرتبط</a>
                    ) : (
                      <small>
                        تراکنش <bdi>{t.transactionId}</bdi>
                      </small>
                    ))}
                </div>
                {adjust && t.canReverse && (
                  <button onClick={() => open({ action: "reverse", wallet: w, entry: t })}>
                    <ArrowLeftRight />
                    سند معکوس
                  </button>
                )}
              </article>
            ))}
            {!report.statement.total && <p className="fn-empty">سندی در این بازه ثبت نشده است.</p>}
            <Pages report={report.statement} go={go} />
          </section>
          {report.history.total > 0 && (
            <section className="panel fn-list">
              <div className="fn-row wl-heading">
                <h3>آخرین درخواست‌ها</h3>
                <a href={queue(id)}>نمایش همه</a>
              </div>
              <Requests {...approval} report={report.history} short />
            </section>
          )}
        </>
      )}
      {task && (
        <ActionDialog
          task={task}
          filter={fields(filter)}
          userId={userId}
          run={run}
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

const digits = (v: string) => v.replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16));
function ActionDialog({
  task,
  filter,
  userId,
  run,
  close,
}: {
  task: Task;
  filter: Record<string, string>;
  userId: string;
  run: Context["run"];
  close: (msg?: string) => void;
}) {
  const { action, row, wallet, entry } = task;
  const [key] = useState(() => crypto.randomUUID());
  const [owner, typeOwner] = useState(userId),
    [kind, choose] = useState("guest"),
    [amount, write] = useState(""),
    [reason, why] = useState(""),
    [accepted, confirm] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  const create = action === "create",
    money = action === "credit" || action === "debit",
    exporting = action === "export";
  const valid =
    (!money ||
      (/^\d{1,19}$/.test(amount) &&
        BigInt(amount) > 0n &&
        BigInt(amount) <= 9223372036854775807n &&
        (action !== "debit" || BigInt(amount) <= BigInt(wallet!.available)))) &&
    (!create || owner.trim()) &&
    reason.trim().length >= 5 &&
    accepted;
  return (
    <dialog
      className="fn-modal wl-modal"
      ref={dialog}
      aria-labelledby="wl-title"
      onCancel={(e) => {
        if (busy) e.preventDefault();
        else close();
      }}
    >
      <div className="fn-row">
        <h2 id="wl-title">{labels[action]}</h2>
        <button aria-label="بستن" disabled={busy} onClick={() => close()}>
          <X />
        </button>
      </div>
      {wallet && (
        <p>
          {wallet.name || kinds[wallet.kind]} · <bdi>{wallet.code}</bdi> · مانده آزاد{" "}
          {toMoney(wallet.available)}
        </p>
      )}
      {entry && (
        <p>
          معکوس {entry.direction === "credit" ? "واریز" : "برداشت"} به مبلغ {toMoney(entry.amountIrr)} · سند{" "}
          <bdi>{entry.id}</bdi>
        </p>
      )}
      {row && (
        <div className="fn-entry">
          <strong>
            {labels[row.operation]} · <bdi>{row.code}</bdi> · <bdi>{row.userId}</bdi>
          </strong>
          {row.amountIrr !== "0" && (
            <p>
              {row.direction && labels[row.direction]} · {toMoney(row.amountIrr)} ·{" "}
              {BigInt(row.amountIrr).toLocaleString("fa-IR")} ریال
            </p>
          )}
          <p>
            درخواست <bdi>{row.requestedBy}</bdi> · {row.reason}
          </p>
          <small>
            شناسه درخواست <bdi>{row.id}</bdi>
          </small>
          {row.originalId && (
            <small>
              سند اصلی <bdi>{row.originalId}</bdi>
            </small>
          )}
        </div>
      )}
      <p>
        {create
          ? "کیف پول با مانده صفر ایجاد می‌شود. حساب کاربر باید نقش انتخاب‌شده را داشته باشد."
          : exporting
            ? "همه اسناد منطبق با فیلترهای جاری به ریال و با زمان تهران صادر می‌شوند."
            : row
              ? action === "approve"
                ? "پس از تأیید، عملیات همین درخواست در دفتر داخلی اجرا می‌شود."
                : "این درخواست بدون تغییر مانده بسته می‌شود."
              : "این درخواست پس از تأیید مدیر دیگری اجرا می‌شود. اصلاحات مالی از حساب داخلی پلتفرم انجام می‌شوند."}
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valid || busy) return;
          wait(true);
          fail("");
          const body = {
            action,
            id: row?.id || key,
            reason: reason.trim(),
            ...(create ? { userId: owner.trim(), kind } : {}),
            ...(wallet ? { walletId: wallet.id, revision: wallet.revision } : {}),
            ...(money ? { amountIrr: amount } : {}),
            ...(entry ? { originalId: entry.id } : {}),
          };
          const ok = exporting
            ? await run(
                path + "/export",
                { walletId: wallet!.id, filter, reason: reason.trim() },
                "PUT",
                download,
                fail,
              )
            : await run(path + "/change", body, "PUT", undefined, fail);
          wait(false);
          if (ok)
            close(
              exporting
                ? "فایل گردش حساب آماده شد."
                : create
                  ? "کیف پول با مانده صفر ایجاد شد."
                  : row
                    ? "تصمیم درباره درخواست ثبت شد."
                    : "درخواست برای تأیید مدیر دوم ثبت شد.",
            );
        }}
      >
        {create && (
          <>
            <label>
              شناسه کاربر
              <input
                required
                maxLength={80}
                value={owner}
                onChange={(e) => {
                  typeOwner(e.target.value);
                  confirm(false);
                }}
              />
            </label>
            <label>
              نوع کیف پول
              <select
                value={kind}
                onChange={(e) => {
                  choose(e.target.value);
                  confirm(false);
                }}
              >
                <option value="guest">مسافر</option>
                <option value="host">مالک</option>
              </select>
            </label>
          </>
        )}
        {money && (
          <label>
            مبلغ به ریال
            <input
              dir="ltr"
              type="text"
              inputMode="numeric"
              required
              maxLength={19}
              value={amount}
              onChange={(e) => {
                write(digits(e.target.value));
                confirm(false);
              }}
            />
            <small>
              {!amount
                ? "مبلغ را بدون جداکننده وارد کنید"
                : !/^\d+$/.test(amount) || BigInt(amount) <= 0n || BigInt(amount) > 9223372036854775807n
                  ? "مبلغ معتبر نیست"
                  : action === "debit" && BigInt(amount) > BigInt(wallet!.available)
                    ? "بیشتر از مانده آزاد"
                    : toMoney(amount)}
            </small>
          </label>
        )}
        <label>
          دلیل عملیات
          <textarea
            required
            minLength={5}
            maxLength={500}
            value={reason}
            onChange={(e) => why(e.target.value)}
            placeholder="حداقل ۵ نویسه، بدون اطلاعات بانکی یا محرمانه"
          />
        </label>
        <label className="fn-check">
          <input type="checkbox" checked={accepted} onChange={(e) => confirm(e.target.checked)} />
          جزئیات و ثبت عملیات در گزارش مدیران را تأیید می‌کنم.
        </label>
        <button disabled={busy || !valid} className="fn-primary">
          <Check />
          {busy
            ? "در حال ثبت…"
            : exporting
              ? "تأیید و دانلود"
              : row || create
                ? labels[action]
                : "ارسال برای تأیید"}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
