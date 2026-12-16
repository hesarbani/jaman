"use client";
import { useEffect, useRef, useState } from "react";
import {
  BrainCircuit,
  Wallet,
  Activity,
  Hourglass,
  TriangleAlert,
  Map,
  Tags,
  MessagesSquare,
  ShieldCheck,
  RefreshCw,
  Settings2,
  Play,
  History,
  Star,
} from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { fa } from "../../../../../Shared/stays";
import "../../../../../Web/review-panel.css";
import "./ai.css";

const api = "admin/ai";
const features = {
  trip: {
    title: "برنامه سفر",
    icon: Map,
    about: "چیدمان سه فعالیت روزانه بر اساس نوع سفر",
    category: "سبک سفر",
    choices: { nature: "طبیعت", family: "خانوادگی", culture: "فرهنگی" },
    field: "تعداد روز",
    max: 3,
    value: 2,
  },
  price: {
    title: "پیشنهاد قیمت",
    icon: Tags,
    about: "پیشنهاد نرخ هر شب در محدوده مجاز با توضیح",
    category: "تقاضا",
    choices: { normal: "عادی", high: "زیاد", low: "کم" },
    field: "نرخ پایه (تومان)",
    max: 1000000000,
    value: 1000000,
  },
  ticket: {
    title: "خلاصه تیکت",
    icon: MessagesSquare,
    about: "خلاصه موضوع و اولویت همراه با پیشنهاد پیگیری",
    category: "موضوع",
    choices: { booking: "رزرو", refund: "استرداد", access: "ورود" },
    field: "اولویت",
    max: 3,
    value: 1,
  },
  risk: {
    title: "ارزیابی اولیه ریسک",
    icon: ShieldCheck,
    about: "برآورد سطح ریسک بر اساس فراوانی رخدادها",
    category: "نوع رخداد",
    choices: { login: "ورود ناموفق", cancel: "لغو رزرو", payment: "پرداخت ناموفق" },
    field: "تعداد در یک ساعت",
    max: 100,
    value: 5,
  },
};
type Feature = keyof typeof features;
type Model = { id: string; name: string; cost: number };
type Usage = {
  count: number;
  cost: number;
  errors: number;
  waiting: number;
  reviewed: number;
  approved: number;
  rating?: number;
  latency?: number;
};
type Policy = {
  feature: Feature;
  model: string;
  enabled: boolean;
  ready: boolean;
  revision: number;
  dailyLimit: number;
  timeoutMs: number;
  budget: number;
  usage: Usage;
};
type Run = {
  id: string;
  feature: Feature;
  revision: number;
  scenario: string;
  result?: string;
  status: string;
  cost: number;
  model: string;
  atUtc: string;
  latencyMs?: number;
  decision?: string;
  reviewerId?: string;
  reviewedUtc?: string;
  actorId: string;
  score?: number;
  note?: string;
};
type Page = { now: string; models: Model[]; rows: Policy[]; history: { items: Run[]; total: number } };
type Choice = { policy: Policy; action: "configure" | "run" | "review"; run?: Run };
const filters: Record<string, string> = {
  all: "همه اجراها",
  waiting: "در انتظار بررسی",
  reviewed: "ارزیابی‌شده",
  errors: "گزارش خطا",
};
const states: Record<string, string> = {
  ok: "پاسخ مدل",
  local: "قواعد محلی",
  pending: "در حال پردازش",
  invalid: "پاسخ نامعتبر",
  network: "خطای ارتباط",
  timeout: "پایان مهلت",
  provider: "خطای سرویس",
  limited: "محدودیت سرویس",
  interrupted: "اجرای ناتمام",
};
const stamp = (v?: string) =>
  v
    ? new Date(v.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
        timeZone: "Asia/Tehran",
        dateStyle: "short",
        timeStyle: "medium",
      })
    : "—";
