import { useEffect, useRef, useState } from "react";
import {
  Star,
  MessagesSquare,
  Clock3,
  ShieldAlert,
  MessageSquareWarning,
  RefreshCw,
  Search,
  X,
  ArrowRight,
  History,
  ChevronLeft,
} from "lucide-react";
import { fa, date, type Stay } from "../Shared/stays";
import type { Props } from "./ui";
import "./review-panel.css";

type Row = {
  id: string;
  bookingId: string;
  stayId: string;
  title: string;
  guest: string;
  owner: string;
  rating: number;
  body: string;
  status: string;
  hostReply: string;
  replyStatus: string;
  issue: string;
  replyIssue: string;
  decision: string;
  replyDecision: string;
  createdUtc: string;
  repliedUtc: string;
  revision: number;
};
type Page = {
  rows: Row[];
  history: { actor: string; action: string; atUtc: string; reason: string; revision: number }[];
  reviewed: string[];
  ratingCounts: number[];
  total: number;
  pending: number;
  unanswered: number;
  published: number;
  reported: number;
  appeals: number;
  average: number | null;
  page: number;
};
type Context = Pick<Props, "data" | "read" | "run"> & {
  details?: boolean;
  stay?: Stay;
  guestPage?: boolean;
  bookingId?: string;
};
const scores = ["یک امتیاز انتخاب کنید", "خیلی ضعیف", "ضعیف", "متوسط", "خوب", "عالی"];
const labels: Record<string, string> = {
  submit: "ثبت نظر",
  reply: "پاسخ به نظر",
  editReply: "ویرایش پاسخ",
  withdrawReply: "پس گرفتن پاسخ",
  report: "گزارش تخلف",
  reportReply: "گزارش پاسخ",
  appeal: "اعتراض به رد نظر",
  appealReply: "اعتراض به رد پاسخ",
  publish: "انتشار نظر",
  reject: "رد نظر",
  publishReply: "انتشار پاسخ",
  rejectReply: "رد پاسخ",
};
const states: Record<string, string> = {
  pending: "در انتظار بررسی",
  published: "منتشر شده",
  rejected: "رد شده",
  report: "گزارش تخلف",
  appeal: "اعتراض",
  closed: "رسیدگی شده",
};
const stamp = (s: string) =>
  new Date(s.replace(/Z?$/, "Z")).toLocaleString("fa-IR", { timeZone: "Asia/Tehran" });
const average = (n: number | null) =>
  n == null ? "—" : n.toLocaleString("fa-IR", { maximumFractionDigits: 1 });
