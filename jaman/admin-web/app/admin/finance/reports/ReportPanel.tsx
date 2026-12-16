import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ChartColumn,
  Search,
  FileSpreadsheet,
  RefreshCw,
  Wallet,
  Landmark,
  Undo2,
  Percent,
  TrendingUp,
  FileText,
  Clock3,
  ArrowUpLeft,
} from "lucide-react";
import { fa, shift } from "../../../../../../Shared/stays";
import type { Props } from "../../../../../../Web/ui";
import { price, date, download } from "../../../finance/FinancePanel";
import "../../../finance/finance.css";
import "./reports.css";

type Context = Pick<Props, "data" | "read" | "run" | "demo">;
type Totals = {
  count: number;
  captured: string;
  refunded: string;
  paid: string;
  net: string;
  commission: string;
  pendingRefund: string;
  pendingPayout: string;
};
type Entry = {
  id: string;
  kind: string;
  atUtc: string;
  owner: string;
  name: string;
  bookingId: string | null;
  provider: string | null;
  reference: string | null;
  amountIrr: string;
};
type Period = { day: string; totals: Totals };
type Report = {
  from: string;
  to: string;
  owner: string | null;
  kind: string | null;
  fingerprint: string;
  generatedUtc: string;
  totals: Totals;
  days: Period[];
  owners: { id: string; name: string; totals: Totals }[];
  items: Entry[];
  ownerCount: number;
  size: number;
  page: number;
  limit: number;
};
const root = "/admin/finance/reports",
  api = "admin/financial-reports";
