"use client";
import {matchesList} from "../Shared/stays";
import { useEffect, useRef, useState } from "react";
import {
  Inbox,
  AlarmClock,
  Clock,
  CheckCircle,
  MessageSquare,
  RefreshCw,
  Plus,
  ChevronLeft,
  Lock,
  Paperclip,
  UserRound,
} from "lucide-react";
import { fa, type Ticket } from "../Shared/stays";
import type { Props } from "./ui";
import Appeals from "./Appeals";
import { Attachment, jpeg } from "./SupportImage";
import "./review-panel.css";
import "./dispute-panel.css";
import "./tickets.css";

type Context = Pick<Props, "data" | "read" | "run">;
type Item = {
  id: string;
  action: string;
  body: string;
  sender?: string;
  detail?: string;
  sentUtc: string;
  hasAttachment: boolean;
};
type Thread = { ticket: Ticket; entries: Item[]; actions: string[] };
type Labels = Record<string, string>;
const states: Labels = {
  open: "جدید",
  active: "در حال رسیدگی",
  waiting: "منتظر کاربر",
  closed: "بسته شده",
};
const departments: Labels = {
  support: "پشتیبانی عمومی",
  booking: "رزرو و لغو",
  finance: "امور مالی",
  technical: "مشکلات فنی",
  listing: "اقامتگاه‌ها",
};
const priorities: Labels = { normal: "عادی", high: "بالا", urgent: "فوری" };
const labels: Labels = {
  open: "ثبت تیکت",
  claim: "پذیرش تیکت",
  follow: "ارسال پیام",
  reply: "پاسخ به کاربر",
  priority: "تغییر اولویت",
  note: "یادداشت داخلی",
  transfer: "ارجاع تیکت",
  close: "بستن تیکت",
  reopen: "بازگشایی تیکت",
};
const privateAction = (action: string) => ["note", "transfer", "priority", "claim"].includes(action);
const options = (map: Labels, omit?: string) =>
  Object.entries(map)
    .filter(([k]) => k !== omit)
    .map(([v, l]) => (
      <option key={v} value={v}>
        {l}
      </option>
    ));
