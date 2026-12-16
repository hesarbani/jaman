import {FilterRows} from "../../../../../Web/ListFilters";
import { useEffect, useRef, useState } from "react";
import {
  UserRoundCheck,
  Users,
  ShieldCheck,
  House,
  PauseCircle,
  PlayCircle,
  History,
  Search,
  ArrowUpDown,
  Eye,
  X,
  Star,
  SlidersHorizontal,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
} from "lucide-react";
import { fa, date, money } from "../../../../../Shared/stays";
import type { Props } from "../../../../../Web/ui";
import "./hosts.css";

type Host = {
  id: string;
  name: string;
  businessName: string | null;
  enabled: boolean;
  verification: string;
  joinedUtc: string;
  revision: number;
  suspended: boolean;
  rating: number | null;
  reviewCount: number;
};
type Decision = { actorId: string; atUtc: string; suspended: boolean; reason: string };
type Directory = { items: Host[]; canModerate: boolean };
type Model = Pick<Props, "data" | "read" | "run">;
const checks: Record<string, string> = {
  none: "ثبت نشده",
  pending: "در انتظار بررسی",
  approved: "تأیید شده",
  rejected: "رد شده",
};
import {listText as normalize} from "../../../../../Shared/stays";
const profileUrl = (id: string, section = "overview") =>
  "/users/" + encodeURIComponent(id) + "?from=hosts&section=" + section;
function HostDialog({
  host,
  history,
  close,
  run,
  read,
  data,
  success,
}: { host: Host; history: boolean; close: () => void; success: () => void } & Model) {
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [busy, wait] = useState(false);
  const [events, setEvents] = useState<Decision[]>();
  const [error, warn] = useState("");
  const path = "admin/hosts/" + encodeURIComponent(host.id);
  const action = host.suspended ? "رفع تعلیق" : "تعلیق میزبانی";
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    let live = true;
    if (history)
      read<Decision[]>(path + "/history")
        .then((rows) => {
          if (live) setEvents(rows);
        })
        .catch((e) => {
          if (live) warn(e.message);
        });
    return () => {
      live = false;
      el.close();
    };
  }, [history, path]);
  return (
    <dialog
      className="host-dialog"
      ref={ref}
      aria-labelledby="host-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="row">
        <h2 id="host-dialog-title">{history ? "تاریخچه میزبانی" : action}</h2>
        <button aria-label="بستن" disabled={busy} onClick={close}>
          <X />
        </button>
      </div>
      <strong>
        {host.name} · <bdi>{host.id}</bdi>
      </strong>
      {history ? (
        <>
          <p>۲۰ تصمیم اخیر مدیران دربارهٔ تعلیق و رفع تعلیق</p>
          {!error && !events && <p role="status">در حال دریافت…</p>}
          {events?.length === 0 && <p>تصمیمی ثبت نشده است.</p>}
          <FilterRows rows={events??[]} label="مدیر، دلیل یا نوع تصمیم" values={row=>[row.reason,row.suspended?'تعلیق میزبانی':'رفع تعلیق',row.actorId,data.people.find(p=>p.id===row.actorId)?.name]}>{(row, i) => (
            <article key={i}>
              <b>{row.suspended ? "تعلیق میزبانی" : "رفع تعلیق"}</b>
              <small>
                {data.people.find((p) => p.id === row.actorId)?.name || row.actorId} ·{" "}
                {new Date(row.atUtc.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
                  timeZone: "Asia/Tehran",
                })}
              </small>
              <p>{row.reason}</p>
            </article>
          )}</FilterRows>
        </>
      ) : (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || reason.trim().length < 5) return;
            wait(true);
            warn("");
            const ok = await run(
              path + "/status",
              { reason: reason.trim(), suspended: !host.suspended, revision: host.revision },
              "PUT",
            );
            if (ok) success();
            else {
              wait(false);
              warn("تغییر وضعیت تأیید نشد. پنجره را ببندید و فهرست را تازه کنید.");
            }
          }}
        >
          <p>
            {host.suspended
              ? "آگهی‌های منتشرشده دوباره رزرو می‌پذیرند."
              : "همهٔ اقامتگاه‌های این مالک از جست‌وجو خارج می‌شوند. رزرو جدید، ثبت و ویرایش اقامتگاه و تغییر قیمت متوقف می‌شود. رزروهای قبلی محفوظ می‌مانند."}
          </p>
          <label>
            دلیل {action}
            <textarea
              autoFocus
              required
              minLength={5}
              maxLength={500}
              placeholder="حداقل ۵ نویسه بنویسید"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <small>دلیل و نام مدیر در تاریخچه ثبت می‌شود و به مالک اطلاع داده می‌شود.</small>
          <div className="row">
            <button type="button" onClick={close} disabled={busy}>
              انصراف
            </button>
            <button
              type="submit"
              className={host.suspended ? "primary" : "danger"}
              disabled={busy || reason.trim().length < 5}
            >
              {busy ? "در حال ثبت…" : "تأیید " + action}
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}

