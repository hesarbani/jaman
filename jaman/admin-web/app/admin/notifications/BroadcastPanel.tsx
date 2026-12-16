"use client";
import {matchesList} from "../../../../../Shared/stays";
import { useEffect, useRef, useState } from "react";
import {
  Bell,
  Clock,
  CheckCheck,
  FilePenLine,
  Send,
  History,
  ChevronLeft,
  Plus,
  RefreshCw,
  Megaphone,
  Users,
} from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { fa } from "../../../../../Shared/stays";
import "../../../../../Web/review-panel.css";
import "../../../../../Web/dispute-panel.css";
import "./broadcast.css";

type Labels = Record<string, string>;
const audiences: Labels = {
  all: "همه مالکان و مسافران",
  guest: "همه مسافران",
  host: "همه مالکان",
  booked: "مسافران دارای رزرو تأییدشده",
  listed: "مالکان دارای اقامتگاه منتشرشده",
};
const templates: Labels = {
  "general.v1": "اطلاعیه عمومی",
  "service.v1": "اطلاعیه خدمات",
  "offer.v1": "پیشنهاد و تخفیف",
};
const defaults: Record<string, [string, string]> = {
  "general.v1": ["", ""],
  "service.v1": [
    "به‌روزرسانی خدمات جامان",
    "در زمان به‌روزرسانی ممکن است بخشی از خدمات موقتاً در دسترس نباشد.",
  ],
  "offer.v1": ["پیشنهاد ویژه جامان", "برای مشاهده شرایط پیشنهادهای تازه، به بخش اقامتگاه‌ها سر بزنید."],
};
const states: Labels = {
  draft: "پیش‌نویس",
  scheduled: "زمان‌بندی شده",
  sent: "ارسال پایان یافته",
  cancelled: "لغو شده",
};
const actions: Labels = {
  draft: "ذخیره پیش‌نویس",
  schedule: "تأیید زمان‌بندی",
  dispatch: "اجرای زمان‌بندی",
  send: "ارسال گروهی",
  cancel: "لغو اعلان",
};
const options = (items: Labels) =>
  Object.entries(items).map(([v, t]) => (
    <option key={v} value={v}>
      {t}
    </option>
  ));
type Message = {
  id: string;
  title: string;
  body: string;
  audience: string;
  template: string;
  state: string;
  scheduledUtc?: string;
  sentUtc?: string;
  updatedUtc: string;
  actorId: string;
  revision: number;
};
type Row = { message: Message; targeted: number; delivered: number; read: number };
type Page = {
  rows: Row[];
  eligible?: number;
  fingerprint?: string;
  history: { action: string; actorId: string; reason: string; atUtc: string; revision: number }[];
};
const route = "/admin/notifications",
  detail = route + "/details",
  api = "admin/notifications";
