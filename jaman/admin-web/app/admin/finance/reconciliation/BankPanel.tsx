import {matchesList} from "../../../../../../Shared/stays";
import { useEffect, useRef, useState } from "react";
import {
  Scale,
  FileDown,
  RefreshCw,
  Search,
  CheckCircle2,
  Clock3,
  ShieldCheck,
  FileUp,
  ArrowLeft,
  TriangleAlert,
} from "lucide-react";
import type { Props } from "../../../../../../Web/ui";
import { fa } from "../../../../../../Shared/stays";
import { price, date, download } from "../../../finance/FinancePanel";
import "../../../finance/finance.css";
import "../payouts/payouts.css";
import "./bank.css";

type Context = Pick<Props, "data" | "read" | "run" | "demo">;
type Run = {
  id: string;
  day: string;
  source: string;
  provider: string;
  state: string;
  version: number;
  createdBy: string;
  createdUtc: string;
};
type List = {
  items: (Run & { count: number; errors: number; pending: number })[];
  total: number;
  page: number;
  size: number;
  providers: string[];
  summary: { state: string; count: number }[];
};
type Totals = {
  count: number;
  open: number;
  matched: number;
  reviewed: number;
  resolved: number;
  reportIrr: string;
  systemIrr: string;
  differenceIrr: string;
};
type Line = {
  id: string;
  position: number;
  reference: string;
  reportKind: string | null;
  systemKind: string | null;
  reportIrr: string | null;
  systemIrr: string | null;
  issue: string;
  state: string;
  transactionId: string | null;
  settlementId: string | null;
  actions: string[];
};
type Detail = Run & {
  revision: number;
  stale: boolean;
  totals: Totals;
  actions: string[];
  lines: Line[];
  history: {
    revision: number;
    lineId: string | null;
    actorId: string;
    action: string;
    atUtc: string;
    reason: string | null;
  }[];
};
type Preview = {
  previousId: string | null;
  revision: number;
  fingerprint: string;
  duplicate: boolean;
  totals: Totals;
  issues: { issue: string; count: number }[];
};
const api = "admin/reconciliation",
  root = "/admin/finance/reconciliation";
const sources: Record<string, string> = {
  bank: "صورت‌حساب بانک",
  gateway: "گزارش درگاه",
  payout: "واریز به مالکان",
};
const issues: Record<string, string> = {
  matched: "منطبق",
  missing: "فقط در جامان",
  extra: "فقط در گزارش",
  duplicate: "مرجع تکراری",
  amount: "اختلاف مبلغ",
  kind: "اختلاف نوع",
  ledger: "مغایرت سند داخلی",
};
const stages: Record<string, string> = {
  open: "باز",
  matched: "منطبق",
  reviewed: "در انتظار تأیید",
  resolved: "رسیدگی شده",
  closed: "بسته",
  archived: "بایگانی",
};
const labels: Record<string, string> = {
  import: "ثبت گزارش",
  review: "ثبت بررسی",
  resolve: "تأیید رسیدگی",
  return: "بازگشت به بررسی",
  close: "بستن گزارش",
  reopen: "بازگشایی گزارش",
  archive: "بایگانی نسخه قبل",
  export: "خروجی Excel",
};
const kinds: Record<string, string> = { capture: "دریافت", refund: "استرداد", payout: "تسویه" };
const dayFa = (v: string) =>
  new Date(v + "T12:00Z").toLocaleDateString("fa-IR", { timeZone: "Asia/Tehran" });
