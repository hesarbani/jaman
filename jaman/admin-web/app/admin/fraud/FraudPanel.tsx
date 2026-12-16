import { useEffect, useRef, useState } from "react";
import {
  ShieldAlert,
  ScanSearch,
  FolderSearch,
  MessageSquareWarning,
  Clock3,
  Plus,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
  History,
  NotebookPen,
  ShieldCheck,
  ArrowUpLeft,
} from "lucide-react";
import { fa } from "../../../../../Shared/stays";
import type { Props } from "../../../../../Web/ui";
import "./fraud.css";

type Context = Pick<Props, "data" | "read" | "run">;
const states = {
  new: "جدید",
  review: "در حال بررسی",
  dismissed: "رفع ظن",
  confirmed: "تخلف تأیید شد",
  appealed: "در انتظار بازبینی",
  upheld: "رأی تأیید شد",
  overturned: "اعتراض پذیرفته شد",
};
const actions = {
  manual: "ثبت گزارش",
  detected: "هشدار خودکار",
  claim: "شروع بررسی",
  note: "ثبت یادداشت",
  release: "بازگشت به صف",
  confirmed: "تأیید تخلف",
  dismissed: "رفع ظن",
  appealed: "اعتراض کاربر",
  upheld: "تأیید رأی اولیه",
  overturned: "پذیرش اعتراض",
};
type Op = keyof typeof actions;
type Rule = { key: string; label: string; minutes: number; threshold: number; priority: number };
type Row = {
  id: string;
  userId: string;
  name: string;
  status: keyof typeof states;
  rule: string;
  reviewerId: string | null;
  decisionBy: string | null;
  priority: number;
  createdUtc: string;
  updatedUtc: string;
  revision: number;
};
type Queue = {
  rules: Rule[];
  page: {
    total: number;
    pending: number;
    inReview: number;
    appeals: number;
    high: number;
    matches: number;
    size: number;
    items: Row[];
  };
};
type Detail = {
  revision: number;
  signals: { reference: string; atUtc: string }[];
  events: {
    revision: number;
    action: Op;
    reason: string;
    publicReason: string | null;
    actorId: string | null;
    atUtc: string;
  }[];
};
const levels = ["", "پایین", "متوسط", "بالا"];
const time = (v: string) =>
  new Date(v.endsWith("Z") ? v : v + "Z").toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "short",
    timeStyle: "short",
  });