const utc = (v: string) => new Date(v.replace(/Z?$/, "Z"));
const stamp = (v: string) =>
  utc(v).toLocaleString("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "short", timeStyle: "short" });
const local = (v?: string) => (v ? new Date(+utc(v) + 12600000).toISOString().slice(0, 16) : "");
function State({ m }: { m: Message }) {
  return (
    <span
      className={
        "rv-badge " +
        (m.state === "sent"
          ? "published"
          : m.state === "scheduled"
            ? "pending"
            : m.state === "cancelled"
              ? "rejected"
              : "")
      }
    >
      {states[m.state]}
    </span>
  );
}
function Preview({ title, body }: { title: string; body: string }) {
  return (
    <section className="rv-box bc-preview">
      <h3>
        <Bell />
        پیش‌نمایش صندوق اعلان
      </h3>
      <div className="bc-sample">
        <small>جامان · اکنون</small>
        <h2>{title || "عنوان اعلان"}</h2>
        <p>{body || "متن پیام در این قسمت نمایش داده می‌شود."}</p>
      </div>
    </section>
  );
}
export default function BroadcastPanel({
  data,
  read,
  run,
  details,
}: Pick<Props, "data" | "read" | "run"> & { details: boolean }) {
  const id = details ? new URLSearchParams(location.search).get("id") : null;
  const canEdit = data.me.permissions?.includes("notifications.manage"),
    canSend = data.me.permissions?.includes("notifications.send");
  const [result, set] = useState<Page>(),
    [error, fail] = useState(""),
    [tick, retry] = useState(0),
    [action, choose] = useState(""),
    [editing, edit] = useState(false);
  const [q, search] = useState(""),
    [state, filter] = useState(""),
    [audience, group] = useState(""),
    [page, move] = useState(1);
  useEffect(() => {
    let live = true;
    fail("");
    if (details && !id) return;
    read<Page>(api + (id ? "?id=" + encodeURIComponent(id) : "")).then(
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
  }, [id, details, tick]);
  const all = result?.rows ?? [],
    row = id ? all[0] : undefined,
    m = row?.message;
  useEffect(() => {
    if (m?.state !== "scheduled" || action) return;
    const timer = setInterval(() => retry((t) => t + 1), 15000);
    return () => clearInterval(timer);
  }, [m?.state, action]);
  const rows = all.filter(
    ({ message: x }) =>
      (!state || state === x.state) &&
      (!audience || x.audience === audience) &&
      matchesList(q,x.id,x.title,x.actorId,x.body),
  );
  const stats = [
    [Megaphone, "همه اعلان‌ها", all.length],
    [FilePenLine, "پیش‌نویس", all.filter((r) => r.message.state === "draft").length],
    [Clock, "زمان‌بندی شده", all.filter((r) => r.message.state === "scheduled").length],
    [Send, "تحویل به صندوق", all.reduce((a, r) => a + r.delivered, 0)],
    [CheckCheck, "خوانده‌شده", all.reduce((a, r) => a + r.read, 0)],
  ] as const;
  return (
    <div dir="rtl" className="rv dp bc">
      <header className="rv-bar">
        <div>
          <small>مدیریت محتوایی و عملیاتی / اعلان‌ها</small>
          <h1>{details ? (id ? "جزئیات و گزارش اعلان" : "ساخت اعلان گروهی") : "ارسال اعلان گروهی"}</h1>
        </div>
        <div className="rv-tools">
          {details ? (
            <a href={route}>فهرست اعلان‌ها</a>
          ) : (
            canEdit && (
              <a href={detail} className="rv-primary">
                <Plus />
                اعلان جدید
              </a>
            )
          )}
          {(!details || (id && !editing)) && (
            <button onClick={() => retry(tick + 1)}>
              <RefreshCw />
              به‌روزرسانی
            </button>
          )}
        </div>
      </header>
      {error ? (
        <p role="alert">{error}</p>
      ) : details && !id ? (
        canEdit ? (
          <Editor run={run} />
        ) : (
          <p>مجوز ایجاد اعلان ندارید.</p>
        )
      ) : !result ? (
        <p role="status">دریافت اعلان‌ها…</p>
      ) : !details ? (
        <>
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
                type="search"
                aria-label="جستجوی اعلان"
                placeholder="عنوان، متن، مدیر یا شناسه"
                value={q}
                onChange={(e) => search(e.target.value)}
              />
              <select aria-label="وضعیت" value={state} onChange={(e) => filter(e.target.value)}>
                <option value="">همه وضعیت‌ها</option>
                {options(states)}
              </select>
              <select aria-label="گروه" value={audience} onChange={(e) => group(e.target.value)}>
                <option value="">همه گروه‌ها</option>
                {options(audiences)}
              </select>
              <button
                onClick={() => {
                  search("");
                  filter("");
                  group("");
                  move(1);
                }}
              >
                پاک کردن
              </button>
            </div>
            <div className="dp-line rv-head">
              <span>عنوان و قالب</span>
              <span>مخاطبان</span>
              <span>وضعیت</span>
              <span>زمان</span>
              <span>تحویل / خوانده</span>
              <span>گزارش</span>
            </div>
            {rows.slice((page - 1) * 10, page * 10).map(({ message: x, delivered, read, targeted }) => (
              <article className="dp-line" key={x.id}>
                <div>
                  <b>{x.title}</b>
                  <small>
                    {templates[x.template]} · {x.actorId}
                  </small>
                </div>
                <div>
                  {audiences[x.audience]}
                  {targeted > 0 && <small>{fa(targeted)} حساب</small>}
                </div>
                <div>
                  <State m={x} />
                </div>
                <div>
                  {stamp(x.sentUtc || (x.state === "scheduled" ? x.scheduledUtc! : x.updatedUtc))}
                  <small>
                    {x.sentUtc ? "ارسال" : x.state === "scheduled" ? "برنامه ارسال" : "آخرین تغییر"}
                  </small>
                </div>
                <span>{x.state === "sent" ? fa(delivered) + " / " + fa(read) : "—"}</span>
                <a href={detail + "?id=" + x.id}>
                  جزئیات
                  <ChevronLeft />
                </a>
              </article>
            ))}
            {!rows.length && (
              <div className="bc-empty">
                <Bell size={34} />
                <h3>{all.length ? "نتیجه‌ای پیدا نشد" : "هنوز اعلانی ساخته نشده است"}</h3>
                <p>پیش از ارسال، متن و تعداد مخاطبان را بررسی کنید.</p>
                {canEdit && !all.length && <a href={detail}>ساخت پیش‌نویس</a>}
              </div>
            )}
            {rows.length > 10 && (
              <div className="rv-bar">
                <button disabled={page <= 1} onClick={() => move(page - 1)}>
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
      ) : m && row && editing ? (
        <Editor run={run} message={m} cancel={() => edit(false)} />
      ) : m && row ? (
        <>
          <section className="rv-box">
            <div className="rv-bar">
              <h2>{m.title}</h2>
              <State m={m} />
            </div>
            <p>
              <small>
                شناسه <bdi>{m.id}</bdi> · نسخه {fa(m.revision)} · {stamp(m.updatedUtc)}
              </small>
            </p>
            <div className="rv-tools">
              {m.state === "draft" && canEdit && (
                <button onClick={() => edit(true)}>ویرایش پیش‌نویس</button>
              )}
              {canSend && m.state === "draft" && (
                <button
                  className="rv-primary"
                  disabled={!result.eligible}
                  onClick={() => choose(m.scheduledUtc ? "schedule" : "send")}
                >
                  <Send />
                  {m.scheduledUtc ? "تأیید زمان‌بندی" : "ارسال گروهی"}
                </button>
              )}
              {canSend && ["draft", "scheduled"].includes(m.state) && (
                <button className="rv-danger" onClick={() => choose("cancel")}>
                  لغو اعلان
                </button>
              )}
            </div>
          </section>
          <div className="bc-grid">
            <section className="rv-box">
              <h3>
                <Users />
                مخاطبان و زمان ارسال
              </h3>
              <div className="rv-meta">
                <span>کانال · صندوق داخل جامان</span>
                <span>{templates[m.template]} · نسخه ۱</span>
                <span>{audiences[m.audience]}</span>
                <span>
                  {m.scheduledUtc
                    ? "زمان برنامه‌ریزی · " + stamp(m.scheduledUtc)
                    : "ارسال فوری پس از تأیید"}
                </span>
              </div>
              {m.state === "draft" ? (
                <>
                  <p className="bc-count">{fa(result.eligible ?? 0)} گیرنده واجد شرایط</p>
                  <small>
                    فقط حساب‌های فعال محاسبه می‌شوند.{" "}
                    {m.template === "offer.v1" && "پیشنهادها فقط به اعضای مایل به دریافت تبلیغات می‌رسند."}{" "}
                    تغییر مخاطبان به پیش‌نمایش تازه نیاز دارد.
                  </small>
                </>
              ) : (
                <>
                  <p>مخاطبان تأییدشده · {fa(row.targeted)}</p>
                  {m.state === "sent" && (
                    <>
                      <p>پایان ارسال · {stamp(m.sentUtc!)}</p>
                      <div className="rv-meta">
                        <span>تحویل به صندوق · {fa(row.delivered)}</span>
                        <span>خوانده‌شده · {fa(row.read)}</span>
                        <span>خوانده‌نشده · {fa(row.delivered - row.read)}</span>
                        <span>فاقد شرایط در زمان ارسال · {fa(row.targeted - row.delivered)}</span>
                      </div>
                      <p>
                        نرخ خوانده شدن ·{" "}
                        {row.delivered ? fa(Math.round((100 * row.read) / row.delivered)) + "٪" : "—"}
                      </p>
                      <small>فقط علامت‌گذاری توسط کاربر به عنوان خوانده‌شده ثبت می‌شود.</small>
                    </>
                  )}
                  {m.state === "scheduled" && (
                    <p>مخاطبان در زمان ارسال دوباره بررسی می‌شوند. حساب تازه‌ای به فهرست اضافه نمی‌شود.</p>
                  )}
                </>
              )}
            </section>
            <Preview title={m.title} body={m.body} />
          </div>
          <section className="rv-box">
            <h3>
              <History />
              تاریخچه اقدامات
            </h3>
            {result.history.map((h) => (
              <div key={h.revision} className="rv-post">
                <div className="rv-bar">
                  <b>
                    {actions[h.action.split(".")[1]]} · {h.actorId}
                  </b>
                  <small>{stamp(h.atUtc)}</small>
                </div>
                <p>{h.reason}</p>
              </div>
            ))}
          </section>
          {action && (
            <Confirm
              {...{ run, action }}
              count={result.eligible ?? row.targeted}
              payload={{ id, revision: m.revision, fingerprint: result.fingerprint }}
              close={() => choose("")}
            />
          )}
        </>
      ) : null}
    </div>
  );
}

function Editor({
  message: m,
  run,
  cancel,
}: {
  message?: Message;
  run: Props["run"];
  cancel?: () => void;
}) {
  const [id] = useState(() => m?.id ?? crypto.randomUUID());
  const [title, name] = useState(m?.title ?? ""),
    [body, write] = useState(m?.body ?? ""),
    [audience, group] = useState(m?.audience ?? ""),
    [template, select] = useState(m?.template ?? "general.v1");
  const [scheduled, plan] = useState(!!m?.scheduledUtc),
    [time, when] = useState(local(m?.scheduledUtc)),
    [confirm, ask] = useState(false);
  return (
    <div className="bc-grid">
      <form
        className="rv-box bc-editor"
        onSubmit={(e) => {
          e.preventDefault();
          ask(true);
        }}
      >
        <h3>
          <Megaphone />
          تنظیمات پیام
        </h3>
        <label>
          کانال ارسال
          <select disabled>
            <option>صندوق اعلان داخل جامان</option>
          </select>
        </label>
        <label>
          گروه مخاطبان
          <select name="audience" value={audience} onChange={(e) => group(e.target.value)} required>
            <option value="">انتخاب گروه</option>
            {options(audiences)}
          </select>
        </label>
        <label>
          قالب پیام
          <select
            name="template"
            value={template}
            onChange={(e) => {
              const key = e.target.value;
              if (
                (title === defaults[template][0] && body === defaults[template][1]) ||
                (!title && !body)
              ) {
                name(defaults[key][0]);
                write(defaults[key][1]);
              }
              select(key);
            }}
          >
            {options(templates)}
          </select>
        </label>
        <small>
          {template === "offer.v1"
            ? "فقط کاربران موافق دریافت پیشنهادهای تبلیغاتی در این گروه قرار می‌گیرند."
            : "برای پیام‌های تبلیغاتی از قالب پیشنهاد و تخفیف استفاده کنید."}
        </small>
        <label>
          عنوان · {fa(title.length)} از ۱۲۰
          <input
            name="title"
            value={title}
            onChange={(e) => name(e.target.value)}
            required
            minLength={3}
            maxLength={120}
          />
        </label>
        <label>
          متن پیام · {fa(body.length)} از ۱٬۵۰۰
          <textarea
            name="body"
            value={body}
            onChange={(e) => write(e.target.value)}
            required
            rows={6}
            minLength={3}
            maxLength={1500}
          />
        </label>
        <label>
          زمان ارسال
          <select
            name="timing"
            value={scheduled ? "later" : "now"}
            onChange={(e) => plan(e.target.value === "later")}
          >
            <option value="now">فوری پس از تأیید نهایی</option>
            <option value="later">زمان‌بندی</option>
          </select>
        </label>
        {scheduled && (
          <label>
            تاریخ میلادی و ساعت تهران
            <input
              type="datetime-local"
              name="time"
              required
              value={time}
              onChange={(e) => when(e.target.value)}
            />
          </label>
        )}
        <small>ذخیره پیش‌نویس پیامی ارسال نمی‌کند. تعداد گیرنده‌ها در مرحله بعد نمایش داده می‌شود.</small>
        <div className="rv-tools">
          <button type="submit" className="rv-primary">
            ذخیره و بررسی مخاطبان
          </button>
          {cancel && (
            <button type="button" onClick={cancel}>
              انصراف
            </button>
          )}
        </div>
      </form>
      <Preview title={title} body={body} />
      {confirm && (
        <Confirm
          run={run}
          action="draft"
          payload={{
            id,
            title,
            body,
            audience,
            template,
            revision: m?.revision ?? 0,
            scheduledUtc: scheduled ? new Date(time + ":00+03:30").toISOString() : null,
          }}
          close={() => ask(false)}
        />
      )}
    </div>
  );
}
function Confirm({
  action,
  run,
  payload,
  count,
  close,
}: {
  action: string;
  run: Props["run"];
  payload: object;
  count?: number;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, lock] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={actions[action]}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const reason = new FormData(e.currentTarget).get("reason");
          lock(true);
          fail("");
          const ok = await run(
            api,
            { ...payload, action: action === "schedule" ? "send" : action, confirm: true, reason },
            "PUT",
            (key) => location.assign(detail + "?id=" + key),
            fail,
          );
          if (!ok) lock(false);
        }}
      >
        <h2>{actions[action]}</h2>
        <p>
          {action === "draft"
            ? "پیش‌نویس برای بازبینی ذخیره خواهد شد."
            : action === "cancel"
              ? "ارسال این اعلان لغو می‌شود و قابل بازگشت نیست."
              : action === "schedule"
                ? "ارسال برای حداکثر " + fa(count!) + " حساب زمان‌بندی می‌شود."
                : "اعلان اکنون برای " + fa(count!) + " حساب ثبت می‌شود و قابل بازپس‌گیری نیست."}
        </p>
        <label>
          دلیل اقدام
          <textarea name="reason" minLength={3} maxLength={500} required />
        </label>
        <label className="rv-check">
          <input name="confirm" required type="checkbox" />
          این اقدام را تأیید می‌کنم
        </label>
        {error && <div role="alert">{error}</div>}
        <div className="rv-tools">
          <button className="rv-primary" disabled={busy} type="submit">
            تأیید و ثبت
          </button>
          <button type="button" disabled={busy} onClick={close}>
            انصراف
          </button>
        </div>
      </form>
    </dialog>
  );
}