export default function Hosts({ data, read, run }: Model) {
  const can = (k: string) => data.me.permissions?.includes(k);
  const properties = can("stays.review"),
    finance = properties && can("bookings.read");
  const profile = (id: string, section?: string) =>
    can("users.read") ? profileUrl(id, section) : undefined;
  const [directory, show] = useState<Directory>();
  const [error, warn] = useState("");
  const [attempt, retry] = useState(0);
  const [q, search] = useState("");
  const [status, filter] = useState("all");
  const [verification, verify] = useState("");
  const [sort, order] = useState("name");
  const [page, go] = useState(0);
  const [dialog, open] = useState<{ host: Host; history: boolean }>();
  const [message, notify] = useState("");
  useEffect(() => {
    let live = true;
    warn("");
    read<Directory>("admin/hosts")
      .then((d) => {
        if (live) show(d);
      })
      .catch((e) => {
        if (live) warn(e.message);
      });
    return () => {
      live = false;
    };
  }, [data, attempt]);
  if (error)
    return (
      <section className="panel row" role="alert">
        {error}
        <button onClick={() => retry(attempt + 1)}>تلاش دوباره</button>
      </section>
    );
  if (!directory)
    return (
      <div role="status" className="panel">
        در حال دریافت فهرست مالکان…
      </div>
    );
  const rows = directory.items.map((host) => {
    const stays = data.stays.filter((s) => s.owner === host.id);
    const ids = new Set(stays.map((s) => s.id));
    const bookings = data.bookings.filter((b) => ids.has(b.stayId));
    const confirmed = bookings.filter((b) => b.status === "confirmed");
    return {
      ...host,
      stays,
      bookings,
      confirmed,
      active: host.enabled && !host.suspended,
      published: stays.filter((s) => s.status === "published").length,
      total: confirmed.reduce((n, b) => n + b.totalIrr, 0),
    };
  });
  const cards = [
    ["all", "همه مالکان", Users, rows.length],
    ["active", "میزبانی فعال", UserRoundCheck, rows.filter((r) => r.active).length],
    ["verified", "احراز شده", ShieldCheck, rows.filter((r) => r.verification === "approved").length],
    ["pending", "در انتظار احراز", History, rows.filter((r) => r.verification === "pending").length],
    ["suspended", "تعلیق شده", PauseCircle, rows.filter((r) => r.suspended).length],
  ] as const;
  const matches = rows
    .filter(
      (h) =>
        (status === "all" ||
          (status === "active" && h.active) ||
          (status === "suspended" && h.suspended) ||
          (status === "verified" && h.verification === "approved") ||
          (status === "pending" && h.verification === "pending")) &&
        (!verification || h.verification === verification) &&
        normalize(
          [h.name, h.businessName, h.id, ...h.stays.flatMap((s) => [s.title, s.city])].join(" "),
        ).includes(normalize(q)),
    )
    .sort((a, b) =>
      sort === "properties"
        ? b.stays.length - a.stays.length
        : sort === "confirmed"
          ? b.confirmed.length - a.confirmed.length
          : sort === "amount"
            ? b.total - a.total
            : sort === "new"
              ? b.joinedUtc.localeCompare(a.joinedUtc)
              : a.name.localeCompare(b.name, "fa"),
    );
  const last = Math.max(0, Math.ceil(matches.length / 10) - 1),
    index = Math.min(page, last);
  function clear() {
    filter("all");
    verify("");
    search("");
    order("name");
    go(0);
  }
  return (
    <div className="hosts stack">
      <div className="hosts-cards">
        {cards.map(([key, label, Icon, n]) => (
          <button
            key={key}
            aria-pressed={status === key}
            onClick={() => {
              filter(key);
              verify("");
              go(0);
            }}
          >
            <Icon />
            <span>{label}</span>
            <b>{fa(n)}</b>
          </button>
        ))}
      </div>
      <section className="panel">
        <div className="hosts-filters">
          <label className="search">
            <Search />
            <input
              type="search"
              aria-label="جست‌وجوی مالک"
              value={q}
              placeholder={properties ? "نام، شناسه، اقامتگاه یا شهر" : "نام یا شناسه"}
              onChange={(e) => {
                search(e.target.value);
                go(0);
              }}
            />
          </label>
          <label>
            <SlidersHorizontal />
            <select
              aria-label="وضعیت احراز"
              value={verification}
              onChange={(e) => {
                verify(e.target.value);
                if (status === "verified" || status === "pending") filter("all");
                go(0);
              }}
            >
              <option value="">همه وضعیت‌های احراز</option>
              {Object.entries(checks).map(([v, l]) => (
                <option value={v} key={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label>
            <ArrowUpDown />
            <select
              aria-label="مرتب‌سازی"
              value={sort}
              onChange={(e) => {
                order(e.target.value);
                go(0);
              }}
            >
              <option value="name">نام مالک</option>
              <option value="new">تازه‌ترین عضویت</option>
              {properties && <option value="properties">بیشترین اقامتگاه</option>}
              {finance && <option value="confirmed">بیشترین رزرو قطعی</option>}
              {finance && <option value="amount">بیشترین ارزش رزرو</option>}
            </select>
          </label>
          <button onClick={clear}>پاک کردن فیلترها</button>
        </div>
        {message && (
          <div role="status" className="host-note">
            {message}
            <button aria-label="بستن پیام" onClick={() => notify("")}>
              <X />
            </button>
          </div>
        )}
        {!directory.canModerate && (
          <p className="host-note">
            <ShieldAlert />
            مجوز تغییر وضعیت میزبانی برای این حساب فعال نیست.
          </p>
        )}
        <table>
          <caption>فهرست مالکان و عملکرد میزبانی</caption>
          <thead>
            <tr>
              {[
                "مالک",
                "وضعیت",
                "احراز هویت",
                "اقامتگاه‌ها",
                "رزرو قطعی",
                "ارزش رزروها",
                "امتیاز",
                "عملیات",
              ].map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matches.slice(index * 10, index * 10 + 10).map((h) => (
              <tr key={h.id}>
                <td>
                  <a className="host-name" href={profile(h.id)}>
                    <i>
                      {h.name
                        .trim()
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((s) => s[0])
                        .join(" ")}
                    </i>
                    <span>
                      {h.name}
                      <small>
                        <bdi>{h.id}</bdi> · {date(h.joinedUtc)}
                      </small>
                      {h.businessName && <small>{h.businessName}</small>}
                    </span>
                  </a>
                </td>
                <td data-label="وضعیت">
                  <span className={"host-flag " + (h.active ? "active" : "paused")}>
                    {h.suspended ? "تعلیق شده" : h.enabled ? "فعال" : "غیرفعال"}
                  </span>
                </td>
                <td data-label="احراز هویت">
                  <span className={"host-flag " + h.verification}>
                    {checks[h.verification] || "نامشخص"}
                  </span>
                </td>
                <td data-label="اقامتگاه‌ها">
                  {properties ? (
                    <>
                      <a href={profile(h.id, "properties")}>
                        <House />
                        {fa(h.stays.length)} واحد
                      </a>
                      <small>{fa(h.active ? h.published : 0)} قابل عرضه</small>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td data-label="رزرو قطعی">
                  {finance ? (
                    <a href={profile(h.id, "hosted")}>
                      <CalendarCheck />
                      {fa(h.confirmed.length)} از {fa(h.bookings.length)}
                    </a>
                  ) : (
                    "—"
                  )}
                </td>
                <td data-label="ارزش رزروها">
                  {finance ? <a href={profile(h.id, "reports")}>{money(h.total)}</a> : "—"}
                </td>
                <td data-label="امتیاز">
                  {h.rating == null ? (
                    <small>بدون نظر</small>
                  ) : (
                    <span className="host-rating">
                      <Star />
                      {h.rating.toLocaleString("fa-IR", { maximumFractionDigits: 1 })} ({fa(h.reviewCount)})
                    </span>
                  )}
                </td>
                <td>
                  <div className="host-actions">
                    {can("users.read") && (
                      <a href={profile(h.id)} aria-label={"جزئیات " + h.name} title="جزئیات مالک">
                        <Eye />
                      </a>
                    )}
                    {directory.canModerate && (
                      <>
                        <button
                          aria-label={"تاریخچه " + h.name}
                          title="تاریخچه میزبانی"
                          onClick={() => open({ host: h, history: true })}
                        >
                          <History />
                        </button>
                        <button
                          disabled={!h.enabled}
                          className={h.suspended ? "resume" : "pause"}
                          aria-label={(h.suspended ? "رفع تعلیق " : "تعلیق ") + h.name}
                          title={h.suspended ? "رفع تعلیق" : "تعلیق میزبانی"}
                          onClick={() => open({ host: h, history: false })}
                        >
                          {h.suspended ? <PlayCircle /> : <PauseCircle />}
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!matches.length && (
          <div className="empty">
            مالکی با این مشخصات پیدا نشد. <button onClick={clear}>نمایش همه</button>
          </div>
        )}
        <div className="host-footer">
          <span>{fa(matches.length)} مالک</span>
          <div>
            <button disabled={!index} aria-label="صفحه قبل" onClick={() => go(index - 1)}>
              <ChevronRight />
            </button>{" "}
            {fa(index + 1)} از {fa(last + 1)}{" "}
            <button disabled={index >= last} aria-label="صفحه بعد" onClick={() => go(index + 1)}>
              <ChevronLeft />
            </button>
          </div>
        </div>
        <small>
          ارزش رزروها مجموع مبالغ رزروهای تأییدشده در تمام دوره‌هاست. فقط نظرهای منتشرشده در امتیاز حساب
          می‌شوند.
        </small>
      </section>
      {dialog && (
        <HostDialog
          {...dialog}
          data={data}
          read={read}
          run={run}
          close={() => open(undefined)}
          success={() => {
            notify("وضعیت میزبانی " + dialog.host.name + " به‌روز شد.");
            open(undefined);
            retry(attempt + 1);
          }}
        />
      )}
    </div>
  );
}
