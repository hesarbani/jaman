import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Clock3,
  MonitorSmartphone,
  Monitor,
  Smartphone,
  ShieldOff,
  Search,
  X,
  ChevronLeft,
  ChevronRight,
  LogOut,
  SlidersHorizontal,
  ShieldCheck,
} from "lucide-react";
import { fa, roles, type Role } from "../../../../../Shared/stays";
import type { Props } from "../../../../../Web/ui";
import "./security.css";

type Context = Pick<Props, "data" | "read" | "run" | "logout">;
type Login = {
  id: string;
  userId: string;
  name: string;
  role: Role;
  device: string;
  platform: string;
  client: string;
  startedUtc: string | null;
  lastSeenUtc: string | null;
  expiresUtc: string;
  revokedUtc: string | null;
  endKind: string | null;
  endedBy: string | null;
  endReason: string | null;
  current: boolean;
  canEnd: boolean;
  activeOnDevice: number;
};
type Page = {
  items: Login[];
  size: number;
  total: number;
  active: number;
  revoked: number;
  devices: number;
  matches: number;
  nowUtc: string;
};
const states = { all: "همه نشست‌ها", active: "فعال", revoked: "پایان‌یافته", expired: "منقضی" };
const captions: Record<string, string> = {
  status: "تغییر وضعیت حساب",
  logout: "خروج کاربر",
  session: "لغو نشست",
  device: "خروج از دستگاه",
  account: "خروج گروهی",
};
const scopes = { session: "فقط این نشست", device: "این دستگاه", account: "همه دستگاه‌ها" };
const platforms = ["Windows", "Android", "iOS", "macOS", "Linux", "Other"];
const utc = (v: string) => new Date(v.endsWith("Z") ? v : v + "Z");
const stamp = (v: string | null) =>
  v
    ? utc(v).toLocaleString("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "short", timeStyle: "short" })
    : "ثبت نشده";
const statusOf = (s: Login, now: string) =>
  s.revokedUtc ? "revoked" : utc(s.expiresUtc) <= utc(now) ? "expired" : "active";
const platform = (v: string) => (v === "Other" ? "نامشخص" : v);
function Device({ item: s }: { item: Login }) {
  const Icon = ["Android", "iOS"].includes(s.platform) ? Smartphone : Monitor;
  return (
    <div className="ss-device">
      <Icon />
      <div>
        <b>{s.client === "Jaman" ? "اپ جامان" : platform(s.client)}</b>
        <small>
          {platform(s.platform)}{" "}
          {s.device && (
            <>
              {" "}
              · <bdi>{s.device.slice(0, 6)}</bdi>
            </>
          )}
        </small>
      </div>
    </div>
  );
}
export default function SecurityPanel({ data, read, run, logout }: Context) {
  const [user, byUser] = useState(new URLSearchParams(location.search).get("userId") || "");
  const [group, groupByDevice] = useState(false);
  const [device, byDevice] = useState("");
  const [status, filter] = useState<keyof typeof states>("all");
  const [os, choose] = useState("");
  const [q, search] = useState("");
  const [page, go] = useState(1);
  const [result, set] = useState<Page>();
  const [attempt, retry] = useState(0);
  const [error, fail] = useState("");
  const [notice, announce] = useState("");
  const [item, open] = useState<Login>();
  const [busy, wait] = useState(true);
  const query = new URLSearchParams({
    userId: user,
    group: String(group),
    platform: os,
    status: status === "all" ? "" : status,
    q,
    page: String(page),
  });
  if (device) query.set("device", device);
  const path = "admin/sessions?" + query;
  useEffect(() => {
    let live = true;
    wait(true);
    fail("");
    const timer = setTimeout(
      () =>
        read<Page>(path)
          .then((value) => {
            if (!live) return;
            if (!value.items.length && page > 1) go(1);
            else set(value);
          })
          .catch((e) => {
            if (live) fail(e.message);
          })
          .finally(() => {
            if (live) wait(false);
          }),
      220,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [data, path, attempt]);
  function reset() {
    search("");
    choose("");
    filter("all");
    byUser("");
    byDevice("");
    groupByDevice(false);
    go(1);
    if (location.search) window.history.replaceState(null, "", location.pathname);
  }
  function focus(s: Login, group: boolean) {
    reset();
    open(undefined);
    byUser(s.userId);
    if (group) byDevice(s.id);
  }
  const pages = result ? Math.max(1, Math.ceil(result.matches / result.size)) : 1;
  const counts = {
    all: result?.total,
    active: result?.active,
    revoked: result?.revoked,
    expired: result ? Math.max(0, result.total - result.revoked - result.active) : undefined,
  };
  return (
    <div className="ss stack">
      <div className="ss-cards" role="group" aria-label="وضعیت نشست">
        {(Object.keys(states) as (keyof typeof states)[]).map((k, i) => {
          const Icon = [MonitorSmartphone, Activity, ShieldOff, Clock3][i];
          return (
            <button
              key={k}
              className={"ss-" + k}
              aria-pressed={status === k}
              onClick={() => {
                groupByDevice(false);
                filter(k);
                go(1);
              }}
            >
              <Icon />
              {states[k]}
              <b>{counts[k] === undefined ? "–" : fa(counts[k])}</b>
            </button>
          );
        })}
      </div>
      {notice && (
        <p role="status" className="ss-note">
          {notice}
        </p>
      )}
      <section className="panel">
        <div className="ss-filters">
          <label className="search">
            <Search />
            <input
              type="search"
              aria-label="جست‌وجوی نشست"
              placeholder="نام، شناسه کاربر یا مرورگر"
              maxLength={100}
              value={q}
              onChange={(e) => {
                search(e.target.value);
                go(1);
              }}
            />
          </label>
          <label>
            <SlidersHorizontal />
            <select
              aria-label="سیستم‌عامل"
              value={os}
              onChange={(e) => {
                choose(e.target.value);
                go(1);
              }}
            >
              <option value="">همه سیستم‌عامل‌ها</option>
              {platforms.map((v) => (
                <option key={v} value={v}>
                  {platform(v)}
                </option>
              ))}
            </select>
          </label>
          {(q || os || status !== "all" || user) && (
            <button onClick={reset}>
              <X />
              پاک کردن فیلترها
            </button>
          )}
        </div>
        {user && (
          <p className="ss-note">
            {device ? "نشست‌های این دستگاه" : "نشست‌های حساب"} · <bdi>{user}</bdi>
          </p>
        )}
        {error ? (
          <p role="alert">
            {error} <button onClick={() => retry((i) => i + 1)}>تلاش مجدد</button>
          </p>
        ) : !result ? (
          <p role="status">دریافت نشست‌ها…</p>
        ) : (
          <>
            <div className="ss-summary">
              <b>
                {fa(result.matches)} {group ? "دستگاه فعال" : "نشست"}
              </b>
              <button
                className="ss-group"
                aria-pressed={group}
                disabled={busy}
                onClick={() => {
                  groupByDevice(!group);
                  filter(group ? "all" : "active");
                  go(1);
                }}
              >
                <MonitorSmartphone />
                {group ? "بازگشت به نشست‌ها" : "نمای دستگاه‌های فعال (" + fa(result.devices) + ")"}
              </button>
              <small>{busy ? "به‌روزرسانی…" : "زمان‌ها به وقت تهران"}</small>
            </div>
            <div className="ss-table" aria-busy={busy}>
              <div className="ss-row ss-head">
                <b>کاربر</b>
                <b>دستگاه و مرورگر</b>
                <b>آخرین فعالیت</b>
                <b>{group ? "نشست‌های فعال" : "وضعیت"}</b>
                <b>عملیات</b>
              </div>
              {result.items.map((s) => {
                const state = statusOf(s, result.nowUtc);
                return (
                  <article className="ss-row" key={s.id}>
                    <button className="ss-name" disabled={busy} onClick={() => focus(s, false)}>
                      <b>{s.name}</b>
                      <small>
                        {roles[s.role]} · <bdi>{s.userId}</bdi>
                      </small>
                    </button>
                    <Device item={s} />
                    <div className="ss-time">
                      <small>آخرین فعالیت</small>
                      {stamp(s.lastSeenUtc)}
                      {s.current && <strong>نشست شما</strong>}
                    </div>
                    <div>
                      <span className={"ss-state ss-" + state}>
                        {group ? fa(s.activeOnDevice) + " نشست" : states[state]}
                      </span>
                    </div>
                    <button
                      className="ss-open"
                      disabled={busy}
                      onClick={() => {
                        announce("");
                        if (group) focus(s, true);
                        else open(s);
                      }}
                    >
                      {group ? "نشست‌ها" : "جزئیات"}
                      <ChevronLeft />
                    </button>
                  </article>
                );
              })}
              {!result.items.length && <p className="ss-empty">موردی برای این فیلتر پیدا نشد.</p>}
            </div>
            {pages > 1 && (
              <div className="ss-pages">
                <button disabled={busy || page === 1} onClick={() => go(page - 1)}>
                  <ChevronRight />
                  قبلی
                </button>
                صفحه {fa(page)} از {fa(pages)}
                <button disabled={busy || page >= pages} onClick={() => go(page + 1)}>
                  بعدی
                  <ChevronLeft />
                </button>
              </div>
            )}
            <small className="ss-help">
              نام دستگاه از اطلاعات مرورگر یا اپ به دست می‌آید. هر مرورگر می‌تواند چند نشست داشته باشد. نقش
              و مجوزها در هر درخواست دوباره بررسی می‌شوند.
            </small>
          </>
        )}
      </section>
      {item && result && (
        <SessionDetails
          item={item}
          now={result.nowUtc}
          run={run}
          data={data}
          logout={logout}
          focus={focus}
          close={(done) => {
            open(undefined);
            if (done) {
              announce("نشست‌های انتخاب‌شده پایان یافتند.");
              retry((i) => i + 1);
            }
          }}
        />
      )}
    </div>
  );
}
function SessionDetails({
  item: s,
  now,
  data,
  run,
  logout,
  focus,
  close,
}: Pick<Context, "run" | "logout" | "data"> & {
  item: Login;
  now: string;
  focus: (s: Login, device: boolean) => void;
  close: (done?: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [scope, choose] = useState<keyof typeof scopes>("session");
  const [reason, write] = useState("");
  const [confirmed, confirm] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const state = statusOf(s, now);
  const valid = confirmed && reason.trim().length >= 5;
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  const actor = data.people.find((p) => p.id === s.endedBy)?.name || s.endedBy;
  return (
    <dialog
      className="ss-dialog"
      ref={ref}
      aria-labelledby="ss-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <ShieldCheck />
        <h2 id="ss-title">جزئیات نشست</h2>
        <button aria-label="بستن" disabled={busy} onClick={() => close()}>
          <X />
        </button>
      </header>
      <div className="ss-person">
        <div>
          <b>{s.name}</b>
          <small>
            {roles[s.role]} · <bdi>{s.userId}</bdi>
          </small>
        </div>
        <span className={"ss-state ss-" + state}>{states[state]}</span>
      </div>
      <Device item={s} />
      <dl>
        {[
          ["شروع نشست", stamp(s.startedUtc)],
          ["آخرین فعالیت", stamp(s.lastSeenUtc)],
          ["انقضا", stamp(s.expiresUtc)],
          ["شناسه دستگاه", s.device || "نامشخص"],
          ["شناسه نشست", s.id],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <bdi>{value}</bdi>
            </dd>
          </div>
        ))}
      </dl>
      <div className="ss-links">
        <button className="link" disabled={busy} onClick={() => focus(s, false)}>
          نشست‌های کاربر
        </button>
        {s.device && (
          <button className="link" disabled={busy} onClick={() => focus(s, true)}>
            نشست‌های دستگاه
          </button>
        )}
        {s.role === "admin" && data.me.permissions?.includes("audit.read") && !busy && (
          <a href={"/admin/activity?actorId=" + encodeURIComponent(s.userId)}>گزارش فعالیت مدیر</a>
        )}
        {data.me.permissions?.includes("users.read") && !busy && (
          <a href={"/users/" + encodeURIComponent(s.userId)}>پرونده کاربر</a>
        )}
      </div>
      {s.revokedUtc && (
        <section className="ss-note">
          <b>{captions[s.endKind || ""] || "نشست لغو شده"}</b> · {stamp(s.revokedUtc)}
          <p>{actor && "توسط " + actor}</p>
          {s.endReason}
        </section>
      )}
      {s.current && (
        <div className="ss-note">
          این نشست فعلی شماست.{" "}
          <button onClick={logout}>
            <LogOut />
            خروج از حساب
          </button>
        </div>
      )}
      {!s.current && state === "active" && !s.canEnd && <p>اجازهٔ پایان دادن به این نشست را ندارید.</p>}
      {s.canEnd && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!valid || busy) return;
            wait(true);
            fail("");
            const ok = await run(
              "admin/sessions/revoke",
              { id: s.id, scope, reason: reason.trim() },
              "PUT",
              undefined,
              fail,
            );
            wait(false);
            if (ok) close(true);
          }}
        >
          <fieldset disabled={busy}>
            <legend>پایان دسترسی</legend>
            <div className="ss-scopes">
              {(Object.keys(scopes) as (keyof typeof scopes)[])
                .filter((k) => k !== "device" || s.device)
                .map((k) => (
                  <button
                    type="button"
                    key={k}
                    aria-pressed={k === scope}
                    onClick={() => {
                      choose(k);
                      confirm(false);
                    }}
                  >
                    {scopes[k]}
                  </button>
                ))}
            </div>
            <p>
              {scope === "session"
                ? "فقط این نشست پایان می‌یابد."
                : scope === "device"
                  ? "همه نشست‌های فعال این حساب روی این دستگاه پایان می‌یابند."
                  : "همه نشست‌های فعال این حساب در جامان پایان می‌یابند."}{" "}
              {s.userId === data.me.id && scope !== "session" && "نشست فعلی شما حفظ می‌شود."} ورود دوباره
              امکان‌پذیر است.
            </p>
            <label>
              دلیل لغو
              <textarea
                rows={2}
                required
                maxLength={500}
                placeholder="۵ تا ۵۰۰ نویسه، بدون اطلاعات حساس"
                value={reason}
                onChange={(e) => {
                  write(e.target.value);
                  confirm(false);
                }}
              />
            </label>
            <label className="ss-confirm">
              <input type="checkbox" checked={confirmed} onChange={(e) => confirm(e.target.checked)} />
              پایان دسترسی انتخاب‌شده را تأیید می‌کنم.
            </label>
          </fieldset>
          {error && (
            <p role="alert">
              {error}
              {error.includes("چندمرحله") && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await (await import("../../../../../Web/identity")).beginLogin("/admin/security");
                    } catch {
                      fail("اتصال به سرویس ورود ممکن نیست.");
                    }
                  }}
                >
                  ورود دوباره
                </button>
              )}
            </p>
          )}
          <footer>
            <button type="submit" className="ss-danger" disabled={!valid || busy}>
              <LogOut />
              {busy ? "در حال ثبت…" : "پایان دسترسی"}
            </button>
            <button type="button" disabled={busy} onClick={() => close()}>
              انصراف
            </button>
          </footer>
        </form>
      )}
    </dialog>
  );
}
