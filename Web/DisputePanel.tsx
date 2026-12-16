"use client";
import { Attachment, jpeg } from "./SupportImage";
import { useEffect, useRef, useState } from "react";
import {
  Scale,
  Clock,
  AlarmClock,
  Wallet,
  Undo2,
  RefreshCw,
  Plus,
  ChevronLeft,
  Lock,
  Search,
} from "lucide-react";
import { fa, date, money } from "../Shared/stays";
import type { Props } from "./ui";
import "./review-panel.css";
import "./dispute-panel.css";

type Context = Pick<Props, "data" | "read" | "run">;
type Row = {
  id: string;
  bookingId: string;
  title: string;
  bookingStatus: string;
  totalIrr: number;
  arrival: string;
  departure: string;
  subject: string;
  category: string;
  state: string;
  priority: string;
  openedRole: string;
  guest?: string;
  host?: string;
  assignee?: string;
  createdUtc: string;
  updatedUtc: string;
  dueUtc: string;
  closedUtc?: string;
  overdue: boolean;
  outcome?: string;
  amountIrr?: number;
  revision: number;
};
type Entry = {
  id: string;
  role: string;
  actor?: string;
  action: string;
  body: string;
  state: string;
  outcome?: string;
  amountIrr?: number;
  reference?: string;
  atUtc: string;
  digest?: string;
  revision: number;
};
type Page = {
  rows: Row[];
  events: Entry[];
  actions: string[];
  page: number;
  total: number;
  pending: number;
  overdue: number;
  finance: number;
  appeals: number;
  waiting: number;
};
type Labels = Record<string, string>;
const categories: Labels = {
  listing: "مغایرت با آگهی",
  damage: "خسارت",
  access: "تحویل اقامتگاه",
  payment: "پرداخت",
  cancellation: "لغو رزرو",
  conduct: "رفتار طرفین",
  other: "سایر",
};
const states: Labels = {
  open: "جدید",
  review: "در حال بررسی",
  guest: "منتظر مسافر",
  host: "منتظر مالک",
  finance: "بررسی مالی",
  resolved: "مختومه",
  appeal: "اعتراض",
};
const priorities: Labels = { normal: "عادی", high: "بالا", urgent: "فوری" };
const roles: Labels = { admin: "مدیر", host: "مالک", guest: "مسافر" };
const actions: Labels = {
  open: "ثبت اختلاف",
  claim: "پذیرش پرونده",
  release: "بازگرداندن به صف",
  message: "ارسال پیام",
  note: "یادداشت داخلی",
  evidence: "ثبت مدرک",
  priority: "تغییر اولویت",
  askGuest: "درخواست پاسخ مسافر",
  askHost: "درخواست پاسخ مالک",
  refer: "ارجاع مالی",
  financialResult: "ثبت نتیجه مالی",
  resolve: "ثبت رأی",
  reopen: "بازگشایی",
  appeal: "ثبت اعتراض",
  propose: "پیشنهاد سازش",
  withdrawProposal: "پس گرفتن پیشنهاد",
  acceptProposal: "پذیرش پیشنهاد",
  declineProposal: "رد پیشنهاد",
};
const decisions = {
  guest: "به نفع مسافر",
  host: "به نفع مالک",
  agreement: "توافق طرفین",
  insufficient: "شواهد ناکافی",
};
const results = { processed: "انجام شد", declined: "رد شد" };
const outcomes: Labels = { ...decisions, ...results, ...priorities };
const bookings: Labels = { confirmed: "تأیید شده", cancelled: "لغو شده", requested: "در انتظار تأیید" };
const options = (items: Labels) =>
  Object.entries(items).map(([v, t]) => (
    <option key={v} value={v}>
      {t}
    </option>
  ));
const stamp = (v: string) =>
  new Date(v.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "short",
    timeStyle: "short",
  });