const open = (s: string) => s === "report" || s === "appeal";
type Draft = { review?: Row; id: string; revision: number; action: string; title: string; caption: string };
function Stars({ rating }: { rating: number }) {
  return (
    <span className="rv-stars" role="img" aria-label={fa(rating) + " از ۵"}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={15} fill={i <= rating ? "currentColor" : "none"} />
      ))}
    </span>
  );
}
export function StayRating({ stay }: { stay: Stay }) {
  return stay.reviewCount ? (
    <span className="rv-rating">
      <Star size={15} fill="currentColor" />
      {average(stay.rating ?? null)} از ۵ · {fa(stay.reviewCount)} نظر
    </span>
  ) : null;
}
function Badge({ value }: { value: string }) {
  return value ? <span className={"rv-badge " + value}>{states[value]}</span> : null;
}
function Editor({
  draft,
  run,
  admin,
  close,
  done,
}: {
  draft: Draft;
  run: Props["run"];
  admin: boolean;
  close: () => void;
  done: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [score, rate] = useState(0);
  const { id, revision, action, title, caption } = draft;
  const answering = action === "reply" || action === "editReply";
  const withdrawing = action === "withdrawReply";
  const writing = action === "submit" || answering;
  const [message, change] = useState(action === "editReply" ? draft.review?.hostReply || "" : "");
  const [preview, toggle] = useState(false);
  const review = draft.review;
  const submitting = action === "submit";
  const invalid = submitting
    ? !score || message.trim().length < 5 || !/[\p{L}\p{N}]/u.test(message)
    : answering &&
      (message.trim().length < 5 || (action === "editReply" && message.trim() === review?.hostReply));
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      className={submitting ? "rv-compose" : undefined}
      ref={ref}
      aria-labelledby="rv-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="rv-bar">
        <h2 id="rv-title">{caption}</h2>
        <button aria-label="بستن" disabled={busy} onClick={close}>
          <X />
        </button>
      </div>
      <p>{title}</p>
      {review && (answering || withdrawing || action === "appealReply") && (
        <div className="rv-context">
          <div className="rv-bar">
            <b>نظر مسافر</b>
            <Stars rating={review.rating} />
          </div>
          <p>{review.body}</p>
          {!answering && <p>پاسخ شما · {review.hostReply}</p>}
          {review.replyStatus === "rejected" && review.replyDecision && (
            <small>دلیل رد پاسخ · {review.replyDecision}</small>
          )}
        </div>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || invalid) return;
          const text = new FormData(e.currentTarget).get("text");
          setBusy(true);
          fail("");
          const ok = await run(
            admin ? "admin/reviews" : "reviews",
            { action, id, revision, text, rating: score || null },
            "PUT",
            undefined,
            fail,
          );
          setBusy(false);
          if (ok) done();
        }}
      >
        {action === "submit" && (
          <fieldset disabled={busy}>
            <legend>از اقامتتان چقدر راضی بودید؟</legend>
            <div className="rv-choose">
              {[1, 2, 3, 4, 5].map((i) => (
                <label key={i}>
                  <input
                    type="radio"
                    aria-label={fa(i) + " از ۵، " + scores[i]}
                    name="score"
                    value={i}
                    required
                    onChange={(e) => {
                      rate(i);
                      const check = e.target.form?.elements.namedItem("confirm") as HTMLInputElement | null;
                      if (check) check.checked = false;
                    }}
                  />
                  <Star size={24} fill={score >= i ? "currentColor" : "none"} />
                  {fa(i)}
                </label>
              ))}
            </div>
            <strong aria-live="polite">{scores[score]}</strong>
          </fieldset>
        )}
        <label>
          {withdrawing
            ? "دلیل پس گرفتن پاسخ"
            : writing
              ? "متن " + (action === "submit" ? "نظر" : "پاسخ")
              : admin
                ? "دلیل تصمیم برای نویسنده"
                : "شرح درخواست برای مدیر"}
          <textarea
            name="text"
            disabled={busy}
            value={message}
            onChange={(e) => {
              change(e.target.value);
              const check = e.target.form?.elements.namedItem("confirm") as HTMLInputElement | null;
              if (check) check.checked = false;
            }}
            required
            minLength={5}
            maxLength={writing ? 2000 : 500}
            placeholder={
              submitting
                ? "از نظافت، برخورد میزبان و تطابق اقامتگاه با عکس‌ها بنویسید. حداقل ۵ نویسه"
                : "حداقل ۵ نویسه"
            }
          />
        </label>
        {writing && (
          <>
            <div className="rv-bar">
              <button
                type="button"
                aria-expanded={preview}
                onClick={() => toggle(!preview)}
                disabled={!message.trim()}
              >
                {preview ? "بستن پیش‌نمایش" : submitting ? "پیش‌نمایش نظر" : "پیش‌نمایش پاسخ"}
              </button>
              <small>{fa(message.length)} از ۲٬۰۰۰ نویسه</small>
            </div>
            {preview && message.trim() && (
              <div className="rv-reply rv-preview">
                {submitting ? (
                  <div className="rv-bar">
                    <b>مسافر جامان</b>
                    {score > 0 && <Stars rating={score} />}
                  </div>
                ) : (
                  <b>پاسخ مالک</b>
                )}
                <p dir="auto">{message.trim()}</p>
              </div>
            )}
          </>
        )}
        <small>
          {withdrawing
            ? "پاسخ از صف بررسی خارج می‌شود. می‌توانید دوباره به این نظر پاسخ دهید."
            : writing
              ? submitting
                ? "برای هر رزرو یک نظر ثبت می‌شود. امتیاز پس از ثبت قابل تغییر نیست. نظر پس از تأیید مدیر بدون نام شما منتشر می‌شود. اطلاعات تماس ننویسید."
                : "پس از تأیید مدیر منتشر می‌شود. از درج اطلاعات تماس خودداری کنید."
              : admin
                ? "متن تصمیم به نویسنده نمایش داده می‌شود. اطلاعات محرمانه وارد نکنید."
                : "درخواست شما برای بررسی ارسال می‌شود."}
        </small>
        <label className="rv-check">
          <input name="confirm" required type="checkbox" />
          {submitting
            ? "متن و امتیاز را بررسی کردم و ثبت نهایی را تأیید می‌کنم."
            : "ثبت این اقدام را تأیید می‌کنم."}
        </label>
        {error && <strong role="alert">{error}</strong>}
        <div className="rv-tools">
          <button className="rv-primary" disabled={busy || invalid}>
            {busy ? "در حال ثبت…" : "تأیید و ثبت"}
          </button>
          <button type="button" disabled={busy} onClick={close}>
            انصراف
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function ReviewPanel({ data, run, read, details, stay, guestPage, bookingId }: Context) {
  const admin = data.me.role === "admin",
    host = data.me.role === "host",
    ownerView = !admin && !host && !stay;
  const manage = data.me.permissions?.includes("reviews.manage");
  const id =
    details && typeof window !== "undefined" ? new URLSearchParams(location.search).get("id") : null;
  const [result, set] = useState<Page>(),
    [error, fail] = useState(""),
    [notice, notify] = useState("");
  const [draft, edit] = useState<Draft>(),
    [tick, reload] = useState(0);
  const [property, choose] = useState("");
  const [q, search] = useState(""),
    [term, apply] = useState(""),
    [rating, rate] = useState(""),
    [status, filter] = useState(""),
    [issue, flag] = useState(""),
    [page, jump] = useState(1);
  const url = new URLSearchParams({ page: String(page) });
  for (const [k, v] of Object.entries({
    q: term,
    rating,
    status,
    issue,
    id,
    bookingId,
    stayId: stay?.id || property,
  }))
    if (v) url.set(k, v);
  const path = (admin ? "admin/reviews?" : "reviews?") + url;
  useEffect(() => {
    let live = true;
    fail("");
    read<Page>(path)
      .then((value) => {
        if (live) set(value);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [data, path, tick]);
  const refresh = () => reload((t) => t + 1);
  const reset = () => {
    search("");
    apply("");
    filter("");
    rate("");
    flag("");
    choose("");
    jump(1);
  };
  if (error)
    return (
      <section className="rv panel">
        <p role="alert">{error}</p>
        <button onClick={refresh}>تلاش مجدد</button>
        {guestPage && <a href="/account/reviews">همه نظرهای من</a>}
        {(admin || host) && <a href={host ? "/host/reviews" : "/admin/reviews"}>فهرست نظرات</a>}
      </section>
    );
  if (!result) return <p>در حال دریافت نظرات…</p>;
  const { rows, total, pending, appeals, reported, history, reviewed } = result;
  const eligible = ownerView
    ? data.bookings.filter(
        (b) =>
          (!bookingId || bookingId === b.id) &&
          b.status === "confirmed" &&
          b.departure < data.today &&
          !reviewed.includes(b.id),
      )
    : [];
  const trip = bookingId ? data.bookings.find((b) => b.id === bookingId) : undefined;
  const counts = result.ratingCounts ?? [];
  const publishedCount = counts.reduce((sum, n) => sum + n, 0);
  const stats = [
    [MessagesSquare, "کل نظرات", fa(total)],
    [Star, "میانگین منتشرشده", average(result.average)],
    [Clock3, host ? "پاسخ در صف بررسی" : "نیازمند بررسی", fa(pending)],
    [ShieldAlert, host ? "بدون پاسخ" : "گزارش تخلف", fa(host ? result.unanswered : reported)],
    [MessageSquareWarning, "اعتراض باز", fa(appeals)],
  ] as const;
  const action = (r: Row, k: string, caption = labels[k]) => (
    <button
      className={
        k.startsWith("publish") || k === "reply" ? "rv-primary" : k.startsWith("reject") ? "rv-danger" : ""
      }
      onClick={() =>
        edit({ review: r, action: k, id: r.id, revision: r.revision, title: r.title, caption })
      }
    >
      {caption}
    </button>
  );
  function controls(r: Row, reply: boolean) {
    const state = reply ? r.replyStatus : r.status,
      issue = reply ? r.replyIssue : r.issue;
    const suffix = reply ? "Reply" : "";
    return (
      <div className="rv-tools">
        {admin && manage && (
          <>
            {(!reply || r.status === "published") &&
              (state !== "published" || open(issue)) &&
              action(r, "publish" + suffix, state === "published" ? "رد گزارش و حفظ انتشار" : undefined)}
            {(state !== "rejected" || open(issue)) &&
              action(
                r,
                "reject" + suffix,
                state === "rejected"
                  ? "رد اعتراض و حفظ تصمیم"
                  : state === "published"
                    ? "توقف انتشار " + (reply ? "پاسخ" : "نظر")
                    : undefined,
              )}
          </>
        )}
        {host && !reply && r.status === "published" && !r.hostReply && action(r, "reply")}
        {host && !reply && state === "published" && !issue && action(r, "report")}
        {host && reply && !open(issue) && (
          <>
            {r.status === "published" &&
              (state === "pending" || state === "rejected") &&
              action(r, "editReply", state === "rejected" ? "اصلاح و ارسال مجدد" : "ویرایش پاسخ")}
            {state === "pending" && action(r, "withdrawReply")}
          </>
        )}
        {host && reply && state === "rejected" && !issue && action(r, "appealReply")}
        {ownerView && !reply && state === "rejected" && !issue && action(r, "appeal")}
        {ownerView &&
          reply &&
          state === "published" &&
          r.status === "published" &&
          !issue &&
          action(r, "reportReply")}
      </div>
    );
  }
  return (
    <section className={"rv " + (stay ? "rv-public" : "")} dir="rtl">
      <div className="rv-bar">
        {stay ? (
          <>
            <h3>نظرات مسافران</h3>
            <StayRating stay={stay} />
          </>
        ) : (
          <>
            {admin ? (
              <div>
                <small>مدیریت محتوا و عملیات / نظرات</small>
                <h1>{id ? "بررسی نظر و پاسخ" : "مدیریت نظرات و امتیازات"}</h1>
              </div>
            ) : (
              <h3>{host ? "بازخورد مسافران" : "نظرهای من"}</h3>
            )}
            <div className="rv-tools">
              {ownerView && (
                <a href={guestPage && !bookingId ? "/account/bookings" : "/account/reviews"}>
                  {guestPage && !bookingId ? "سفرهای من" : "همه نظرها و امتیازها"}
                </a>
              )}
              {id && (
                <a href={host ? "/host/reviews" : "/admin/reviews"}>
                  <ArrowRight />
                  همه نظرات
                </a>
              )}
              <button aria-label="به‌روزرسانی نظرات" onClick={refresh}>
                <RefreshCw />
              </button>
            </div>
          </>
        )}
      </div>
      {notice && <strong role="status">{notice}</strong>}
      {stay && publishedCount > 0 && (
        <div className="rv-dist" aria-label="توزیع امتیازها">
          <div>
            <b>{average(counts.reduce((sum, n, i) => sum + n * (i + 1), 0) / publishedCount)}</b>
            <small>از ۵ · {fa(publishedCount)} نظر</small>
            {!!rating && (
              <button
                onClick={() => {
                  rate("");
                  jump(1);
                }}
              >
                همه امتیازها
              </button>
            )}
          </div>
          <div>
            {[5, 4, 3, 2, 1].map((n) => (
              <button
                key={n}
                aria-label={"نظرهای " + fa(n) + " ستاره"}
                aria-pressed={rating === String(n)}
                disabled={!counts[n - 1]}
                onClick={() => {
                  rate(rating === String(n) ? "" : String(n));
                  jump(1);
                }}
              >
                {fa(n)} <Star fill="currentColor" />
                <span>
                  <i style={{ width: (100 * counts[n - 1]) / publishedCount + "%" }} />
                </span>
                {fa(counts[n - 1])}
              </button>
            ))}
          </div>
        </div>
      )}
      {!id && (admin || host) && (
        <div className="rv-stats">
          {stats.map(([Icon, label, count]) => (
            <div key={label}>
              <span>
                <Icon />
                {label}
              </span>
              <b>{count}</b>
            </div>
          ))}
        </div>
      )}
      {ownerView && (
        <div className="rv-box">
          <div className="rv-bar">
            <h3>
              <Star />
              {trip ? trip.title : "ثبت نظر برای سفرهای گذشته"}
            </h3>
            {trip ? (
              <a href={"/account/bookings/" + trip.id}>جزئیات رزرو</a>
            ) : (
              <span className="rv-badge published">{fa(eligible.length)} سفر در انتظار نظر شما</span>
            )}
          </div>
          {eligible.map((b) => (
            <div className="rv-bar rv-trip" key={b.id}>
              <div>
                <b>{b.title}</b>
                <small>
                  {date(b.arrival)} تا {date(b.departure)} · {fa(b.guests)} نفر · رزرو{" "}
                  <bdi>{b.id.slice(0, 8)}</bdi>
                </small>
              </div>
              <button
                className="rv-primary"
                onClick={() =>
                  edit({
                    action: "submit",
                    revision: 0,
                    id: b.id,
                    title: b.title + " · " + date(b.arrival) + " تا " + date(b.departure),
                    caption: "ثبت نظر و امتیاز",
                  })
                }
              >
                <Star />
                ثبت نظر
              </button>
            </div>
          ))}
          {!eligible.length && (
            <small>
              {trip && reviewed.includes(trip.id)
                ? "نظر شما برای این سفر ثبت شده است."
                : "بعد از روز خروج، برای هر رزرو تأییدشده می‌توانید یک نظر ثبت کنید."}
            </small>
          )}
        </div>
      )}
      <div className="rv-box">
        {!id && (admin || host || (guestPage && !bookingId)) && (
          <form
            className="rv-filters"
            onSubmit={(e) => {
              e.preventDefault();
              apply(q);
              jump(1);
            }}
          >
            {host && (
              <select
                aria-label="اقامتگاه"
                value={property}
                onChange={(e) => {
                  choose(e.target.value);
                  jump(1);
                }}
              >
                <option value="">همه اقامتگاه‌ها</option>
                {data.stays.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} · {s.city}
                  </option>
                ))}
              </select>
            )}
            <input
              aria-label="جست‌وجوی نظرات"
              placeholder="نام اقامتگاه یا متن نظر"
              value={q}
              maxLength={100}
              onChange={(e) => search(e.target.value)}
            />
            <select
              aria-label="امتیاز"
              value={rating}
              onChange={(e) => {
                rate(e.target.value);
                jump(1);
              }}
            >
              <option value="">همه امتیازها</option>
              {[5, 4, 3, 2, 1].map((x) => (
                <option key={x} value={x}>
                  {fa(x)} ستاره
                </option>
              ))}
            </select>
            <select
              aria-label="وضعیت نظر"
              value={status}
              onChange={(e) => {
                filter(e.target.value);
                jump(1);
              }}
            >
              <option value="">همه وضعیت‌ها</option>
              {(admin || ownerView) && <option value="pending">نظر در انتظار بررسی</option>}
              {host && (
                <>
                  <option value="unanswered">بدون پاسخ</option>
                  <option value="replyPublished">پاسخ منتشرشده</option>
                  <option value="replyRejected">پاسخ ردشده</option>
                </>
              )}
              {!ownerView && <option value="reply">پاسخ در انتظار بررسی</option>}
              <option value="published">{host ? "نظر منتشرشده" : "منتشر شده"}</option>
              <option value="rejected">{host ? "نظر ردشده" : "رد شده"}</option>
            </select>
            <select
              aria-label="پیگیری"
              value={issue}
              onChange={(e) => {
                flag(e.target.value);
                jump(1);
              }}
            >
              <option value="">همه پیگیری‌ها</option>
              <option value="report">گزارش تخلف</option>
              <option value="appeal">اعتراض باز</option>
              <option value="closed">رسیدگی شده</option>
            </select>
            <button className="rv-primary">
              <Search />
              جست‌وجو
            </button>
            <button type="button" onClick={reset}>
              پاک کردن
            </button>
          </form>
        )}
        {admin && !id && (
          <div className="rv-line rv-head">
            <span>اقامتگاه و نظر مسافر</span>
            <span>امتیاز</span>
            <span>وضعیت نظر</span>
            <span>پاسخ و پیگیری</span>
            <span>عملیات</span>
          </div>
        )}
        {rows.map((r) =>
          admin && !id ? (
            <div key={r.id} className="rv-line">
              <div>
                <b>{r.title}</b>
                <p>{r.body}</p>
                <small>{stamp(r.createdUtc)}</small>
              </div>
              <Stars rating={r.rating} />
              <Badge value={r.status} />
              <div>
                {r.replyStatus && <small>پاسخ · {states[r.replyStatus]}</small>}
                <Badge value={r.issue} />
                <Badge value={r.replyIssue} />
                {!r.replyStatus && !r.issue && !r.replyIssue && "—"}
              </div>
              <a href={"/admin/reviews/details?id=" + r.id}>
                بررسی
                <ChevronLeft />
              </a>
            </div>
          ) : (
            <article className="rv-post" key={r.id}>
              <div className="rv-bar">
                <h3>{stay ? "مسافر جامان" : r.title}</h3>
                <Stars rating={r.rating} />
              </div>
              <div className="rv-tools">
                <small>{stamp(r.createdUtc)}</small>
                {host && r.status === "published" && !r.hostReply && (
                  <span className="rv-badge pending">بدون پاسخ</span>
                )}
                {ownerView && (
                  <a href={"/account/bookings/" + r.bookingId}>
                    رزرو <bdi>{r.bookingId.slice(0, 8)}</bdi>
                  </a>
                )}
                {host && !id && <a href={"/host/reviews/details?id=" + r.id}>جزئیات نظر</a>}
                {host && id && (
                  <a href={"/reservations/" + r.bookingId}>
                    رزرو <bdi>{r.bookingId.slice(0, 8)}</bdi>
                  </a>
                )}
                {!stay && <Badge value={r.status} />}
                <Badge value={r.issue} />
              </div>
              {admin && (
                <div className="rv-meta">
                  <span>مسافر · {r.guest}</span>
                  <span>مالک · {r.owner}</span>
                  <span>نسخه · {fa(r.revision)}</span>
                  <span>شناسه نظر · {r.id}</span>
                  <span>شناسه رزرو · {r.bookingId}</span>
                </div>
              )}
              <p>{r.body}</p>
              {r.decision && <small>تصمیم مدیر · {r.decision}</small>}
              {!stay && controls(r, false)}
              {r.hostReply && (
                <div className="rv-reply">
                  <div className="rv-tools">
                    <b>پاسخ مالک</b>
                    {r.repliedUtc && <small>{stamp(r.repliedUtc)}</small>}
                    {!stay && <Badge value={r.replyStatus} />}
                    <Badge value={r.replyIssue} />
                  </div>
                  <p>{r.hostReply}</p>
                  {host && r.status !== "published" && (
                    <small>این نظر و پاسخ آن در صفحه اقامتگاه نمایش داده نمی‌شوند.</small>
                  )}
                  {host && r.replyStatus === "pending" && (
                    <small>پاسخ برای بررسی ارسال شده و هنوز برای مسافران قابل مشاهده نیست.</small>
                  )}
                  {r.replyDecision && <small>تصمیم مدیر · {r.replyDecision}</small>}
                  {!stay && controls(r, true)}
                </div>
              )}
            </article>
          ),
        )}
        {!rows.length && !(trip && eligible.length) && (
          <p>{stay ? "هنوز نظری منتشر نشده است." : "نظری برای نمایش وجود ندارد."}</p>
        )}
        {total > 10 && (
          <div className="rv-bar">
            <button disabled={result.page === 1} onClick={() => jump(result.page - 1)}>
              قبلی
            </button>
            صفحه {fa(result.page)} از {fa(Math.ceil(total / 10))}
            <button disabled={result.page * 10 >= total} onClick={() => jump(result.page + 1)}>
              بعدی
            </button>
          </div>
        )}
      </div>
      {admin && id && (
        <div className="rv-box">
          <h3>
            <History />
            سوابق، گزارش‌ها و اعتراض‌ها
          </h3>
          {history.map((h) => (
            <div className="rv-post" key={h.revision}>
              <div className="rv-bar">
                <b>
                  {labels[h.action.slice(7)]} · {h.actor}
                </b>
                <small>{stamp(h.atUtc)}</small>
              </div>
              {h.reason && <p>{h.reason}</p>}
            </div>
          ))}
          {!history.length && <small>سابقه‌ای ثبت نشده است.</small>}
        </div>
      )}
      {draft && (
        <Editor
          draft={draft}
          admin={admin}
          run={run}
          close={() => edit(undefined)}
          done={() => {
            edit(undefined);
            if (draft.action === "submit") reset();
            notify(
              draft.action === "submit"
                ? "نظر و امتیاز شما ثبت شد و در انتظار بررسی مدیر است."
                : draft.action === "withdrawReply"
                  ? "پاسخ از صف بررسی خارج شد."
                  : draft.action === "editReply" || draft.action === "reply"
                    ? "پاسخ برای بررسی مدیر ارسال شد."
                    : "درخواست با موفقیت ثبت شد.",
            );
            refresh();
          }}
        />
      )}
    </section>
  );
}