const label = (rules: Rule[], key: string) => rules.find((r) => r.key === key)?.label || "گزارش دستی";
const duration = (m: number) => (m < 60 ? fa(m) + " دقیقه" : fa(m / 60) + " ساعت");
function Priority({ level }: { level: number }) {
  return <span className={"fr-level fr-l" + level}>{levels[level]}</span>;
}
export default function FraudPanel(ctx: Context) {
  const { data, read, run } = ctx;
  const can = data.me.permissions?.includes("fraud.review");
  const [user, byUser] = useState(new URLSearchParams(location.search).get("userId") || "");
  const [q, search] = useState(""),
    [status, filter] = useState(""),
    [rule, source] = useState(""),
    [priority, rank] = useState("");
  const [page, go] = useState(1);
  const [result, set] = useState<Queue>();
  const [attempt, retry] = useState(0);
  const [error, fail] = useState("");
  const [busy, wait] = useState(true);
  const [scanning, scan] = useState(false);
  const [notice, announce] = useState("");
  const [target, open] = useState<Row | "manual">();
  const path =
    "admin/fraud?" +
    new URLSearchParams({
      q,
      userId: user,
      rule,
      status,
      ...(priority ? { priority } : {}),
      page: String(page),
    });
  useEffect(() => {
    let live = true;
    wait(true);
    fail("");
    const timer = setTimeout(
      () =>
        read<Queue>(path)
          .then((value) => {
            if (!live) return;
            if (!value.page.items.length && page > 1) go(1);
            else set(value);
          })
          .catch((e) => {
            if (live) fail(e.message);
          })
          .finally(() => {
            if (live) wait(false);
          }),
      200,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [data, path, attempt]);
  function reset(clear = true) {
    search("");
    filter("");
    rank("");
    source("");
    go(1);
    if (clear) {
      byUser("");
      if (location.search) window.history.replaceState(null, "", location.pathname);
    }
  }
  const list = result?.page;
  const pages = list ? Math.max(1, Math.ceil(list.matches / list.size)) : 1;
  const cards = [
    ["کل پرونده‌ها", list?.total, FolderSearch, ""],
    ["هشدار جدید", list?.pending, ShieldAlert, "new"],
    ["در حال بررسی", list?.inReview, Clock3, "review"],
    ["اعتراض باز", list?.appeals, MessageSquareWarning, "appealed"],
    ["اولویت بالا", list?.high, ScanSearch, "high"],
  ] as const;
  return (
    <div className="fraud stack">
      <div className="fr-tools">
        <p>هشدار به بررسی انسانی نیاز دارد. ثبت نتیجه حساب یا رزرو را تغییر نمی‌دهد.</p>
        {can && (
          <div>
            <button
              className="fr-scan"
              disabled={scanning || busy}
              onClick={async () => {
                scan(true);
                announce("");
                await run(
                  "admin/fraud",
                  { action: "scan" },
                  "PUT",
                  (n) => {
                    announce("پایش انجام شد. " + fa(Number(n)) + " هشدار تازه در سامانه ثبت شد.");
                    reset();
                  },
                  announce,
                );
                scan(false);
              }}
            >
              <ScanSearch />
              {scanning ? "در حال پایش…" : "پایش اکنون"}
            </button>
            <button
              className="primary fr-create"
              disabled={scanning}
              onClick={() => {
                announce("");
                open("manual");
              }}
            >
              <Plus />
              گزارش جدید
            </button>
          </div>
        )}
      </div>
      <div className="fr-cards">
        {cards.map(([name, count, Icon, key]) => (
          <button
            key={key}
            aria-pressed={key === "high" ? priority === "3" && !status : status === key && !priority}
            onClick={() => {
              rank(key === "high" ? "3" : "");
              filter(key === "high" ? "" : key);
              go(1);
            }}
          >
            <Icon />
            <span>{name}</span>
            <b>{count === undefined ? "–" : fa(count)}</b>
          </button>
        ))}
      </div>
      {notice && (
        <p role="status" className="fr-notice">
          {notice}
        </p>
      )}
      <section className="panel fr-board">
        {user && (
          <p className="fr-notice">
            پرونده‌های حساب <bdi>{user}</bdi>
          </p>
        )}
        <div className="fr-filter">
          <label className="search">
            <Search />
            <input
              type="search"
              maxLength={100}
              aria-label="جست‌وجوی پرونده"
              placeholder="نام، شناسه کاربر یا کد پرونده"
              value={q}
              onChange={(e) => {
                search(e.target.value);
                go(1);
              }}
            />
          </label>
          <select
            aria-label="وضعیت بررسی"
            value={status}
            onChange={(e) => {
              filter(e.target.value);
              go(1);
            }}
          >
            <option value="">همه وضعیت‌ها</option>
            {Object.entries(states).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <select
            aria-label="منبع هشدار"
            value={rule}
            onChange={(e) => {
              source(e.target.value);
              go(1);
            }}
          >
            <option value="">همه منابع</option>
            {result?.rules.map((r) => (
              <option value={r.key} key={r.key}>
                {r.label}
              </option>
            ))}
            <option value="manual">گزارش دستی</option>
          </select>
          <select
            aria-label="اولویت"
            value={priority}
            onChange={(e) => {
              rank(e.target.value);
              go(1);
            }}
          >
            <option value="">همه اولویت‌ها</option>
            {levels.map((l, i) =>
              i ? (
                <option value={i} key={i}>
                  {l}
                </option>
              ) : null,
            )}
          </select>
          {(user || q || status || rule || priority) && (
            <button onClick={() => reset()} aria-label="پاک کردن فیلترها">
              <X />
            </button>
          )}
        </div>
        {error ? (
          <p role="alert">
            {error}
            <button onClick={() => retry((i) => i + 1)}>تلاش مجدد</button>
          </p>
        ) : !list || !result ? (
          <p role="status">دریافت پرونده‌ها…</p>
        ) : (
          <>
            <div className="fr-count">
              <b>{fa(list.matches)} پرونده</b>
              <small>{busy ? "در حال به‌روزرسانی…" : "زمان‌ها به وقت تهران"}</small>
            </div>
            <div aria-busy={busy} className="fr-table">
              <div className="fr-row fr-head">
                <b>حساب</b>
                <b>منبع هشدار</b>
                <b>اولویت</b>
                <b>وضعیت</b>
                <b>آخرین تغییر</b>
                <b>عملیات</b>
              </div>
              {list.items.map((item) => (
                <article className="fr-row" key={item.id}>
                  <div>
                    <b>{item.name}</b>
                    <small>
                      <bdi>{item.userId}</bdi>
                    </small>
                  </div>
                  <div>
                    {label(result.rules, item.rule)}
                    <small>
                      <bdi>#{item.id.slice(0, 8)}</bdi>
                    </small>
                  </div>
                  <div>
                    <Priority level={item.priority} />
                  </div>
                  <div>
                    <span className={"fr-state fr-" + item.status}>{states[item.status]}</span>
                    {item.reviewerId && (
                      <small>{item.reviewerId === data.me.id ? "شما" : item.reviewerId}</small>
                    )}
                  </div>
                  <time>{time(item.updatedUtc)}</time>
                  <button
                    className="fr-open"
                    disabled={busy || scanning}
                    onClick={() => {
                      announce("");
                      open(item);
                    }}
                  >
                    پرونده
                    <ChevronLeft />
                  </button>
                </article>
              ))}
              {!list.items.length && (
                <div className="fr-empty">
                  <FolderSearch />
                  <b>
                    {list.total || user || rule || q
                      ? "پرونده‌ای با این فیلتر پیدا نشد"
                      : "هنوز پرونده‌ای ثبت نشده است"}
                  </b>
                  <small>پایش خودکار هر پنج دقیقه انجام می‌شود.</small>
                </div>
              )}
            </div>
            {pages > 1 && (
              <div className="fr-pages">
                <button disabled={busy || page === 1} onClick={() => go(page - 1)}>
                  <ChevronRight />
                  قبلی
                </button>
                {fa(page)} از {fa(pages)}
                <button disabled={busy || page >= pages} onClick={() => go(page + 1)}>
                  بعدی
                  <ChevronLeft />
                </button>
              </div>
            )}
          </>
        )}
      </section>
      {result && (
        <section className="panel fr-rules">
          <h3>
            <ShieldCheck />
            قواعد پایش خودکار
          </h3>
          <div>
            {result.rules.map((r) => (
              <article key={r.key}>
                <Priority level={r.priority} />
                <b>{r.label}</b>
                <small>
                  حداقل {fa(r.threshold)} مورد در {duration(r.minutes)} گذشته
                </small>
              </article>
            ))}
          </div>
          <small>
            اولویت فقط ترتیب رسیدگی را نشان می‌دهد. رزرو چند اقامتگاه در یک بازه یا مالکیت چند اقامتگاه
            هشدار ایجاد نمی‌کند.
          </small>
        </section>
      )}
      {target && (
        <Review
          {...ctx}
          user={user}
          row={target === "manual" ? undefined : target}
          rules={result?.rules || []}
          close={(done) => {
            open(undefined);
            retry((i) => i + 1);
            if (done) {
              announce("عملیات در تاریخچهٔ پرونده ثبت شد.");
              if (target === "manual") reset(false);
            }
          }}
        />
      )}
    </div>
  );
}
function Review({
  row: r,
  user,
  rules,
  read,
  data,
  run,
  close,
}: Context & { row?: Row; user: string; rules: Rule[]; close: (done?: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [detail, set] = useState<Detail>();
  const [action, choose] = useState<Op>(r ? "claim" : "manual");
  const [subject, identify] = useState(user);
  const [priority, rank] = useState(2);
  const [reason, write] = useState(""),
    [message, tell] = useState("");
  const [confirmed, confirm] = useState(false),
    [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const can = (k: string) => data.me.permissions?.includes(k);
  const own = r?.reviewerId === data.me.id;
  const options: Op[] = !r
    ? ["manual"]
    : r.status === "new"
      ? ["claim"]
      : r.status === "review"
        ? own
          ? ["note", "confirmed", "dismissed", "release"]
          : can("roles.manage")
            ? ["release"]
            : []
        : r.status === "appealed" && r.decisionBy !== data.me.id
          ? ["overturned", "upheld"]
          : [];
  const op = options.includes(action) ? action : options[0];
  const publish = ["confirmed", "upheld", "overturned"].includes(op);
  const valid =
    confirmed &&
    reason.trim().length >= 5 &&
    (!publish || message.trim().length >= 5) &&
    (r || subject.trim());
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    let live = true;
    if (r)
      read<Detail>("admin/fraud/" + r.id)
        .then((result) => {
          if (live) {
            if (result.revision !== r.revision)
              fail("پرونده تغییر کرده است. پنجره را ببندید و دوباره باز کنید.");
            else set(result);
          }
        })
        .catch((e) => {
          if (live) fail(e.message);
        });
    return () => {
      live = false;
      d.close();
    };
  }, [r]);
  const rule = rules.find((x) => x.key === r?.rule);
  return (
    <dialog
      className="fr-dialog"
      ref={ref}
      aria-labelledby="fr-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <ShieldAlert />
        <h2 id="fr-title">{r ? "بررسی پرونده" : "ثبت گزارش مشکوک"}</h2>
        <button aria-label="بستن" disabled={busy} onClick={() => close()}>
          <X />
        </button>
      </header>
      {r && (
        <>
          <div className="fr-who">
            <div>
              <b>{r.name}</b> · <bdi>{r.userId}</bdi>
              <small>
                {label(rules, r.rule)} · {states[r.status]}
              </small>
            </div>
            <Priority level={r.priority} />
          </div>
          <small>
            کد پرونده <bdi>{r.id}</bdi>
          </small>
          <nav>
            {can("users.read") && (
              <a href={"/users/" + encodeURIComponent(r.userId)}>
                پرونده کاربر
                <ArrowUpLeft />
              </a>
            )}
            {can("sessions.read") && (
              <a href={"/admin/security?userId=" + encodeURIComponent(r.userId)}>
                نشست‌ها
                <ArrowUpLeft />
              </a>
            )}
          </nav>
          {rule && (
            <div className="fr-evidence">
              <b>شواهد ثبت‌شده در {time(r.createdUtc)}</b>
              <p>
                {rule.label} · {fa(rule.threshold)} مورد در {duration(rule.minutes)}
              </p>
              {detail?.signals.map((s) => (
                <div key={s.reference}>
                  <time>{time(s.atUtc)}</time>
                  {rule.key === "cancellations" && can("bookings.read") ? (
                    <a href={"/reservations/" + s.reference}>
                      <bdi>{s.reference}</bdi>
                    </a>
                  ) : (
                    <bdi>{s.reference}</bdi>
                  )}
                </div>
              ))}
            </div>
          )}
          {!detail && !error && <p role="status">دریافت سوابق…</p>}
          {detail && (
            <section className="fr-log">
              <h3>
                <History />
                سوابق و شواهد
              </h3>
              {detail.events.map((e) => (
                <article key={e.revision}>
                  <b>{actions[e.action]}</b> · <bdi>{e.actorId || "سامانه"}</bdi>{" "}
                  <time>{time(e.atUtc)}</time>
                  <p>{e.reason}</p>
                  {e.publicReason && <p className="fr-notice">پیام کاربر · {e.publicReason}</p>}
                </article>
              ))}
            </section>
          )}
          {r.status === "appealed" && r.decisionBy === data.me.id && (
            <p className="fr-notice">رسیدگی به اعتراض باید توسط کارشناس دیگری انجام شود.</p>
          )}
          {r.status === "review" && !own && (
            <p>
              بررسی به <bdi>{r.reviewerId}</bdi> سپرده شده است.
            </p>
          )}
        </>
      )}
      {can("fraud.review") && options.length > 0 && (!r || detail) && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!valid || busy) return;
            wait(true);
            fail("");
            const ok = await run(
              "admin/fraud",
              {
                action: op,
                reason: reason.trim(),
                ...(publish ? { publicReason: message.trim() } : {}),
                ...(r ? { id: r.id, revision: r.revision } : { userId: subject.trim(), priority }),
              },
              "PUT",
              undefined,
              fail,
            );
            wait(false);
            if (ok) close(true);
          }}
        >
          <fieldset disabled={busy} onChange={() => confirm(false)}>
            <legend>
              <NotebookPen />
              {r ? "اقدام کارشناس" : "مشخصات گزارش"}
            </legend>
            {!r && (
              <div className="fr-subject">
                <label>
                  شناسه مسافر یا مالک
                  <input
                    name="subject"
                    required
                    dir="ltr"
                    maxLength={80}
                    list="fr-people"
                    value={subject}
                    onChange={(e) => identify(e.target.value)}
                  />
                </label>
                <datalist id="fr-people">
                  {data.people
                    .filter((p) => p.role !== "admin")
                    .map((p) => (
                      <option value={p.id} key={p.id}>
                        {p.name}
                      </option>
                    ))}
                </datalist>
                <label>
                  اولویت
                  <select value={priority} onChange={(e) => rank(+e.target.value)}>
                    {[1, 2, 3].map((n) => (
                      <option value={n} key={n}>
                        {levels[n]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {r && (
              <label>
                عملیات
                <select
                  name="action"
                  value={op}
                  onChange={(e) => {
                    choose(e.target.value as Op);
                    write("");
                    tell("");
                  }}
                >
                  {options.map((o) => (
                    <option key={o} value={o}>
                      {actions[o]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              توضیح داخلی و شواهد
              <textarea
                name="reason"
                rows={2}
                placeholder="۵ تا ۵۰۰ نویسه، بدون اطلاعات حساس"
                required
                maxLength={500}
                value={reason}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            {publish && (
              <label>
                دلیل قابل نمایش به کاربر
                <textarea
                  name="message"
                  rows={2}
                  placeholder="دلیل تصمیم را بدون درج شواهد خصوصی توضیح دهید"
                  required
                  maxLength={500}
                  value={message}
                  onChange={(e) => tell(e.target.value)}
                />
              </label>
            )}
          </fieldset>
          <label className="fr-confirm">
            <input
              type="checkbox"
              disabled={busy}
              checked={confirmed}
              onChange={(e) => confirm(e.target.checked)}
            />
            «{actions[op]}» {publish ? "و اطلاع‌رسانی به کاربر " : ""}را تأیید می‌کنم.
          </label>
          <footer>
            <button className="primary" type="submit" disabled={!valid || busy}>
              {busy ? "در حال ثبت…" : actions[op]}
            </button>
            <button type="button" disabled={busy} onClick={() => close()}>
              انصراف
            </button>
          </footer>
        </form>
      )}
      {error && (
        <p role="alert">
          {error}
          {error.includes("چندمرحله") && (
            <button
              onClick={async () => {
                try {
                  await (await import("../../../../../Web/identity")).beginLogin("/admin/fraud");
                } catch {
                  fail("اتصال به سرویس ورود ممکن نیست");
                }
              }}
            >
              ورود دوباره
            </button>
          )}
        </p>
      )}
    </dialog>
  );
}