function State({ state }: { state: string }) {
  return (
    <span
      className={
        "rv-badge " +
        (state === "resolved"
          ? "published"
          : state === "finance"
            ? "rejected"
            : state === "review"
              ? ""
              : "pending")
      }
    >
      {states[state]}
    </span>
  );
}
export default function DisputePanel({ data, read, run, details }: Context & { details: boolean }) {
  const role = data.me.role,
    admin = role === "admin",
    host = role === "host",
    route = "/" + (role === "guest" ? "account" : role) + "/disputes",
    api = admin ? "admin/disputes" : "disputes";
  const params = new URLSearchParams(typeof window === "undefined" ? "" : location.search);
  const booking = params.get("booking") || "";
  const [timeline, view] = useState("all");
  const [query, filter] = useState(booking ? "q=" + encodeURIComponent(booking) : ""),
    [page, move] = useState(1),
    [tick, refresh] = useState(0);
  const [result, set] = useState<Page>(),
    [error, fail] = useState(""),
    [action, choose] = useState(""),
    [success, saved] = useState("");
  const path =
    api +
    "?" +
    (details ? "id=" + encodeURIComponent(params.get("id") || "invalid") : "page=" + page + "&" + query);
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
  }, [data, path, tick]);
  const row = details ? result?.rows[0] : undefined;
  const reservation = data.bookings.find((b) => b.id === row?.bookingId);
  const events = result?.events || [];
  const last = (...types: string[]) =>
    events
      .slice()
      .reverse()
      .find((e) => types.includes(e.action));
  const latest = last(
    "propose",
    "acceptProposal",
    "declineProposal",
    "withdrawProposal",
    "resolve",
    "refer",
  );
  const proposal =
    latest && ["propose", "acceptProposal"].includes(latest.action) ? last("propose") : undefined;
  const proofCount = events.filter((e) => e.action === "evidence" && e.digest && e.role === role).length;
  const currentEvents = events.filter(
    (e) =>
      timeline === "all" ||
      (timeline === "evidence"
        ? e.action === "evidence"
        : timeline === "messages"
          ? [
              "open",
              "message",
              "askHost",
              "askGuest",
              "propose",
              "acceptProposal",
              "declineProposal",
              "withdrawProposal",
            ].includes(e.action)
          : ["resolve", "appeal", "reopen", "refer", "financialResult"].includes(e.action)),
  );
  const metrics = result
    ? ([
        [Scale, "کل پرونده‌ها", result.total],
        [Clock, "در جریان", result.pending],
        [AlarmClock, "مهلت گذشته", result.overdue],
        [Wallet, "ارجاع مالی", result.finance],
        [Undo2, host ? "منتظر پاسخ من" : "اعتراض", host ? result.waiting : result.appeals],
      ] as const)
    : [];
  return (
    <div className="rv dp" dir="rtl">
      <header className="rv-bar">
        <div>
          {admin && <small>مدیریت محتوایی و عملیاتی / اختلاف‌ها</small>}
          <h1>
            {host
              ? details
                ? "پیگیری اختلاف"
                : "پرونده‌های من"
              : details
                ? "جزئیات پرونده"
                : admin
                  ? "مدیریت اختلاف مالک و مسافر"
                  : "پرونده‌های اختلاف"}
          </h1>
        </div>
        <div className="rv-tools">
          {details && <a href={route}>فهرست پرونده‌ها</a>}
          <button
            onClick={() => {
              saved("");
              refresh((t) => t + 1);
            }}
          >
            <RefreshCw />
            به‌روزرسانی
          </button>
          {!admin && !details && (
            <button className="rv-primary" disabled={!data.bookings.length} onClick={() => choose("open")}>
              <Plus />
              ثبت اختلاف
            </button>
          )}
        </div>
      </header>
      {error ? <p role="alert">{error}</p> : !result ? <p role="status">در حال دریافت پرونده‌ها…</p> : null}
      {success && <div role="status">{success}</div>}
      {!details && (
        <>
          {host && (
            <div className="dp-guide">
              <Scale size={28} />
              <div>
                <b>رسیدگی به اختلافات رزرو</b>
                <p>
                  شرح پرونده و پیام‌ها برای هر دو طرف قابل مشاهده است. مدارک خصوصی را جداگانه برای کارشناس
                  ارسال کنید.
                </p>
              </div>
            </div>
          )}
          {result && (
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
          )}
          <section className="rv-box">
            <form
              className="rv-filters"
              onReset={(e) => {
                e.preventDefault();
                for (const item of Array.from(e.currentTarget.elements))
                  if (item instanceof HTMLInputElement || item instanceof HTMLSelectElement)
                    item.value = "";
                filter("");
                move(1);
              }}
              onSubmit={(e) => {
                e.preventDefault();
                const p = new URLSearchParams();
                new FormData(e.currentTarget).forEach((v, k) => {
                  if (String(v).trim()) p.set(k, String(v).trim());
                });
                filter(p.toString());
                move(1);
              }}
            >
              <input
                aria-label="جستجو"
                placeholder="موضوع، اقامتگاه یا شناسه رزرو و پرونده"
                name="q"
                maxLength={140}
                defaultValue={booking}
              />
              {host && (
                <select aria-label="اقامتگاه" name="stayId">
                  <option value="">همه اقامتگاه‌ها</option>
                  {data.stays.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} · {s.city}
                    </option>
                  ))}
                </select>
              )}
              <select name="state" aria-label="وضعیت">
                <option value="">همه وضعیت‌ها</option>
                {options(states)}
              </select>
              <select name="category" aria-label="دسته">
                <option value="">همه دسته‌ها</option>
                {options(categories)}
              </select>
              <select name="priority" aria-label="اولویت">
                <option value="">همه اولویت‌ها</option>
                {options(priorities)}
              </select>
              <select name="scope" aria-label="صف">
                <option value="">همه پرونده‌ها</option>
                <option value="late">مهلت گذشته</option>
                {!admin &&
                  options({
                    mine: "ثبت‌شده توسط من",
                    received: "ثبت‌شده توسط طرف مقابل",
                    active: "در جریان",
                  })}
                {admin && options({ mine: "مسئولیت من", unassigned: "بدون مسئول" })}
              </select>
              {host && (
                <button
                  type="button"
                  className="dp-wait"
                  onClick={(e) => {
                    const f = e.currentTarget.form!;
                    const state = f.elements.namedItem("state") as HTMLSelectElement;
                    state.value = "host";
                    f.requestSubmit();
                  }}
                >
                  منتظر پاسخ من
                </button>
              )}
              <button className="rv-primary" type="submit">
                <Search />
                جستجو
              </button>
              <button type="reset">پاک کردن</button>
            </form>
            {result &&
              (!result.rows.length ? (
                <p>
                  {!admin && !data.bookings.length
                    ? "برای ثبت اختلاف ابتدا باید رزروی داشته باشید."
                    : "پرونده‌ای با این مشخصات پیدا نشد."}
                </p>
              ) : (
                <>
                  <div className="dp-line rv-head">
                    <span>موضوع و اقامتگاه</span>
                    <span>دسته و اولویت</span>
                    <span>وضعیت</span>
                    <span>مهلت رسیدگی</span>
                    <span>{admin ? "مسئول" : "ثبت‌کننده"}</span>
                    <span>پرونده</span>
                  </div>
                  {result.rows.map((r) => (
                    <article key={r.id} className="dp-line">
                      <div>
                        <b>{r.subject}</b>
                        <small>
                          {r.title} · <bdi>{r.id.slice(0, 8)}</bdi>
                          {host && (
                            <small>
                              رزرو <bdi>{r.bookingId.slice(0, 8)}</bdi> · {date(r.arrival)}
                            </small>
                          )}
                        </small>
                      </div>
                      <div>
                        {categories[r.category]}
                        <small className={r.priority === "urgent" ? "dp-late" : ""}>
                          {priorities[r.priority]}
                        </small>
                      </div>
                      <div>
                        <State state={r.state} />
                      </div>
                      <div className={r.overdue ? "dp-late" : ""}>
                        {r.closedUtc ? "بسته شد" : stamp(r.dueUtc)}
                        {r.overdue && <small>مهلت گذشته</small>}
                      </div>
                      <div>{admin ? r.assignee || "بدون مسئول" : roles[r.openedRole]}</div>
                      <a href={route + "/details?id=" + r.id}>
                        جزئیات
                        <ChevronLeft />
                      </a>
                    </article>
                  ))}
                  {result.total > 10 && (
                    <div className="rv-bar">
                      <button disabled={result.page === 1} onClick={() => move(result.page - 1)}>
                        قبلی
                      </button>
                      صفحه {fa(result.page)} از {fa(Math.ceil(result.total / 10))}
                      <button
                        disabled={result.page * 10 >= result.total}
                        onClick={() => move(result.page + 1)}
                      >
                        بعدی
                      </button>
                    </div>
                  )}
                </>
              ))}
          </section>
        </>
      )}
      {details &&
        result &&
        (row ? (
          <>
            <section className="rv-box">
              <div className="rv-bar">
                <h2>{row.subject}</h2>
                <State state={row.state} />
              </div>
              <p>
                {row.title} · {date(row.arrival)} تا {date(row.departure)} · {money(row.totalIrr)} ·{" "}
                {bookings[row.bookingStatus] || row.bookingStatus}
              </p>
              <small>
                شناسه رزرو <bdi>{row.bookingId}</bdi>
                <br />
                شناسه پرونده <bdi>{row.id}</bdi>
              </small>
              <div className="rv-meta">
                <span>
                  {categories[row.category]} · اولویت {priorities[row.priority]}
                </span>
                <span>
                  ثبت {roles[row.openedRole]} · {stamp(row.createdUtc)}
                </span>
                <span className={row.overdue ? "dp-late" : ""}>
                  {row.closedUtc
                    ? "مختومه در " + stamp(row.closedUtc)
                    : (row.overdue ? "مهلت گذشته" : "مهلت رسیدگی") + " · " + stamp(row.dueUtc)}
                </span>
                {admin && (
                  <>
                    <span>مالک · {row.host}</span>
                    <span>مسافر · {row.guest}</span>
                    <span>مسئول · {row.assignee || "تعیین نشده"}</span>
                  </>
                )}
                {row.outcome && <b>نتیجه رسیدگی · {outcomes[row.outcome]}</b>}
              </div>
              {host && (
                <div className="dp-context">
                  <div className="rv-tools">
                    <a href={"/reservations/" + row.bookingId}>جزئیات رزرو</a>
                    {row.bookingStatus === "confirmed" && (
                      <a href={"/host/checkin?booking=" + row.bookingId}>ورود و خروج مسافر</a>
                    )}
                    <a href={route + "?booking=" + row.bookingId}>پرونده‌های همین رزرو</a>
                  </div>
                  {reservation?.enteredUtc && (
                    <small>
                      ورود ثبت‌شده · {stamp(reservation.enteredUtc)}{" "}
                      {reservation.exitedUtc && " · خروج " + stamp(reservation.exitedUtc)}
                    </small>
                  )}
                </div>
              )}
              {row.state === role && (
                <div className="dp-call">
                  <b>کارشناس منتظر پاسخ شماست</b>
                  <p>{last(host ? "askHost" : "askGuest")?.body}</p>
                  <small>
                    برای پاسخ عمومی «ارسال پیام» و برای اطلاعات خصوصی «ثبت مدرک» را انتخاب کنید.
                  </small>
                </div>
              )}
              {row.state === "resolved" && (
                <div className="dp-verdict">
                  <b>دلیل رأی · {outcomes[row.outcome || ""]}</b>
                  <p>{last("resolve")?.body}</p>
                  {!admin && (
                    <small>
                      {result.actions.includes("appeal")
                        ? "می‌توانید یک بار به این رأی اعتراض کنید."
                        : "فرصت اعتراض شما در این پرونده استفاده شده است."}
                    </small>
                  )}
                </div>
              )}
              {proposal && (
                <div className="dp-verdict">
                  <b>
                    {latest?.action === "acceptProposal"
                      ? "پیشنهاد پذیرفته شد · در انتظار تصمیم مدیر"
                      : "پیشنهاد سازش مالک"}
                  </b>
                  <p>{proposal.body}</p>
                  <small>این پیشنهاد به‌تنهایی پرونده را نمی‌بندد و تغییر مالی ایجاد نمی‌کند.</small>
                </div>
              )}
              {row.state === "finance" && (
                <p>
                  در انتظار نتیجه مالی برای {money(row.amountIrr!)}. تأیید تسویه مرتبط تا ثبت نتیجه متوقف
                  است.
                </p>
              )}
              <div className="rv-tools dp-actions">
                {result.actions.map((a, i) => (
                  <button
                    key={a}
                    className={i === 0 ? "rv-primary" : a === "refer" ? "rv-danger" : ""}
                    onClick={() => choose(a)}
                  >
                    {actions[a]}
                  </button>
                ))}
              </div>
            </section>
            <section className="rv-box">
              <div className="rv-bar">
                <h3>
                  <Clock />
                  خط زمانی و گفت‌وگو
                </h3>
                <small>آخرین تغییر · {stamp(row.updatedUtc)}</small>
              </div>
              <div className="rv-tools dp-tabs">
                {Object.entries({
                  all: "همه رویدادها",
                  messages: "مکاتبات",
                  evidence: "مدارک",
                  decisions: "رأی و امور مالی",
                }).map(([v, n]) => (
                  <button key={v} aria-pressed={timeline === v} onClick={() => view(v)}>
                    {n}
                  </button>
                ))}
              </div>
              {timeline === "evidence" && !admin && (
                <p>فقط مدارک خودتان را می‌بینید. {fa(proofCount)} از ۱۰ تصویر ثبت شده است.</p>
              )}
              {!currentEvents.length && <p>رویدادی در این بخش ثبت نشده است.</p>}
              {currentEvents.map((v) => (
                <article key={v.id} className="dp-event">
                  <div className="rv-bar">
                    <b>
                      {actions[v.action]} · {roles[v.role]} {v.actor && <bdi>({v.actor})</bdi>}
                    </b>
                    <small>{stamp(v.atUtc)}</small>
                  </div>
                  {["note", "evidence"].includes(v.action) && (
                    <small>
                      <Lock size={12} /> خصوصی
                    </small>
                  )}
                  <p>{v.body}</p>
                  <div className="rv-tools">
                    <State state={v.state} />
                    {v.outcome && <b>{outcomes[v.outcome]}</b>}
                    {v.amountIrr && money(v.amountIrr)}
                    {v.reference && <span>مرجع مالی · {v.reference}</span>}
                  </div>
                  {v.digest && (
                    <>
                      <Attachment read={read} url={api + "?evidence=" + v.id} />
                      <small dir="ltr">SHA256 {v.digest}</small>
                    </>
                  )}
                </article>
              ))}
            </section>
          </>
        ) : (
          <p>پرونده پیدا نشد.</p>
        ))}
      {action && (
        <Editor
          {...{ data, read, run, row, action, api, booking, route, proofCount, proposal }}
          close={(ok) => {
            choose("");
            if (ok) {
              view("all");
              saved("اقدام با موفقیت ثبت شد.");
              refresh((t) => t + 1);
            }
          }}
        />
      )}
    </div>
  );
}