const money = (v: string | null) => (v === null ? "—" : price(v) + " تومان");
function difference(l: Line) {
  const signed = (v: string | null, k: string | null) => BigInt(v ?? "0") * (k === "capture" ? 1n : -1n);
  return signed(l.reportIrr, l.reportKind) - signed(l.systemIrr, l.systemKind);
}
const details = (id: string) => root + "/details?id=" + id;
const status = (v: string) => (
  <span
    className={
      "fn-badge " +
      (v === "open" ? "pending" : v === "reviewed" ? "partial" : v === "archived" ? "failed" : "")
    }
  >
    {stages[v]}
  </span>
);
const cards = [
  ["matched", CheckCircle2],
  ["open", TriangleAlert],
  ["reviewed", Clock3],
  ["resolved", ShieldCheck],
] as const;
function Figures({ t }: { t: Totals }) {
  return (
    <div className="po-facts">
      {[
        ["خالص گزارش", money(t.reportIrr)],
        ["خالص جامان", money(t.systemIrr)],
        ["اختلاف خالص", money(t.differenceIrr)],
        ["مغایرت / کل ردیف‌ها", fa(t.count - t.matched) + " از " + fa(t.count)],
      ].map(([label, v], i) => (
        <div key={label}>
          <small>{label}</small>
          <strong className={i === 2 && t.differenceIrr !== "0" ? "po-red" : ""}>{v}</strong>
        </div>
      ))}
    </div>
  );
}
export default function BankPanel({ data, read, run, demo, view }: Context & { view: string }) {
  const can = (k: string) => !!data.me.permissions?.includes(k);
  const params = new URLSearchParams(location.search);
  const id = view === "details" ? params.get("id") : null,
    creating = view === "import";
  const fields = Object.fromEntries(
    ["provider", "from", "to", "state"].filter((k) => params.get(k)).map((k) => [k, params.get(k)!]),
  );
  const page = Number(params.get("page")) || 1;
  const query = (n: number) => "?" + new URLSearchParams({ ...fields, page: String(n) });
  const url = id ? api + "/" + encodeURIComponent(id) : api + (creating ? "" : query(page));
  const [tick, refresh] = useState(0),
    [result, set] = useState<List | Detail>(),
    [error, fail] = useState(""),
    [notice, tell] = useState("");
  const [command, ask] = useState<{ action: string; line?: Line }>();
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
  }, [url, tick]);
  const list = result && "items" in result ? result : null,
    d = result && "lines" in result ? result : null;
  return (
    <div className="fn stack po bc">
      <div className="fn-row">
        <h1>{creating ? "ورود صورت‌حساب" : id ? "گزارش تطبیق روزانه" : "مغایرت‌گیری بانکی"}</h1>
        <div className="fn-tools">
          {(creating || id) && (
            <a href={root + query(page)}>
              فهرست گزارش‌ها <ArrowLeft />
            </a>
          )}
          {!creating && (
            <button aria-label="به‌روزرسانی" onClick={() => refresh(tick + 1)}>
              <RefreshCw />
            </button>
          )}
          {d && can("reconciliation.export") && (
            <button onClick={() => ask({ action: "export" })}>
              <FileDown />
              خروجی Excel
            </button>
          )}
          {!creating && can("reconciliation.import") && (
            <a
              className="bc-add"
              href={
                root +
                "/import" +
                (d ? "?" + new URLSearchParams({ day: d.day, source: d.source, provider: d.provider }) : "")
              }
            >
              <FileUp />
              {d ? "نسخه جدید" : "ورود صورت‌حساب"}
            </a>
          )}
        </div>
      </div>
      <nav className="fn-nav" aria-label="مدیریت مالی">
        {can("payments.read") && <a href="/finance">پرداخت‌ها</a>}
        {can("wallets.read") && <a href="/finance/wallets">کیف پول‌ها</a>}
        {can("commissions.read") && <a href="/finance/commissions">کمیسیون جامان</a>}
        {can("payouts.read") && <a href="/admin/finance/payouts">تسویه مالکان</a>}
        {can("refunds.read") && <a href="/admin/finance/refunds">استرداد وجه</a>}
        <a href={root} aria-current="page">
          مغایرت‌گیری بانکی
        </a>
        {can("financialreports.read") && <a href="/admin/finance/reports">گزارش مالی</a>}
      </nav>
      <div className="fn-sandbox">
        <ShieldCheck />
        {process.env.NODE_ENV === "development" && demo ? "نسخه آزمایشی · " : ""}مبنای تطبیق، روز تهران و مرجع تراکنش است. رسیدگی به مغایرت موجودی
        حساب‌ها را تغییر نمی‌دهد.
      </div>
      {notice && <strong role="status">{notice}</strong>}
      {error ? (
        <div role="alert">
          {error}
          <button onClick={() => refresh(tick + 1)}>تلاش دوباره</button>
        </div>
      ) : !result ? (
        <div className="fn-empty">در حال دریافت اطلاعات…</div>
      ) : null}
      {creating &&
        list &&
        (can("reconciliation.import") ? (
          <ImportForm
            providers={list.providers}
            today={data.today}
            run={run}
            approve={can("reconciliation.approve")}
          />
        ) : (
          <p role="alert">مجوز ورود صورت‌حساب ندارید.</p>
        ))}
      {list && !creating && (
        <>
          <div className="fn-summary">
            <article>
              <div>
                <Scale />
                گزارش‌ها
              </div>
              <b>{fa(list.total)}</b>
              <small>طبق فیلتر انتخابی</small>
            </article>
            {cards.map(([key, Icon]) => (
              <article key={key}>
                <div>
                  <Icon />
                  {key === "open" ? "مغایرت باز" : stages[key]}
                </div>
                <b>{fa(list.summary.find((x) => x.state === key)?.count || 0)}</b>
                <small>ردیف در نسخه‌های جاری</small>
              </article>
            ))}
          </div>
          <form className="panel fn-filter" action={root}>
            <label>
              درگاه
              <input
                name="provider"
                maxLength={60}
                defaultValue={fields.provider}
                placeholder="نام یا کد درگاه"
              />
            </label>
            <label>
              وضعیت
              <select name="state" defaultValue={fields.state}>
                <option value="">همه وضعیت‌ها</option>
                {["open", "closed", "archived"].map((k) => (
                  <option key={k} value={k}>
                    {stages[k]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              از روز (میلادی)
              <input type="date" name="from" defaultValue={fields.from} />
            </label>
            <label>
              تا روز (میلادی)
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
              <h2>گزارش‌های روزانه</h2>
              <small>هر بانک یا درگاه به تفکیک روز</small>
            </div>
            <div className="po-line po-head">
              <span>منبع و درگاه</span>
              <span>روز گزارش</span>
              <span>تطبیق</span>
              <span>مغایرت</span>
              <span>وضعیت</span>
              <span>عملیات</span>
            </div>
            {list.items.map((x) => (
              <article key={x.id} className="po-line">
                <div>
                  <strong>{sources[x.source]}</strong>
                  <small>{x.provider}</small>
                </div>
                <div>
                  {dayFa(x.day)}
                  <small>نسخه {fa(x.version)}</small>
                </div>
                <div>
                  {fa(x.count - x.errors)} منطبق<small>از {fa(x.count)} ردیف</small>
                </div>
                <div>
                  {fa(x.errors)} مغایرت
                  <small className={x.pending ? "po-red" : ""}>{fa(x.pending)} در جریان</small>
                </div>
                {status(x.state)}
                <div className="fn-tools">
                  <a href={details(x.id) + "&" + query(page).slice(1)}>
                    بررسی <ArrowLeft />
                  </a>
                </div>
              </article>
            ))}
            {!list.items.length && <div className="fn-empty">گزارشی برای این بازه ثبت نشده است.</div>}
            <div className="fn-row fn-footer">
              {page > 1 && <a href={root + query(page - 1)}>قبلی</a>}
              <span>
                صفحه {fa(page)} از {fa(Math.max(1, Math.ceil(list.total / list.size)))}
              </span>
              {page * list.size < list.total && <a href={root + query(page + 1)}>بعدی</a>}
            </div>
          </section>
        </>
      )}
      {d && <Report d={d} can={can} ask={ask} />}
      {d && command && (
        <Decision
          d={d}
          {...command}
          run={run}
          close={() => ask(undefined)}
          success={() => {
            tell(labels[command.action] + " انجام شد.");
            ask(undefined);
            if (command.action !== "export") refresh(tick + 1);
          }}
        />
      )}
    </div>
  );
}

function ImportForm({
  providers,
  today,
  run,
  approve,
}: {
  providers: string[];
  today: string;
  run: Props["run"];
  approve: boolean;
}) {
  const params = new URLSearchParams(location.search);
  const [day, setDay] = useState(params.get("day") || today),
    [source, sourceSet] = useState(params.get("source") || "bank"),
    [provider, pick] = useState(params.get("provider") || providers[0] || ""),
    [csv, setCsv] = useState(""),
    [preview, display] = useState<Preview>(),
    [reason, explain] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [ids, identify] = useState({ runId: "", id: "" });
  const statement = { source, day, provider: source === "payout" ? "Jaman" : provider, csv };
  const reset = () => {
    display(undefined);
    fail("");
  };
  const template =
    "date,reference,kind,amountIrr\n" +
    day +
    "," +
    (source === "payout"
      ? "00000000-0000-0000-0000-000000000001,payout,1000000"
      : "EXAMPLE-001,capture,1000000\n" + day + ",EXAMPLE-002,refund,100000");
  return (
    <div className="po-grid">
      <section className="panel stack bc-form">
        <h2>مشخصات گزارش</h2>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            reset();
            wait(true);
            try {
              await run(
                api + "/preview",
                statement,
                "PUT",
                (res) => {
                  display(res as unknown as Preview);
                  identify({ runId: crypto.randomUUID(), id: crypto.randomUUID() });
                },
                fail,
              );
            } finally {
              wait(false);
            }
          }}
        >
          <fieldset className="stack" disabled={busy}>
            <label>
              نوع گزارش
              <select
                value={source}
                onChange={(e) => {
                  reset();
                  sourceSet(e.target.value);
                }}
              >
                {Object.entries(sources).map(([v, s]) => (
                  <option key={v} value={v}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            {source !== "payout" && (
              <label>
                درگاه متناظر
                <select
                  required
                  value={provider}
                  onChange={(e) => {
                    reset();
                    pick(e.target.value);
                  }}
                >
                  <option value="">انتخاب درگاه</option>
                  {providers.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
            )}
            <label>
              روز گزارش به وقت تهران (میلادی)
              <input
                type="date"
                required
                max={today}
                value={day}
                onChange={(e) => {
                  reset();
                  setDay(e.target.value);
                }}
              />
            </label>
            <label>
              انتخاب فایل CSV
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  reset();
                  setCsv("");
                  if (!file) return;
                  if (file.size > 51200) return fail("حجم فایل باید حداکثر ۵۰ کیلوبایت باشد.");
                  wait(true);
                  try {
                    setCsv(new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()));
                  } catch {
                    fail("فایل UTF-8 معتبر نیست.");
                  } finally {
                    wait(false);
                  }
                }}
              />
            </label>
            <label>
              محتوای فایل یا ورود مستقیم
              <textarea
                dir="ltr"
                spellCheck={false}
                required
                maxLength={51200}
                value={csv}
                placeholder={template}
                onChange={(e) => {
                  reset();
                  setCsv(e.target.value);
                }}
              />
            </label>
            <div className="fn-tools">
              <button className="fn-primary">
                <Scale />
                پیش‌نمایش تطبیق
              </button>
              <a
                download="jaman-statement.csv"
                href={"data:text/csv;charset=utf-8," + encodeURIComponent(template)}
              >
                دانلود نمونه
              </a>
            </div>
          </fieldset>
        </form>
        {error && <div role="alert">{error}</div>}
      </section>
      <section className="panel stack bc-form">
        <h2>{preview ? "نتیجه پیش‌نمایش" : "راهنمای ورود فایل"}</h2>
        {!preview ? (
          <>
            <p>
              برای هر روز و هر منبع، گزارش کامل تراکنش‌های قطعی را بارگذاری کنید. مبالغ باید عدد صحیح مثبت
              به ریال و بدون جداکننده باشند.
            </p>
            <code dir="ltr">date,reference,kind,amountIrr</code>
            <p>
              {source === "payout"
                ? "مرجع، شناسه کامل تسویه جامان است. برای نوع واریز از payout استفاده کنید."
                : "مرجع، شناسه یکتای درگاه است. برای دریافت از capture و برای بازگشت وجه از refund استفاده کنید. حروف بزرگ و کوچک مرجع مهم‌اند."}
            </p>
            <p>
              گزارش تجمیعی واریزها و فایل حاوی شماره کارت یا اطلاعات هویتی وارد نکنید. داده‌های نمونه را با
              داده واقعی جایگزین کنید.
            </p>
            <small>حداکثر ۱۰۰۰ ردیف و ۵۰ کیلوبایت · UTF-8 · تاریخ YYYY-MM-DD · بدون نقل‌قول</small>
            <small>
              برای گزارش بدون تراکنش، فقط سربرگ را وارد کنید تا اسناد موجود در جامان بررسی شوند.
            </small>
          </>
        ) : (
          <>
            <Figures t={preview.totals} />
            {preview.issues.map((x) => (
              <div key={x.issue} className="fn-row">
                <span>{issues[x.issue]}</span>
                <b>{fa(x.count)}</b>
              </div>
            ))}
            {preview.previousId && (
              <div className="fn-tools">
                <a href={details(preview.previousId)}>مشاهده نسخه قبلی</a>
              </div>
            )}
            {preview.duplicate ? (
              <p role="alert">این گزارش قبلاً ثبت شده است.</p>
            ) : preview.previousId && !approve ? (
              <p role="alert">برای ثبت نسخه جایگزین مجوز تأیید لازم است.</p>
            ) : (
              <form
                className="stack"
                onSubmit={async (e) => {
                  e.preventDefault();
                  wait(true);
                  fail("");
                  try {
                    if (
                      await run(
                        api,
                        {
                          ...ids,
                          action: "import",
                          statement,
                          reason: reason.trim(),
                          fingerprint: preview.fingerprint,
                          previousId: preview.previousId,
                          revision: preview.revision,
                        },
                        "PUT",
                        undefined,
                        fail,
                      )
                    )
                      location.assign(details(ids.runId));
                  } finally {
                    wait(false);
                  }
                }}
              >
                {preview.previousId && (
                  <p className="po-red">
                    نسخه قبلی همراه تاریخچه آن بایگانی می‌شود. مغایرت‌ها دوباره بررسی خواهند شد.
                  </p>
                )}
                <label>
                  دلیل ثبت
                  <textarea
                    value={reason}
                    onChange={(e) => explain(e.target.value)}
                    required
                    minLength={5}
                    maxLength={500}
                  />
                </label>
                <label className="bc-check">
                  <input type="checkbox" required />
                  کامل بودن گزارش روز و واحد ریال را بررسی کرده‌ام.
                </label>
                <button className="fn-primary" disabled={busy || reason.trim().length < 5}>
                  ثبت گزارش
                </button>
              </form>
            )}
          </>
        )}
      </section>
    </div>
  );
}
function Report({
  d,
  can,
  ask,
}: {
  d: Detail;
  can: (k: string) => boolean;
  ask: (v: { action: string; line?: Line }) => void;
}) {
  const [q, search] = useState(""),
    [state, filter] = useState(""),
    [issue, choose] = useState(""),
    [page, set] = useState(1);
  const filtered = d.lines.filter(
    (x) =>
      (!state || state === x.state) &&
      (!issue || issue === x.issue) &&
      matchesList(q,x.reference),
  );
  const sorted = [...filtered].sort(
    (a, b) => Number(a.state === "matched") - Number(b.state === "matched"),
  );
  const amount = (kind: string | null, n: string | null) =>
    kind ? (
      <>
        <strong>{money(n)}</strong>
        <small>{kinds[kind]}</small>
      </>
    ) : (
      "—"
    );
  return (
    <>
      <section className="panel stack">
        <div className="fn-row">
          <h2>
            {sources[d.source]} · {d.provider} · {dayFa(d.day)}
          </h2>
          {status(d.state)}
        </div>
        <div className="fn-row">
          <small>
            نسخه {fa(d.version)} · ثبت توسط <bdi>{d.createdBy}</bdi> · {date(d.createdUtc)}
          </small>
          <div className="fn-tools">
            {d.actions.map((action) => (
              <button key={action} className="fn-primary" onClick={() => ask({ action })}>
                {labels[action]}
              </button>
            ))}
          </div>
        </div>
        <Figures t={d.totals} />
        {d.stale ? (
          <p role="alert">
            اسناد جامان از زمان ثبت گزارش تغییر کرده‌اند. برای ادامه، گزارش تازه وارد کنید.
          </p>
        ) : (
          <small>
            خالص برابر دریافت منهای استرداد و تسویه است. اختلاف از کسر خالص جامان از خالص گزارش به دست
            می‌آید.
          </small>
        )}
        <div className="fn-tools">
          {cards.map(([key, Icon]) => (
            <button
              key={key}
              aria-pressed={state === key}
              onClick={() => {
                set(1);
                filter(state === key ? "" : key);
              }}
            >
              <Icon />
              {stages[key]} · {fa(d.totals[key])}
            </button>
          ))}
        </div>
      </section>
      <section className="panel fn-list">
        <div className="fn-row">
          <h2>ردیف‌های تطبیق · {fa(filtered.length)}</h2>
          <div className="fn-tools">
            <input
              aria-label="جست‌وجوی مرجع"
              placeholder="جست‌وجوی مرجع"
              value={q}
              onChange={(e) => {
                search(e.target.value);
                set(1);
              }}
            />
            <select
              aria-label="نوع مغایرت"
              value={issue}
              onChange={(e) => {
                choose(e.target.value);
                set(1);
              }}
            >
              <option value="">همه نتایج</option>
              {Object.entries(issues).map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="po-line po-head">
          <span>مرجع</span>
          <span>گزارش</span>
          <span>جامان</span>
          <span>نتیجه و اختلاف</span>
          <span>وضعیت</span>
          <span>عملیات</span>
        </div>
        {sorted.slice((page - 1) * 15, page * 15).map((l) => (
          <article key={l.id} className="po-line">
            <div>
              <bdi dir="ltr">{l.reference}</bdi>
              <small>ردیف {fa(l.position)}</small>
              {l.transactionId && can("payments.read") && (
                <a href={"/finance/transactions?q=" + l.transactionId}>تراکنش</a>
              )}
              {l.settlementId && can("payouts.read") && (
                <a href={"/admin/finance/payouts/details?id=" + l.settlementId}>تسویه</a>
              )}
            </div>
            <div>
              <small className="bc-mobile">گزارش</small>
              {amount(l.reportKind, l.reportIrr)}
            </div>
            <div>
              <small className="bc-mobile">جامان</small>
              {amount(l.systemKind, l.systemIrr)}
            </div>
            <div className={l.issue === "matched" ? "" : "po-red"}>
              {issues[l.issue]}
              {difference(l) !== 0n && (
                <small>
                  اختلاف <bdi dir="ltr">{price(difference(l))}</bdi> تومان
                </small>
              )}
            </div>
            {status(l.state)}
            <div className="fn-tools">
              {!l.actions.length
                ? "—"
                : l.actions.map((action) => (
                    <button key={action} onClick={() => ask({ action, line: l })}>
                      {labels[action]}
                    </button>
                  ))}
            </div>
          </article>
        ))}
        {!filtered.length && <div className="fn-empty">ردیفی با این فیلتر پیدا نشد.</div>}
        <div className="fn-row fn-footer">
          {page > 1 && <button onClick={() => set(page - 1)}>قبلی</button>}صفحه {fa(page)} از{" "}
          {fa(Math.max(1, Math.ceil(filtered.length / 15)))}
          {page * 15 < filtered.length && <button onClick={() => set(page + 1)}>بعدی</button>}
        </div>
      </section>
      <section className="panel stack">
        <h2>تاریخچه رسیدگی</h2>
        <p>
          نتیجه بررسی هر مغایرت را مدیر دیگری تأیید می‌کند. بستن گزارش پس از رسیدگی به همه ردیف‌ها با مدیر
          مجاز دیگری غیر از ثبت‌کننده است.
        </p>
        {d.history.map((h) => (
          <div key={h.revision} className="po-history">
            <strong>
              {labels[h.action]} · <bdi>{h.actorId}</bdi> · {date(h.atUtc)}
            </strong>
            {h.lineId && (
              <small>
                مرجع <bdi>{d.lines.find((x) => x.id === h.lineId)?.reference}</bdi>
              </small>
            )}
            {h.reason && <p>{h.reason}</p>}
          </div>
        ))}
      </section>
    </>
  );
}
function Decision({
  action,
  line,
  d,
  run,
  close,
  success,
}: {
  action: string;
  line?: Line;
  d: Detail;
  run: Props["run"];
  close: () => void;
  success: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    [id] = useState(() => crypto.randomUUID()),
    [reason, write] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      className="fn-modal"
      ref={ref}
      aria-labelledby="bc-title"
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
                ? await run(api + "/export", { runId: d.id, reason: reason.trim() }, "PUT", download, fail)
                : await run(
                    api,
                    {
                      id,
                      action,
                      runId: d.id,
                      revision: d.revision,
                      lineId: line?.id,
                      reason: reason.trim(),
                    },
                    "PUT",
                    undefined,
                    fail,
                  );
            if (ok) success();
          } finally {
            wait(false);
          }
        }}
      >
        <h2 id="bc-title">{labels[action]}</h2>
        <strong>
          {d.provider} · {dayFa(d.day)}
        </strong>
        {line && (
          <>
            <bdi>{line.reference}</bdi>
            <p>
              {issues[line.issue]} · گزارش {money(line.reportIrr)} · جامان {money(line.systemIrr)}
            </p>
            {d.history
              .filter((h) => h.lineId === line.id)
              .slice(0, 1)
              .map((h) => (
                <p key={h.revision}>
                  {h.actorId} · {h.reason}
                </p>
              ))}
          </>
        )}
        <p>
          {action === "export"
            ? "همه ردیف‌های این نسخه با مبالغ ریالی دریافت می‌شوند."
            : "این عملیات فقط وضعیت رسیدگی را تغییر می‌دهد. هر اصلاح مالی به سند مستقل نیاز دارد."}
        </p>
        <label>
          دلیل و مستند رسیدگی
          <textarea
            required
            minLength={5}
            maxLength={500}
            value={reason}
            onChange={(e) => write(e.target.value)}
            placeholder="بدون اطلاعات کارت یا مشخصات محرمانه"
          />
        </label>
        <label className="fn-check">
          <input type="checkbox" required />
          اطلاعات و نتیجه عملیات را بررسی کرده‌ام.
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