const money = (n: number) => fa(n) + " تومان";
const ok = (x: Run) => ["local", "ok"].includes(x.status);
export default function AiPanel({ data, read }: Pick<Props, "data" | "read">) {
  const [page, set] = useState<Page>(),
    [filter, tab] = useState(""),
    [feature, scope] = useState(""),
    [number, go] = useState(1),
    [tick, refresh] = useState(0),
    [choice, choose] = useState<Choice>(),
    [message, notify] = useState(""),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let live = true;
    lock(true);
    reader
      .current<Page>(
        api + "?page=" + number + "&filter=" + (filter || "all") + (feature ? "&feature=" + feature : ""),
      )
      .then(
        (r) => {
          if (live) {
            set(r);
            fail("");
          }
        },
        (e) => {
          if (live) fail(e.message);
        },
      )
      .finally(() => {
        if (live) lock(false);
      });
    return () => {
      live = false;
    };
  }, [number, feature, filter, tick]);
  function change(next: string, f = "") {
    tab(next);
    scope(f);
    go(1);
    notify("");
    refresh((n) => n + 1);
  }
  const can = (permission: string) => data.me.permissions?.includes("ai." + permission);
  const sum = (k: "cost" | "errors" | "count" | "waiting") =>
    page?.rows.reduce((s, x) => s + x.usage[k], 0) ?? 0;
  const hasProvider = page?.models.some((m) => m.id !== "local");
  return (
    <div className="rv ai" dir="rtl">
      <div className="rv-bar">
        <div>
          <small>مدیریت محتوایی و عملیاتی / ابزارهای هوشمند</small>
          <h1>مدیریت قابلیت‌های هوش مصنوعی</h1>
        </div>
        <button
          className="rv-primary"
          disabled={busy}
          onClick={() => {
            notify("");
            refresh((x) => x + 1);
          }}
        >
          <RefreshCw />
          تازه‌سازی
        </button>
      </div>
      {message && (
        <div className="ai-note" role="status">
          {message}
        </div>
      )}
      {error && (
        <div className="ai-alert" role="alert">
          {error}
        </div>
      )}
      {busy && !page && <p role="status">در حال دریافت اطلاعات…</p>}
      {page && (
        <>
          <div className="rv-stats">
            <div>
              <span>
                <BrainCircuit />
                قابلیت فعال
              </span>
              <b>{fa(page.rows.filter((x) => x.enabled && x.ready).length)} از ۴</b>
            </div>
            <div>
              <span>
                <Activity />
                اجرای امروز
              </span>
              <b>{fa(sum("count"))}</b>
            </div>
            <div>
              <span>
                <Wallet />
                هزینه برآوردی امروز
              </span>
              <b>{money(sum("cost"))}</b>
            </div>
            <div>
              <span>
                <TriangleAlert />
                خطای امروز
              </span>
              <b>{fa(sum("errors"))}</b>
            </div>
            <div>
              <span>
                <Hourglass />
                منتظر بررسی امروز
              </span>
              <b>{fa(sum("waiting"))}</b>
            </div>
          </div>
          <div className="rv-bar">
            <div className="rv-tools">
              {Object.entries({ "": "قابلیت‌ها", ...filters }).map(([key, title]) => (
                <button
                  key={key}
                  aria-pressed={filter === key}
                  className={filter === key ? "rv-primary" : ""}
                  onClick={() => change(key)}
                >
                  {title}
                </button>
              ))}
            </div>
            <small>تهران ‌ {stamp(page.now)}</small>
          </div>
          {!filter ? (
            <>
              <div className="ai-note">
                <ShieldCheck size={21} />
                <div>
                  <b>تصمیم نهایی با انسان است</b>
                  <p>
                    ارزیابی پیشنهادها تغییری در حساب، رزرو، نرخ یا پرداخت ایجاد نمی‌کند.{" "}
                    {hasProvider
                      ? "فقط داده‌های دسته‌بندی‌شده و عددی برای مدل فرستاده می‌شود."
                      : "مدل بیرونی پیکربندی نشده است. اجرای محلی از قواعد ثابت و بدون هوش مصنوعی استفاده می‌کند."}
                  </p>
                </div>
              </div>
              <div className="ai-grid">
                {page.rows.map((p) => {
                  const meta = features[p.feature],
                    Icon = meta.icon,
                    u = p.usage,
                    m = page.models.find((x) => x.id === p.model);
                  const capped = u.count >= p.dailyLimit || u.cost + (m?.cost ?? 0) > p.budget;
                  return (
                    <div className="rv-box ai-card" key={p.feature} data-feature={p.feature}>
                      <div className="rv-bar">
                        <div className="rv-tools">
                          <div className="ai-icon">
                            <Icon />
                          </div>
                          <h2>{meta.title}</h2>
                        </div>
                        <span
                          className={"rv-badge " + (!p.ready ? "rejected" : p.enabled ? "published" : "")}
                        >
                          {!p.ready ? "نیاز به تنظیم مجدد" : p.enabled ? "فعال" : "غیرفعال"}
                        </span>
                      </div>
                      <p>{meta.about}</p>
                      <div className="rv-bar">
                        <b>{m?.name ?? p.model}</b>
                        <small>{m ? money(m.cost) + " برای هر اجرا" : "مدل در دسترس نیست"}</small>
                      </div>
                      <div className="ai-meters">
                        {[
                          ["مصرف امروز", u.count, p.dailyLimit],
                          ["بودجه امروز (تومان)", u.cost, p.budget],
                        ].map(([label, n, max]) => (
                          <div key={label}>
                            <div className="rv-bar">
                              <small>{label}</small>
                              <b>
                                {fa(+n)} از {fa(+max)}
                              </b>
                            </div>
                            <progress value={+n} max={+max || 1} aria-label={String(label)} />
                          </div>
                        ))}
                      </div>
                      <div className="rv-bar">
                        <small>
                          میانگین زمان ‌{" "}
                          {u.latency == null ? "—" : fa(Math.round(u.latency)) + " میلی‌ثانیه"}
                        </small>
                        <small>
                          امتیاز ‌ {u.rating == null ? "—" : fa(Math.round(u.rating * 10) / 10) + " از ۵"}
                        </small>
                        <small>
                          تأیید ‌ {fa(u.approved)} از {fa(u.reviewed)}
                        </small>
                      </div>
                      {p.enabled && capped && (
                        <p className="ai-alert">سقف مصرف یا بودجه امروز تکمیل است.</p>
                      )}
                      <div className="rv-tools ai-actions">
                        {can("manage") && (
                          <button
                            disabled={busy || !!error}
                            onClick={() => choose({ action: "configure", policy: p })}
                          >
                            <Settings2 />
                            تنظیمات
                          </button>
                        )}
                        {can("run") && (
                          <button
                            className="rv-primary"
                            disabled={busy || !!error || !p.enabled || !p.ready || capped}
                            onClick={() => choose({ action: "run", policy: p })}
                          >
                            <Play />
                            اجرای آزمایشی
                          </button>
                        )}
                        <button onClick={() => change("all", p.feature)}>
                          <History />
                          سوابق
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <small>
                شاخص‌ها از ابتدای امروز به وقت تهران محاسبه می‌شوند. در هر فراخوانی، حتی هنگام خطای سرویس،
                تعرفه ثابت مدل از بودجه روزانه منظور می‌شود.
              </small>
            </>
          ) : (
            <div className="rv-box">
              <div className="rv-bar">
                <h3>
                  {filters[filter]} · {fa(page.history.total)}
                </h3>
                <select
                  value={feature}
                  aria-label="فیلتر قابلیت"
                  onChange={(e) => change(filter, e.target.value)}
                >
                  <option value="">همه قابلیت‌ها</option>
                  {page.rows.map((p) => (
                    <option key={p.feature} value={p.feature}>
                      {features[p.feature].title}
                    </option>
                  ))}
                </select>
              </div>
              {busy ? (
                <p>در حال دریافت سوابق…</p>
              ) : (
                !error && (
                  <>
                    {!page.history.items.length && <p>در این فهرست نتیجه‌ای ثبت نشده است.</p>}
                    {page.history.items.map((x) => (
                      <div className="rv-post" key={x.id}>
                        <div className="rv-bar">
                          <h3>
                            {features[x.feature].title} · {x.model}
                          </h3>
                          <span
                            className={
                              "rv-badge " +
                              (ok(x) ? "published" : x.status === "pending" ? "pending" : "rejected")
                            }
                          >
                            {states[x.status]}
                          </span>
                        </div>
                        <p>{x.scenario}</p>
                        {x.result && (
                          <div className={ok(x) ? "ai-note" : "ai-alert"}>
                            <p>
                              {!ok(x) && "پیشنهاد جایگزین با قواعد محلی · "}
                              {x.result}
                            </p>
                          </div>
                        )}
                        <div className="rv-meta">
                          <small>
                            {stamp(x.atUtc)} · {x.actorId}
                          </small>
                          <small>{money(x.cost)}</small>
                          <small>{x.latencyMs != null && fa(x.latencyMs) + " میلی‌ثانیه"}</small>
                          <small>نسخه تنظیمات {fa(x.revision)}</small>
                        </div>
                        {x.decision ? (
                          <p>
                            <b>
                              {x.decision === "approve" ? "تأیید شده" : "رد شده"} · {fa(x.score!)} از ۵
                            </b>{" "}
                            · {x.reviewerId} · {stamp(x.reviewedUtc)}
                            <br />
                            {x.note}
                          </p>
                        ) : (
                          ok(x) &&
                          can("review") && (
                            <button
                              className="rv-primary"
                              onClick={() =>
                                choose({
                                  action: "review",
                                  policy: page.rows.find((p) => p.feature === x.feature)!,
                                  run: x,
                                })
                              }
                            >
                              <Star />
                              ارزیابی نتیجه
                            </button>
                          )
                        )}
                      </div>
                    ))}
                    {page.history.total > 10 && (
                      <div className="rv-bar">
                        <button disabled={number === 1} onClick={() => go(number - 1)}>
                          قبلی
                        </button>
                        صفحه {fa(number)} از {fa(Math.ceil(page.history.total / 10))}
                        <button disabled={number * 10 >= page.history.total} onClick={() => go(number + 1)}>
                          بعدی
                        </button>
                      </div>
                    )}
                  </>
                )
              )}
            </div>
          )}
          {choice && (
            <Editor
              item={choice}
              models={page.models}
              read={read}
              close={(saved) => {
                choose(undefined);
                if (saved) {
                  change(
                    choice.action === "configure" ? "" : "all",
                    choice.action === "configure" ? "" : choice.policy.feature,
                  );
                  notify(
                    choice.action === "configure"
                      ? "تنظیمات ذخیره شد."
                      : choice.action === "review"
                        ? "ارزیابی ثبت شد."
                        : "اجرا ثبت شد. نتیجه و وضعیت را در سوابق ببینید.",
                  );
                }
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

function Editor({
  item,
  read,
  models,
  close,
}: {
  item: Choice;
  read: Props["read"];
  models: Model[];
  close: (saved: boolean) => void;
}) {
  const { policy: p, action, run } = item,
    meta = features[p.feature];
  const ref = useRef<HTMLDialogElement>(null),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [model, pick] = useState(p.ready ? p.model : "local");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const number = (label: string, name: string, value: number, min: number, max: number) => (
    <label>
      {label}
      <input type="number" dir="ltr" name={name} defaultValue={value} min={min} max={max} required />
    </label>
  );
  return (
    <dialog
      ref={ref}
      aria-label={meta.title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close(false);
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          lock(true);
          fail("");
          const f = new FormData(e.currentTarget);
          const num = (name: string) => Number(f.get(name));
          try {
            await read(
              api,
              {
                feature: p.feature,
                revision: run?.revision ?? p.revision,
                action: action === "review" ? f.get("decision") : action,
                reason: f.get("reason"),
                confirm: f.has("confirm"),
                ...(action === "configure"
                  ? {
                      model,
                      enabled: f.has("enabled"),
                      dailyLimit: num("dailyLimit"),
                      budget: num("budget"),
                      timeoutMs: num("timeoutMs"),
                    }
                  : action === "run"
                    ? { category: f.get("category"), value: num("value"), min: num("min"), max: num("max") }
                    : { id: run?.id, score: num("score") }),
              },
              "PUT",
            );
            close(true);
          } catch (e) {
            fail((e as Error).message);
          } finally {
            lock(false);
          }
        }}
      >
        <h2>
          {action === "configure" ? "تنظیمات" : action === "run" ? "اجرای آزمایشی" : "ارزیابی نتیجه"} ·{" "}
          {meta.title}
        </h2>
        {action === "configure" ? (
          <>
            <label className="rv-check">
              <input name="enabled" type="checkbox" defaultChecked={p.enabled && p.ready} />
              فعال‌سازی برای ارزیابی
            </label>
            <label>
              روش پردازش
              <select name="model" value={model} onChange={(e) => pick(e.target.value)}>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} · {money(m.cost)} برای هر اجرا
                  </option>
                ))}
              </select>
            </label>
            <div className="ai-pair">
              {number("سقف اجرای روزانه", "dailyLimit", p.dailyLimit, 1, 10000)}
              {number("بودجه روزانه (تومان)", "budget", p.budget, 0, 1000000000)}
            </div>
            {number("مهلت پاسخ (۵۰۰ تا ۱۰٬۰۰۰ میلی‌ثانیه)", "timeoutMs", p.timeoutMs, 500, 10000)}
            <small>
              تغییر مدل یا غیرفعال‌سازی، مصرف قبلی امروز را پاک نمی‌کند. بررسی انسانی همیشه الزامی است.
            </small>
          </>
        ) : action === "run" ? (
          <>
            <div className="ai-note">
              {p.model === "local"
                ? "این سناریو بدون هوش مصنوعی و با قواعد محلی اجرا می‌شود."
                : "فقط دسته و مقادیر عددی ارسال می‌شوند. هزینه برآوردی این اجرا " +
                  money(models.find((m) => m.id === p.model)?.cost ?? 0) +
                  " است."}
            </div>
            <label>
              {meta.category}
              <select name="category">
                {Object.entries(meta.choices).map(([v, title]) => (
                  <option value={v} key={v}>
                    {title}
                  </option>
                ))}
              </select>
            </label>
            {p.feature === "ticket" ? (
              <label>
                اولویت
                <select name="value">
                  <option value="1">عادی</option>
                  <option value="2">بالا</option>
                  <option value="3">فوری</option>
                </select>
              </label>
            ) : (
              number(meta.field, "value", meta.value, 1, meta.max)
            )}
            {p.feature === "price" && (
              <div className="ai-pair">
                {number("حداقل (تومان)", "min", 800000, 1, meta.max)}
                {number("حداکثر (تومان)", "max", 1300000, 1, meta.max)}
              </div>
            )}
          </>
        ) : (
          <>
            <p>{run?.scenario}</p>
            <div className="ai-note">
              <p>{run?.result}</p>
            </div>
            <div className="ai-pair">
              <label>
                تصمیم
                <select name="decision" required defaultValue="">
                  <option disabled value="">
                    انتخاب کنید
                  </option>
                  <option value="approve">تأیید کیفیت</option>
                  <option value="reject">رد پیشنهاد</option>
                </select>
              </label>
              <label>
                امتیاز
                <select name="score" required defaultValue="">
                  <option disabled value="">
                    انتخاب کنید
                  </option>
                  {[1, 2, 3, 4, 5].map((x) => (
                    <option key={x} value={x}>
                      {fa(x)} از ۵
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <small>
              این ارزیابی یک بار ثبت می‌شود و هیچ عملیات اجرایی روی داده‌های جامان انجام نمی‌دهد.
            </small>
          </>
        )}
        <label>
          {action === "review" ? "توضیح ارزیابی" : "دلیل عملیات"}
          <textarea
            name="reason"
            placeholder="حداقل ۵ حرف، بدون اطلاعات شخصی"
            required
            minLength={5}
            maxLength={500}
          />
        </label>
        <label className="rv-check">
          <input type="checkbox" name="confirm" required />
          این عملیات را تأیید می‌کنم.
        </label>
        {error && (
          <div role="alert" className="ai-alert">
            {error}
          </div>
        )}
        <div className="rv-tools">
          <button className="rv-primary" type="submit" disabled={busy}>
            {busy
              ? "در حال ثبت…"
              : action === "configure"
                ? "ذخیره تنظیمات"
                : action === "run"
                  ? "اجرای سناریو"
                  : "ثبت ارزیابی"}
          </button>
          <button type="button" disabled={busy} onClick={() => close(false)}>
            انصراف
          </button>
        </div>
      </form>
    </dialog>
  );
}