const instant = (s: string) => new Date(s.replace(/Z?$/, "Z"));
const stamp = (s: string) =>
  instant(s).toLocaleString("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "short", timeStyle: "short" });
const title = (t: Ticket) => t.subject || t.message.slice(0, 90);
const badge = (t: Ticket) => (
  <span
    className={"rv-badge " + (t.state === "closed" ? "published" : t.state === "open" ? "pending" : "")}
  >
    {states[t.state]}
  </span>
);
const late = (t: Ticket, now: number) => !!t.dueUtc && instant(t.dueUtc).getTime() < now;
function Deadline({ t, now }: { t: Ticket; now: number }) {
  if (!t.dueUtc) return <span>{t.closedUtc ? "بسته در " + stamp(t.closedUtc) : "منتظر پاسخ کاربر"}</span>;
  const mins = Math.ceil(Math.abs(instant(t.dueUtc).getTime() - now) / 60000);
  return (
    <div className={late(t, now) ? "dp-late" : ""}>
      {stamp(t.dueUtc)}
      <small>
        {mins >= 60 ? fa(Math.floor(mins / 60)) + " ساعت و " : ""}
        {fa(mins % 60)} دقیقه {late(t, now) ? "تأخیر" : "مانده"}
      </small>
    </div>
  );
}

export default function TicketPanel({ data, read, run, ticketId }: Context & { ticketId?: string }) {
  const admin = data.me.role === "admin",
    base = admin ? "/admin/support/" : "/support/";
  const [now, time] = useState(Date.now),
    [thread, set] = useState<Thread>(),
    [error, fail] = useState(""),
    [action, choose] = useState(""),
    [tick, retry] = useState(0);
  const [q, search] = useState(""),
    [state, status] = useState(""),
    [department, dept] = useState(""),
    [priority, rank] = useState(""),
    [scope, filter] = useState(""),
    [page, move] = useState(1);
  const [tab, view] = useState("all");
  useEffect(() => {
    const timer = setInterval(() => time(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!ticketId) return;
    let live = true;
    fail("");
    set(undefined);
    read<Thread>("tickets/" + encodeURIComponent(ticketId)).then(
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
  }, [ticketId, data, tick]);
  const person = (t: Ticket) => data.people.find((p) => p.id === t.sender);
  const rows = data.tickets
    .filter(
      (t) =>
        (!state || state === t.state) &&
        (!priority || priority === t.priority) &&
        (!department || department === t.department) &&
        (!scope ||
          (scope === "late"
            ? late(t, now)
            : scope === "mine"
              ? t.assigneeId === data.me.id
              : !t.assigneeId && t.state !== "closed")) &&
        (!q.trim() ||
          matchesList(q,t.id,title(t),t.sender,person(t)?.name,t.message,t.reply)),
    )
    .sort((a, b) => (a.dueUtc || "z").localeCompare(b.dueUtc || "z"));
  const stats = [
    [Inbox, "همه تیکت‌ها", rows.length],
    [Clock, "نیازمند پاسخ", rows.filter((t) => t.dueUtc).length],
    [AlarmClock, "مهلت گذشته", rows.filter((t) => late(t, now)).length],
    [MessageSquare, "منتظر کاربر", rows.filter((t) => t.state === "waiting").length],
    [CheckCircle, "بسته شده", rows.filter((t) => t.state === "closed").length],
  ] as const;
  const t = thread?.ticket;
  const visible = thread?.entries.filter(
    (m) =>
      tab === "all" ||
      (tab === "files"
        ? m.hasAttachment
        : tab === "private"
          ? privateAction(m.action)
          : !privateAction(m.action)),
  );
  const reset = () => {
    search("");
    status("");
    dept("");
    rank("");
    filter("");
    move(1);
  };
  return (
    <div className="rv dp tk" dir="rtl">
      <header className="rv-bar">
        <div>
          {admin && <small>مدیریت محتوایی و عملیاتی / پشتیبانی</small>}
          <h1>{ticketId ? "جزئیات تیکت" : admin ? "مدیریت تیکت‌های پشتیبانی" : "تیکت‌های من"}</h1>
        </div>
        <div className="rv-tools">
          {!ticketId && admin && data.me.permissions?.includes("disputes.read") && (
            <a href="/admin/disputes">اختلاف مالک و مسافر</a>
          )}
          {ticketId ? (
            <a href="/support">فهرست تیکت‌ها</a>
          ) : (
            !admin && (
              <button className="rv-primary" onClick={() => choose("open")}>
                <Plus />
                ثبت تیکت
              </button>
            )
          )}
          <button onClick={() => (ticketId ? retry(tick + 1) : location.reload())}>
            <RefreshCw />
            به‌روزرسانی
          </button>
        </div>
      </header>
      {!ticketId ? (
        <>
          {!admin && <Appeals {...{ data, read, run }} />}
          <div className="rv-stats">
            {stats.map(([Icon, label, count]) => (
              <div key={label}>
                <span>
                  <Icon />
                  {label}
                </span>
                <b>{fa(count)}</b>
              </div>
            ))}
          </div>
          <section className="rv-box">
            <div className="rv-filters" onChange={() => move(1)}>
              <input
                aria-label="جستجوی تیکت"
                type="search"
                placeholder="جستجوی موضوع، کاربر یا شناسه"
                value={q}
                onChange={(e) => search(e.target.value)}
              />
              <select aria-label="وضعیت" value={state} onChange={(e) => status(e.target.value)}>
                <option value="">همه وضعیت‌ها</option>
                {options(states)}
              </select>
              <select aria-label="بخش" value={department} onChange={(e) => dept(e.target.value)}>
                <option value="">همه بخش‌ها</option>
                {options(departments)}
              </select>
              <select aria-label="اولویت" value={priority} onChange={(e) => rank(e.target.value)}>
                <option value="">همه اولویت‌ها</option>
                {options(priorities)}
              </select>
              <select aria-label="صف" value={scope} onChange={(e) => filter(e.target.value)}>
                <option value="">همه تیکت‌ها</option>
                <option value="late">مهلت گذشته</option>
                {admin && options({ mine: "تیکت‌های من", free: "بدون مسئول" })}
              </select>
              <button onClick={reset}>پاک کردن</button>
            </div>
            <div className="dp-line rv-head">
              <span>موضوع و شناسه</span>
              <span>{admin ? "درخواست‌کننده" : "زمان ثبت"}</span>
              <span>بخش و اولویت</span>
              <span>مهلت پاسخ</span>
              <span>وضعیت</span>
              <span>پیگیری</span>
            </div>
            {rows.slice((page - 1) * 10, page * 10).map((r) => (
              <article key={r.id} className="dp-line">
                <div>
                  <b>{title(r)}</b>
                  <small>
                    <bdi>{r.id.slice(0, 8)}</bdi>
                    {admin && " · " + (r.assigneeId || "بدون مسئول")}
                  </small>
                </div>
                <div>{admin ? person(r)?.name || r.sender : stamp(r.createdUtc)}</div>
                <div>
                  {departments[r.department]}
                  <small className={r.priority !== "normal" ? "dp-late" : ""}>
                    {priorities[r.priority]}
                  </small>
                </div>
                <Deadline t={r} now={now} />
                <div>{badge(r)}</div>
                <a href={base + r.id}>
                  جزئیات
                  <ChevronLeft />
                </a>
              </article>
            ))}
            {!rows.length && <p>تیکتی برای نمایش وجود ندارد.</p>}
            {rows.length > 10 && (
              <div className="rv-bar">
                <button disabled={page === 1} onClick={() => move(page - 1)}>
                  قبلی
                </button>
                صفحه {fa(page)} از {fa(Math.ceil(rows.length / 10))}
                <button disabled={page * 10 >= rows.length} onClick={() => move(page + 1)}>
                  بعدی
                </button>
              </div>
            )}
          </section>
        </>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : !thread || !t ? (
        <p role="status">دریافت اطلاعات تیکت…</p>
      ) : (
        <>
          <section className="rv-box">
            <div className="rv-bar">
              <h2>{title(t)}</h2>
              {badge(t)}
            </div>
            <p>
              <small>
                شناسه تیکت <bdi>{t.id}</bdi> · ثبت {stamp(t.createdUtc)}
              </small>
            </p>
            <div className="rv-tools">
              {thread.actions.map((v, i) => (
                <button
                  key={v}
                  className={i === 0 ? "rv-primary" : v === "close" ? "rv-danger" : ""}
                  onClick={() => choose(v)}
                >
                  {labels[v]}
                </button>
              ))}
            </div>
          </section>
          <div className="tk-grid">
            <section className="rv-box tk-info">
              <h3>
                <UserRound />
                مشخصات تیکت
              </h3>
              <dl>
                {admin && (
                  <>
                    <dt>درخواست‌کننده</dt>
                    <dd>
                      {person(t)?.name || t.sender} · {person(t)?.role === "host" ? "مالک" : "مسافر"}
                      <small>{t.sender}</small>
                    </dd>
                    <dt>مسئول رسیدگی</dt>
                    <dd>{t.assigneeId || "تعیین نشده"}</dd>
                  </>
                )}
                <dt>واحد رسیدگی</dt>
                <dd>{departments[t.department]}</dd>
                <dt>اولویت و مهلت پاسخ</dt>
                <dd>
                  {priorities[t.priority]} ·{" "}
                  {fa(t.priority === "urgent" ? 2 : t.priority === "high" ? 8 : 24)} ساعت
                </dd>
                <dt>وضعیت مهلت پاسخ</dt>
                <dd>
                  <Deadline t={t} now={now} />
                </dd>
                <dt>آخرین تغییر</dt>
                <dd>{stamp(t.updatedUtc || t.createdUtc)}</dd>
              </dl>
              {admin && data.me.permissions?.includes("users.read") && (
                <a href={"/users/" + encodeURIComponent(t.sender)}>
                  پروفایل کاربر
                  <ChevronLeft />
                </a>
              )}
            </section>
            <section className="rv-box">
              <div className="rv-bar">
                <h3>
                  <MessageSquare />
                  گفت‌وگو و سوابق
                </h3>
                <small>{fa(thread.entries.length)} رویداد</small>
              </div>
              <div className="rv-tools dp-actions">
                {Object.entries({
                  all: "همه",
                  public: "گفت‌وگو",
                  files: "پیوست‌ها",
                  ...(admin ? { private: "سوابق داخلی" } : {}),
                }).map(([k, l]) => (
                  <button
                    key={k}
                    aria-pressed={tab === k}
                    className={tab === k ? "rv-primary" : ""}
                    onClick={() => view(k)}
                  >
                    {l}
                  </button>
                ))}
              </div>
              {!visible?.length && <p>موردی در این بخش ثبت نشده است.</p>}
              {visible?.map((m) => (
                <article
                  className={
                    "tk-message " +
                    (privateAction(m.action) ? "tk-private" : m.action === "reply" ? "tk-answer" : "")
                  }
                  key={m.id}
                >
                  <div className="rv-bar">
                    <b>
                      {privateAction(m.action) && <Lock size={14} />} {labels[m.action]}{" "}
                      {m.detail &&
                        m.detail !== "legacy" &&
                        " · " + (departments[m.detail] || priorities[m.detail])}
                    </b>
                    <small>
                      {m.detail === "legacy"
                        ? "پاسخ پیشین · تاریخ نامشخص"
                        : (m.sender ? m.sender + " · " : "") + stamp(m.sentUtc)}
                    </small>
                  </div>
                  <p>{m.body}</p>
                  {m.hasAttachment && (
                    <Attachment read={read} url={"tickets/" + t.id + "?attachment=" + m.id} />
                  )}
                </article>
              ))}
            </section>
          </div>
        </>
      )}
      {action && (
        <Editor
          {...{ action, run, t }}
          close={(ok) => {
            choose("");
            if (ok) view("all");
          }}
        />
      )}
    </div>
  );
}

function Editor({
  action,
  t,
  run,
  close,
}: {
  action: string;
  t?: Ticket;
  run: Props["run"];
  close: (ok: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [image, attach] = useState<string>();
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const chat = ["open", "reply", "follow", "note"].includes(action);
  return (
    <dialog
      ref={ref}
      aria-label={labels[action]}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close(false);
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const { confirm, ...fields } = Object.fromEntries(new FormData(e.currentTarget));
          fail("");
          lock(true);
          try {
            const ok = await run(
              t ? "tickets/" + t.id : "tickets",
              { ...fields, action, revision: t?.revision, attachment: image },
              "POST",
              (id) => {
                if (!t) location.assign("/support/" + id);
              },
              fail,
            );
            if (ok) close(true);
          } finally {
            lock(false);
          }
        }}
      >
        <h2>{labels[action]}</h2>
        {t ? (
          <b>{title(t)}</b>
        ) : (
          <label>
            موضوع
            <input name="subject" required minLength={3} maxLength={140} />
          </label>
        )}
        {action === "claim" && t?.assigneeId && <span>مسئولیت از {t.assigneeId} به شما منتقل می‌شود.</span>}
        {["transfer", "open"].includes(action) && (
          <label>
            واحد رسیدگی
            <select name="department" required>
              <option value="">انتخاب بخش</option>
              {options(departments, t?.department)}
            </select>
          </label>
        )}
        {action === "transfer" && (
          <small>تیکت بدون مسئول به صف واحد مقصد می‌رود. مهلت فعال حفظ می‌شود.</small>
        )}
        {action === "priority" && (
          <label>
            اولویت جدید
            <select required name="priority">
              <option value="">انتخاب اولویت</option>
              {options(priorities, t?.priority)}
            </select>
            عادی ۲۴ ساعت، بالا ۸ ساعت، فوری ۲ ساعت از شروع مهلت پاسخ
          </label>
        )}
        <label>
          {chat ? "متن پیام" : "دلیل اقدام"}
          <textarea name="text" required minLength={3} maxLength={chat ? 2000 : 500} />
        </label>
        {chat && (
          <label>
            <Paperclip size={15} /> پیوست اختیاری · JPG یا PNG تا ۱۰ مگابایت
            <input
              type="file"
              accept="image/jpeg,image/png"
              disabled={busy}
              onChange={async (e) => {
                const input = e.currentTarget,
                  file = input.files?.[0];
                attach(undefined);
                fail("");
                if (!file) return;
                lock(true);
                try {
                  attach(await jpeg(file));
                } catch (err) {
                  input.value = "";
                  fail((err as Error).message);
                } finally {
                  lock(false);
                }
              }}
            />
            {image && (
              <>
                <img src={"data:image/jpeg;base64," + image} alt="پیش‌نمایش پیوست" />
                خوانایی نسخه فشرده را بررسی کنید.
              </>
            )}
          </label>
        )}
        <small>
          {privateAction(action)
            ? "متن و پیوست فقط برای مدیران مجاز قابل مشاهده است."
            : "متن برای درخواست‌کننده و پشتیبانی قابل مشاهده است."}
        </small>
        <label className="rv-check">
          <input type="checkbox" name="confirm" required />
          ثبت این اقدام را تأیید می‌کنم
        </label>
        {error && <div role="alert">{error}</div>}
        <div className="rv-tools">
          <button className="rv-primary" disabled={busy} type="submit">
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