const kinds: Record<string, string> = {
  capture: "دریافت موفق",
  refund: "استرداد موفق",
  payout: "تسویه پرداخت‌شده",
  commission: "کمیسیون ثبت‌شده",
  pendingRefund: "استرداد در انتظار",
  pendingPayout: "تسویه در انتظار",
};
const views: Record<string, string> = {
  overview: "خلاصه مالی",
  owners: "به تفکیک مالک",
  entries: "ریز اسناد",
};
const path = (view: string) => root + (view === "overview" ? "" : "/" + view);
const day = (v: string) => new Date(v + "T12:00Z").toLocaleDateString("fa-IR", { timeZone: "Asia/Tehran" });
const money = (s: string | bigint) => price(s) + " تومان";
const metrics = [
  ["net", "خالص جریان نقدی", TrendingUp],
  ["captured", "دریافت موفق", Wallet],
  ["paid", "تسویه پرداخت‌شده", Landmark],
  ["refunded", "استرداد موفق", Undo2],
  ["commission", "کمیسیون ثبت‌شده", Percent],
] as const;
function Trend({ days }: { days: Period[] }) {
  const [group, change] = useState(days.length <= 14 ? 1 : days.length <= 100 ? 7 : 30);
  const periods = Array.from({ length: Math.ceil(days.length / group) }, (_, i) => {
    const entries = days.slice(i * group, (i + 1) * group);
    const sum = (k: "captured" | "refunded" | "paid") =>
      entries.reduce((n, x) => n + BigInt(x.totals[k]), 0n);
    return {
      start: entries[0].day,
      end: entries[entries.length - 1].day,
      incoming: sum("captured"),
      outgoing: sum("refunded") + sum("paid"),
    };
  });
  const [selected, select] = useState<number | null>(null);
  const max = periods.reduce((n, x) => [x.incoming, x.outgoing].reduce((a, b) => (a > b ? a : b), n), 1n);
  const height = (n: bigint) => (n ? Math.max(1, Number((10000n * n) / max) / 100) + "%" : "0");
  const active =
      selected ??
      Math.max(
        0,
        periods.findLastIndex((p) => p.incoming > 0n || p.outgoing > 0n),
      ),
    x = periods[active];
  return (
    <section className="panel stack fr-trend">
      <div className="fn-row">
        <h2>
          <ChartColumn />
          روند جریان نقدی
        </h2>
        <select
          aria-label="گروه‌بندی نمودار"
          value={group}
          onChange={(e) => {
            select(null);
            change(+e.target.value);
          }}
        >
          {[1, 7, 30].map((k) => (
            <option key={k} value={k}>
              {k === 1 ? "روزانه" : fa(k) + " روزه"}
            </option>
          ))}
        </select>
      </div>
      <div className="fn-row">
        <div className="fr-key">
          <i />
          دریافت <i />
          استرداد و تسویه
        </div>
        <small>واحد مبالغ تومان</small>
      </div>
      <div className="fr-scroll">
        <div className="fr-bars" style={{ minWidth: periods.length * 42 }}>
          {periods.map((p, i) => (
            <button
              key={p.start}
              type="button"
              aria-pressed={i === active}
              aria-label={day(p.start) + "، دریافت " + money(p.incoming) + "، خروج " + money(p.outgoing)}
              onClick={() => select(i)}
              onFocus={() => select(i)}
              onMouseEnter={() => select(i)}
            >
              <span>
                <i style={{ height: height(p.incoming) }} />
                <i style={{ height: height(p.outgoing) }} />
              </span>
              <small>{day(p.start).split("/").slice(1).join("/")}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="fr-readout" aria-live="polite">
        <strong>
          {day(x.start)}
          {x.start !== x.end && " تا " + day(x.end)}
        </strong>
        <span>دریافت {price(x.incoming)}</span>
        <span>خروج {price(x.outgoing)}</span>
        <strong>
          خالص <bdi>{price(x.incoming - x.outgoing)}</bdi>
        </strong>
      </div>
    </section>
  );
}
function ExportDialog({
  r,
  run,
  close,
  success,
}: {
  r: Report;
  run: Props["run"];
  close: () => void;
  success: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    [mode, choose] = useState(r.totals.count > r.limit ? "summary" : "full"),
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
      aria-labelledby="fr-title"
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
            const { from, to, owner, kind, fingerprint } = r;
            if (
              await run(
                api + "/export",
                { filter: { from, to, owner, kind }, fingerprint, mode, reason: reason.trim() },
                "PUT",
                (file) => download(file, "jaman-report-" + from + "-" + to + "-" + mode + ".xlsx"),
                fail,
              )
            )
              success();
          } finally {
            wait(false);
          }
        }}
      >
        <h2 id="fr-title">خروجی اکسل گزارش مالی</h2>
        <strong>
          {day(r.from)} تا {day(r.to)} · {fa(r.totals.count)} ردیف
        </strong>
        <small>
          {r.owner ? r.owners[0]?.name || r.owner : "همه مالکان"} · {r.kind ? kinds[r.kind] : "همه اسناد"} ·
          واحد فایل ریال
        </small>
        <label>
          نوع خروجی
          <select value={mode} onChange={(e) => choose(e.target.value)}>
            <option value="full" disabled={r.totals.count > r.limit}>
              کامل · خلاصه، روزانه، مالکان و ریز اسناد
            </option>
            <option value="summary">خلاصه · جمع مالی و تفکیک روزانه</option>
          </select>
        </label>
        <small>
          فایل شامل تمام نتایج فیلتر فعلی است. برای خروجی کامل حداکثر {fa(r.limit)} سند انتخاب کنید.
        </small>
        <label>
          دلیل دریافت گزارش
          <textarea
            required
            minLength={5}
            maxLength={500}
            placeholder="حداقل ۵ نویسه برای ثبت در گزارش فعالیت مدیران"
            value={reason}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        <label className="fn-check">
          <input type="checkbox" required />
          بازه، محرمانگی اطلاعات و واحد ریال را بررسی کرده‌ام.
        </label>
        {error && <div role="alert">{error}</div>}
        <div className="fn-tools">
          <button disabled={busy || reason.trim().length < 5} className="fn-primary">
            <FileSpreadsheet />
            {busy ? "در حال تهیه…" : "دریافت فایل"}
          </button>
          <button type="button" disabled={busy} onClick={close}>
            انصراف
          </button>
        </div>
      </form>
    </dialog>
  );
}
export default function ReportPanel({ data, read, run, demo, view }: Context & { view: string }) {
  const p = new URLSearchParams(location.search);
  const can = (k: string) => !!data.me.permissions?.includes(k);
  const fields = Object.fromEntries(
    ["from", "to", "owner", "kind"].filter((k) => p.get(k)).map((k) => [k, p.get(k)!]),
  );
  const page = Number(p.get("page")) || 1;
  const link = (v: string, n = 1, extra: Record<string, string> = {}) =>
    path(v) + "?" + new URLSearchParams({ ...fields, ...extra, page: String(n) });
  const url = api + "?" + new URLSearchParams({ ...fields, view, page: String(page) });
  const [r, show] = useState<Report>(),
    [tick, refresh] = useState(0),
    [error, fail] = useState(""),
    [dialog, open] = useState(false),
    [notice, tell] = useState("");
  useEffect(() => {
    let active = true;
    show(undefined);
    fail("");
    read<Report>(url)
      .then((result) => {
        if (active) show(result);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [url, tick, data]);
  const entryHref = (x: Entry) =>
    x.kind === "commission"
      ? can("bookings.read")
        ? "/reservations/" + x.bookingId
        : null
      : x.kind === "pendingRefund"
        ? can("refunds.read")
          ? "/admin/finance/refunds/details?id=" + x.id
          : null
        : x.kind === "payout" || x.kind === "pendingPayout"
          ? can("payouts.read")
            ? "/admin/finance/payouts/details?id=" + x.id
            : null
          : can("payments.read")
            ? "/finance/transactions?q=" + x.id
            : null;
  const last = r ? Math.max(1, Math.ceil((view === "owners" ? r.ownerCount : r.totals.count) / r.size)) : 1;
  const pager = view !== "overview" && (
    <div className="fn-row fr-pages">
      {page > 1 && <a href={link(view, page - 1)}>صفحه قبل</a>}
      <small>
        صفحه {fa(page)} از {fa(last)}
      </small>
      {page < last && <a href={link(view, page + 1)}>صفحه بعد</a>}
    </div>
  );
  return (
    <div className="fn fr stack">
      <div className="fn-row">
        <h1>گزارش مالی جامان</h1>
        <div className="fn-tools">
          <button
            aria-label="به‌روزرسانی"
            onClick={() => {
              tell("");
              refresh(tick + 1);
            }}
          >
            <RefreshCw />
          </button>
          {can("financialreports.export") && (
            <button className="fn-primary" disabled={!r?.totals.count} onClick={() => open(true)}>
              <FileSpreadsheet />
              خروجی اکسل
            </button>
          )}
        </div>
      </div>
      <nav className="fn-nav" aria-label="گزارش مالی">
        {Object.entries(views).map(([v, t]) => (
          <a key={v} aria-current={v === view ? "page" : undefined} href={link(v)}>
            {t}
          </a>
        ))}
        {can("payments.read") && <a href="/finance">پرداخت‌ها</a>}
        {can("reconciliation.read") && <a href="/admin/finance/reconciliation">مغایرت‌گیری بانکی</a>}
      </nav>
      <form className="panel fn-filter" method="get" action={path(view)}>
        <label>
          از روز (میلادی)
          <input
            type="date"
            name="from"
            max={data.today}
            defaultValue={
              fields.from ||
              shift(
                fields.to && /^\d{4}-\d{2}-\d{2}$/.test(fields.to) && Number.isFinite(Date.parse(fields.to))
                  ? fields.to
                  : data.today,
                -29,
              )
            }
          />
        </label>
        <label>
          تا روز (میلادی)
          <input type="date" name="to" max={data.today} defaultValue={fields.to || data.today} />
        </label>
        <label>
          شناسه مالک
          <input
            name="owner"
            list="report-owners"
            placeholder="همه مالکان"
            maxLength={80}
            defaultValue={fields.owner}
          />
          <datalist id="report-owners">
            {r?.owners.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </datalist>
        </label>
        <label>
          نوع سند
          <select name="kind" defaultValue={fields.kind}>
            <option value="">همه اسناد</option>
            {Object.entries(kinds).map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <div className="fn-tools">
          <button className="fn-primary">
            <Search />
            اعمال فیلتر
          </button>
          <a href={path(view)}>پاک کردن</a>
        </div>
      </form>
      <div className="fn-row">
        <div className="fn-tools">
          {[7, 30, 90, 365].map((n) => (
            <a
              key={n}
              aria-current={
                r?.from === shift(data.today, 1 - n) && r.to === data.today ? "page" : undefined
              }
              href={link(view, 1, { from: shift(data.today, 1 - n), to: data.today })}
            >
              {fa(n)} روز اخیر
            </a>
          ))}
        </div>
        {r && (
          <small>
            {process.env.NODE_ENV === "development" && demo ? "نسخه آزمایشی · " : ""}
            {day(r.from)} تا {day(r.to)} · {fa(r.totals.count)} سند · به‌روزرسانی {date(r.generatedUtc)}
          </small>
        )}
      </div>
      {notice && <div role="status">{notice}</div>}
      {error ? (
        <div className="panel fn-row" role="alert">
          {error}
          <button onClick={() => refresh(tick + 1)}>تلاش دوباره</button>
        </div>
      ) : !r ? (
        <div className="fn-empty">در حال محاسبه گزارش…</div>
      ) : !r.totals.count ? (
        <div className="panel fn-empty">
          <FileText />
          در این بازه و با فیلتر انتخابی سندی ثبت نشده است.<a href={path(view)}>بازنشانی</a>
        </div>
      ) : (
        <>
          <div className="fn-summary">
            {metrics.map(([k, label, Icon]) => (
              <article key={k}>
                <div>
                  <Icon />
                  {label}
                </div>
                <b dir="ltr">{price(r.totals[k])}</b>
                <small>تومان</small>
              </article>
            ))}
          </div>
          {r.kind && (
            <div className="fn-sandbox">
              جمع‌ها فقط برای «{kinds[r.kind]}» محاسبه شده‌اند.
              <a href={link(view, 1, { kind: "" })}>مشاهده همه انواع</a>
            </div>
          )}
          {view === "overview" && (
            <div className="fr-columns">
              <Trend key={r.fingerprint} days={r.days} />
              <section className="panel stack fr-open">
                <h2>
                  <Clock3 />
                  درخواست‌های در انتظار
                </h2>
                <small>ثبت‌شده در این بازه و همچنان باز</small>
                {(["pendingPayout", "pendingRefund"] as const).map((k) => (
                  <a key={k} href={link("entries", 1, { kind: k })}>
                    <span>
                      {kinds[k]} <ArrowLeft />
                    </span>
                    <strong>{money(r.totals[k])}</strong>
                  </a>
                ))}
                <small>
                  خالص نقدی از کسر استرداد موفق و تسویه پرداخت‌شده از دریافت موفق به دست می‌آید. کمیسیون
                  ثبت‌شده برای رزروهای تأییدشده و درخواست‌های باز در این جمع دخالت ندارند.
                </small>
              </section>
            </div>
          )}
          {view !== "entries" && (
            <section className="panel fr-table">
              <div className="fn-row">
                <h2>گزارش مالکان · {fa(r.ownerCount)}</h2>
                {view === "overview" && (
                  <a href={link("owners")}>
                    همه مالکان <ArrowLeft />
                  </a>
                )}
              </div>
              <div className="fr-line fr-head">
                <span>مالک / شناسه</span>
                <span>دریافت</span>
                <span>استرداد</span>
                <span>تسویه</span>
                <span>کمیسیون</span>
                <span>خالص (تومان)</span>
              </div>
              {r.owners.map((h) => (
                <article className="fr-line" key={h.id}>
                  <div>
                    <a href={link("entries", 1, { owner: h.id })}>
                      {h.name}
                      <ArrowUpLeft />
                    </a>
                    <small>
                      {h.id} · {fa(h.totals.count)} سند
                    </small>
                  </div>
                  {(["captured", "refunded", "paid", "commission", "net"] as const).map((k) => (
                    <div key={k}>
                      <small className="fr-mobile">{metrics.find((m) => m[0] === k)?.[1]}</small>
                      <bdi dir="ltr">{price(h.totals[k])}</bdi>
                    </div>
                  ))}
                </article>
              ))}
              {pager}
            </section>
          )}
          {view !== "owners" && (
            <section className="panel fr-table">
              <div className="fn-row">
                <h2>ریز اسناد مالی · {fa(r.totals.count)}</h2>
                {view === "overview" && (
                  <a href={link("entries")}>
                    همه اسناد <ArrowLeft />
                  </a>
                )}
              </div>
              <div className="fr-line fr-head">
                <span>نوع سند</span>
                <span>زمان تهران</span>
                <span>مالک</span>
                <span>مرجع / درگاه</span>
                <span>مبلغ (تومان)</span>
                <span>شناسه سند</span>
              </div>
              {r.items.map((x) => (
                <article className="fr-line" key={x.kind + x.id}>
                  <div>
                    <span
                      className={
                        "fn-badge " +
                        (x.kind.startsWith("pending")
                          ? "pending"
                          : x.kind === "refund"
                            ? "failed"
                            : x.kind === "commission"
                              ? "partial"
                              : "")
                      }
                    >
                      {kinds[x.kind]}
                    </span>
                  </div>
                  <div>{date(x.atUtc)}</div>
                  <a href={link("entries", 1, { owner: x.owner })}>{x.name}</a>
                  <div>
                    <bdi>{x.reference || "—"}</bdi>
                    <small>{x.provider}</small>
                  </div>
                  <strong>
                    {price(x.amountIrr)}
                    <span className="fr-mobile"> تومان</span>
                  </strong>
                  <div title={x.id}>
                    {entryHref(x) ? (
                      <a href={entryHref(x)!}>
                        <bdi>{x.id.slice(0, 8)}</bdi>
                        <ArrowUpLeft />
                      </a>
                    ) : (
                      <bdi>{x.id.slice(0, 8)}</bdi>
                    )}
                  </div>
                </article>
              ))}
              {pager}
            </section>
          )}
          <small>
            زمان هر سند بر اساس تاریخ ثبت تراکنش، ثبت کمیسیون، ایجاد درخواست باز یا واریز قطعی به وقت تهران
            است. مبالغ صفحه به تومان و فایل اکسل به ریال هستند.
          </small>
        </>
      )}
      {r && dialog && (
        <ExportDialog
          r={r}
          run={run}
          close={() => open(false)}
          success={() => {
            open(false);
            tell("فایل اکسل برای دانلود آماده شد.");
          }}
        />
      )}
    </div>
  );
}