function Editor({
  read,
  proofCount,
  proposal,
  data,
  run,
  row,
  action,
  api,
  booking,
  route,
  close,
}: Pick<Props, "data" | "run" | "read"> & {
  proofCount: number;
  proposal?: Entry;
  row?: Row;
  action: string;
  api: string;
  booking: string;
  route: string;
  close: (ok: boolean) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [id] = useState(() => row?.id || crypto.randomUUID());
  const [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [image, attach] = useState<string>();
  const [processing, processImage] = useState(false);
  useEffect(() => {
    modal.current?.showModal();
  }, []);
  const opening = action === "open";
  const host = data.me.role === "host";
  const [reservation, selectBooking] = useState(booking),
    [stay, chooseStay] = useState(""),
    [category, chooseCategory] = useState(""),
    [proof, addProof] = useState(false);
  const [existing, show] = useState<Row[]>(),
    [warning, warn] = useState("");
  const optionsForBooking = data.bookings.filter((b) => !stay || b.stayId === stay);
  const target = optionsForBooking.find((b) => b.id === reservation);
  const duplicate = existing?.find((x) => x.category === category);
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let live = true;
    show(undefined);
    warn("");
    if (opening && reservation)
      reader
        .current<Page>(api + "?q=" + encodeURIComponent(reservation))
        .then((v) => {
          if (live) show(v.rows.filter((x) => x.bookingId === reservation));
        })
        .catch((e) => {
          if (live) warn(e.message);
        });
    return () => {
      live = false;
    };
  }, [reservation, api, opening]);
  const deal = ["propose", "withdrawProposal", "acceptProposal", "declineProposal"].includes(action);
  return (
    <dialog
      ref={modal}
      aria-label={actions[action]}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close(false);
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || processing || duplicate) return;
          const { confirm, amount, ...fields } = Object.fromEntries(new FormData(e.currentTarget));
          lock(true);
          fail("");
          try {
            const ok = await run(
              api,
              {
                ...fields,
                id,
                action,
                revision: row?.revision || 0,
                amountIrr: amount ? Number(amount) * 10 : undefined,
                evidence: image,
              },
              "PUT",
              (key) => {
                if (opening) location.assign(route + "/details?id=" + key);
              },
              fail,
            );
            if (ok) close(true);
          } finally {
            lock(false);
          }
        }}
      >
        <h2>{actions[action]}</h2>
        {deal && (
          <div className="dp-verdict">
            {proposal && (
              <>
                <b>متن پیشنهاد مالک</b>
                <p>{proposal.body}</p>
              </>
            )}
            <small>
              این اقدام در خط زمانی مشترک ثبت می‌شود. رأی نهایی با مدیر است و وجهی منتقل نمی‌شود.
            </small>
          </div>
        )}
        {opening ? (
          <>
            {host && (
              <label>
                اقامتگاه
                <select
                  aria-label="انتخاب اقامتگاه برای پرونده"
                  value={stay}
                  onChange={(e) => {
                    chooseStay(e.target.value);
                    selectBooking("");
                    chooseCategory("");
                  }}
                >
                  <option value="">همه اقامتگاه‌ها</option>
                  {data.stays.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} · {s.city}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              رزرو مرتبط
              <select
                required
                name="bookingId"
                value={reservation}
                onChange={(e) => {
                  selectBooking(e.target.value);
                  chooseCategory("");
                }}
              >
                <option value="">رزرو را انتخاب کنید</option>
                {optionsForBooking.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title} · {date(b.arrival)} تا {date(b.departure)} · {b.id.slice(0, 8)}
                  </option>
                ))}
              </select>
            </label>
            {target && (
              <small>
                {bookings[target.status]} · {fa(target.guests)} نفر · {money(target.totalIrr)}
              </small>
            )}
            <label>
              دسته اختلاف
              <select
                name="category"
                value={category}
                onChange={(e) => chooseCategory(e.target.value)}
                required
              >
                <option value="">انتخاب کنید</option>
                {options(categories)}
              </select>
            </label>
            {warning && <small>{warning}</small>}
            {duplicate && (
              <div className="dp-call">
                <b>برای این دسته پرونده دارید.</b>
                <a href={route + "/details?id=" + duplicate.id}>
                  پیگیری پرونده موجود · {duplicate.subject}
                </a>
              </div>
            )}
            <small>
              برای هر رزرو در هر دسته یک پرونده مشترک دارید. ادامه پیگیری را در همان پرونده ثبت کنید.
            </small>
            <label>
              موضوع
              <input name="subject" required minLength={3} maxLength={140} />
            </label>
          </>
        ) : (
          <b>{row?.subject}</b>
        )}
        {action === "priority" && (
          <label>
            اولویت جدید
            <select name="priority" defaultValue={row?.priority}>
              {options(priorities)}
            </select>
            عادی ۲۴ ساعت، بالا ۱۲ ساعت، فوری ۴ ساعت
          </label>
        )}
        {action === "claim" && row?.assignee && <p>مسئولیت از {row.assignee} به شما منتقل می‌شود.</p>}
        {action === "appeal" && <p>هر طرف فقط یک بار می‌تواند به رأی پرونده اعتراض کند.</p>}
        {action === "refer" && (
          <label>
            مبلغ ارجاع به تومان
            <input name="amount" type="number" min={1} max={Math.floor(row!.totalIrr / 10)} required />
            حداکثر {money(row!.totalIrr)}. تأیید تسویه مرتبط تا ثبت نتیجه متوقف می‌شود. هیچ انتقال وجهی
            انجام نمی‌شود.
          </label>
        )}
        {(action === "resolve" || action === "financialResult") && (
          <label>
            نتیجه
            <select required name="outcome">
              <option value="">انتخاب کنید</option>
              {options(action === "resolve" ? decisions : results)}
            </select>
          </label>
        )}
        {action === "financialResult" && (
          <label>
            مرجع پیگیری مالی (ویژه مدیران)
            <input required name="reference" minLength={3} maxLength={100} />
            با ثبت نتیجه، مانع این پرونده برای تأیید تسویه رفع می‌شود.
          </label>
        )}
        {opening && host && (
          <label className="rv-check">
            <input
              type="checkbox"
              checked={proof}
              disabled={processing || busy}
              onChange={(e) => {
                addProof(e.target.checked);
                attach(undefined);
                fail("");
              }}
            />
            افزودن مدرک خصوصی برای کارشناس
          </label>
        )}
        {opening && proof && (
          <label className="dp-private">
            <Lock size={15} /> توضیح خصوصی مدرک
            <textarea name="evidenceText" required minLength={5} maxLength={1000} />
            <small>این توضیح و تصویر فقط به شما و کارشناسان مجاز نمایش داده می‌شوند.</small>
          </label>
        )}
        {action === "evidence" && <small>تعداد تصاویر ثبت‌شده شما · {fa(proofCount)} از ۱۰</small>}
        {((opening && proof) || (action === "evidence" && proofCount < 10)) && (
          <label>
            تصویر اختیاری · JPG یا PNG تا ۱۰ مگابایت
            <input
              type="file"
              accept="image/jpeg,image/png"
              disabled={processing || busy}
              onChange={async (e) => {
                const input = e.currentTarget,
                  file = input.files?.[0];
                attach(undefined);
                fail("");
                if (!file) return;
                processImage(true);
                try {
                  attach(await jpeg(file));
                } catch (err) {
                  input.value = "";
                  fail((err as Error).message);
                } finally {
                  processImage(false);
                }
              }}
            />
            {image && <img alt="پیش‌نمایش مدرک" src={"data:image/jpeg;base64," + image} />}تصویر فشرده
            می‌شود. پیش از ثبت، خوانایی آن را بررسی کنید.
          </label>
        )}
        <label>
          {opening
            ? "شرح مشترک اختلاف"
            : action === "propose"
              ? "راه‌حل پیشنهادی برای مسافر"
              : action === "message"
                ? "متن پیام"
                : action === "resolve"
                  ? "دلایل رأی"
                  : "شرح و دلیل"}
          <textarea
            name="body"
            minLength={5}
            required
            maxLength={["open", "note", "message", "evidence"].includes(action) ? 2000 : 500}
          />
        </label>
        <small>
          {action === "note"
            ? "فقط مدیران مجاز به این یادداشت دسترسی دارند."
            : action === "evidence"
              ? "متن و تصویر فقط برای شما و مدیران مجاز قابل مشاهده است."
              : "متن را مالک و مسافر هر دو می‌بینند. اطلاعات خصوصی وارد نکنید."}
        </small>
        <label className="rv-check">
          <input name="confirm" required type="checkbox" />
          ثبت این اقدام را تأیید می‌کنم
        </label>
        {error && <div role="alert">{error}</div>}
        <div className="rv-tools">
          <button
            className="rv-primary"
            disabled={
              busy || processing || !!duplicate || (opening && !!reservation && !existing && !warning)
            }
            type="submit"
          >
            تأیید و ثبت
          </button>
          <button type="button" disabled={busy} onClick={() => close(false)}>
            انصراف
          </button>
        </div>
      </form>
    </dialog>
  );
}
