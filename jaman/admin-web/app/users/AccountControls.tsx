import {FilterRows} from "../../../../Web/ListFilters";
import { useEffect, useRef, useState } from "react";
import { ShieldCheck, Ban, Clock3, Users, History, X, Shield } from "lucide-react";
import type { Props } from "../../../../Web/ui";
import { fa } from "../../../../Shared/stays";
import "./accounts.css";

const labels = { active: "فعال", suspended: "معلق", blocked: "مسدود" };
type Status = keyof typeof labels;
const icons = { active: ShieldCheck, suspended: Clock3, blocked: Ban, all: Users };
const options = Object.keys(labels) as Status[];
type Access = {
  id: string;
  status: Status;
  untilUtc?: string;
  revision: number;
  canChange: boolean;
  canInspect: boolean;
};
type Decision = {
  revision: number;
  status: Status;
  previousStatus: Status;
  atUtc: string;
  untilUtc?: string;
  actorId: string;
  reason: string;
};
type Context = Pick<Props, "data" | "read" | "run">;
const moment = (v: string) => new Date(v.endsWith("Z") ? v : v + "Z");
const date = (v: string) =>
  moment(v).toLocaleString("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "medium", timeStyle: "short" });

export function useAccounts(ctx: Context, enabled: boolean) {
  const { data, read } = ctx;
  const [rows, set] = useState<Map<string, Access>>();
  const [error, fail] = useState(false);
  const [refresh, reload] = useState(0);
  const [filter, choose] = useState<Status | "all">("all");
  const [target, open] = useState<Access>();
  const [notice, announce] = useState("");
  const retry = () => reload((i) => i + 1);
  useEffect(() => {
    if (!enabled) return;
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    fail(false);
    read<Access[]>("admin/accounts")
      .then((list) => {
        if (!live) return;
        set(new Map(list.map((a) => [a.id, a])));
        const next = Math.min(...list.map((a) => (a.untilUtc ? moment(a.untilUtc).getTime() : Infinity)));
        if (isFinite(next))
          timer = setTimeout(retry, Math.max(5000, Math.min(next - Date.now() + 500, 2147483647)));
      })
      .catch(() => {
        if (live) {
          fail(true);
          set(undefined);
        }
      });
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [enabled, data, refresh]);
  function controls(id: string) {
    const a = rows?.get(id);
    if (!a)
      return error ? (
        <button onClick={retry}>تلاش مجدد</button>
      ) : (
        <small>{rows ? "وضعیت نامشخص" : "بررسی وضعیت…"}</small>
      );
    return (
      <div className="access-tools">
        <div>
          <strong className={"access-tag " + a.status}>{labels[a.status]}</strong>
          {a.untilUtc && <small>تا {date(a.untilUtc)}</small>}
        </div>
        {a.canInspect && (
          <button
            className="access-open"
            onClick={() => {
              announce("");
              open(a);
            }}
          >
            {a.canChange ? <Shield /> : <History />}
            {a.canChange ? "مدیریت وضعیت" : "سوابق حساب"}
          </button>
        )}
      </div>
    );
  }
  function filters(people: Context["data"]["people"]) {
    return (
      <div className="access-filters" role="group" aria-label="فیلتر وضعیت حساب">
        {(["all", ...options] as const).map((s) => {
          const Icon = icons[s];
          return (
            <button key={s} className={s} aria-pressed={s === filter} onClick={() => choose(s)}>
              <Icon />
              {s === "all" ? "کل حساب‌ها" : labels[s]}
              <b>
                {s === "all"
                  ? fa(people.length)
                  : rows
                    ? fa(people.filter((p) => rows.get(p.id)?.status === s).length)
                    : "–"}
              </b>
            </button>
          );
        })}
      </div>
    );
  }
  return {
    controls,
    filters,
    match: (id: string) => !rows || filter === "all" || rows.get(id)?.status === filter,
    panel: (
      <>
        {notice && (
          <div role="status" className="access-notice">
            {notice}
          </div>
        )}
        {target && (
          <AccountDialog
            {...ctx}
            user={target}
            close={(done) => {
              open(undefined);
              retry();
              if (done) announce("وضعیت حساب با موفقیت تغییر کرد.");
            }}
          />
        )}
      </>
    ),
  };
}

function AccountDialog({
  data,
  read,
  run,
  user,
  close,
}: Context & { user: Access; close: (done?: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [to, select] = useState<Status>();
  const [history, set] = useState<Decision[]>();
  const [historyError, failed] = useState(false);
  const [reason, write] = useState("");
  const [hours, duration] = useState("24");
  const [confirmed, confirm] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const path = "admin/users/" + encodeURIComponent(user.id);
  const name = (id: string) => data.people.find((p) => p.id === id)?.name || id;
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    let live = true;
    read<Decision[]>(path + "/history")
      .then((v) => {
        if (live) set(v);
      })
      .catch(() => {
        if (live) failed(true);
      });
    return () => {
      live = false;
      dialog.close();
    };
  }, [path]);
  const valid =
    to &&
    confirmed &&
    reason.trim().length >= 5 &&
    (to !== "suspended" || (+hours >= 1 && +hours <= 8760 && Number.isInteger(+hours)));
  return (
    <dialog
      className="access-dialog"
      ref={ref}
      aria-labelledby="access-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <Shield />
        <h2 id="access-title">مدیریت وضعیت حساب</h2>
        <button aria-label="بستن" disabled={busy} onClick={() => close()}>
          <X />
        </button>
      </header>
      <div className="access-who">
        <div>
          <b>{name(user.id)}</b>
          <small dir="ltr">{user.id}</small>
        </div>
        <strong className={"access-tag " + user.status}>{labels[user.status]}</strong>
      </div>
      {user.untilUtc && <p>پایان تعلیق به وقت تهران، {date(user.untilUtc)}</p>}
      {user.canChange ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!valid || busy || error) return;
            wait(true);
            const ok = await run(
              path + "/status",
              {
                revision: user.revision,
                status: to,
                reason: reason.trim(),
                ...(to === "suspended" ? { hours: +hours } : {}),
              },
              "PUT",
            );
            if (ok) close(true);
            else {
              wait(false);
              fail(true);
            }
          }}
        >
          <fieldset disabled={busy || error}>
            <legend>عملیات مورد نظر را انتخاب کنید</legend>
            <div className="access-choices">
              {options
                .filter((s) => s !== user.status && (user.status !== "blocked" || s === "active"))
                .map((s) => {
                  const Icon = icons[s];
                  return (
                    <button
                      type="button"
                      className={s}
                      key={s}
                      aria-pressed={to === s}
                      onClick={() => {
                        select(s);
                        confirm(false);
                      }}
                    >
                      <Icon />
                      {s === "active" ? "فعال‌سازی" : s === "blocked" ? "مسدودسازی" : "تعلیق"}
                    </button>
                  );
                })}
            </div>
            {to && (
              <>
                <p className={"access-impact " + to}>
                  {to === "active"
                    ? "دسترسی حساب پس از ورود دوباره برقرار می‌شود."
                    : to === "blocked"
                      ? "دسترسی به حساب تا فعال‌سازی دستی قطع می‌شود."
                      : "دسترسی به حساب بلافاصله قطع و پس از پایان تعلیق خودکار برقرار می‌شود."}{" "}
                  رزروهای قبلی حفظ می‌شوند.{" "}
                  {data.people.some((p) => p.id === user.id && p.role === "host") &&
                    (to === "active"
                      ? "تعلیق مستقل میزبانی باقی می‌ماند."
                      : "رزرو جدید برای همهٔ اقامتگاه‌های این مالک متوقف می‌شود.")}
                </p>
                {to === "suspended" && (
                  <label>
                    مدت تعلیق به ساعت
                    <input
                      type="number"
                      min="1"
                      max="8760"
                      step="1"
                      required
                      value={hours}
                      onChange={(e) => {
                        duration(e.target.value);
                        confirm(false);
                      }}
                    />
                  </label>
                )}
                <label>
                  دلیل تغییر وضعیت <small>داخلی، بین ۵ تا ۵۰۰ نویسه</small>
                  <textarea
                    rows={2}
                    placeholder="دلیل تصمیم را بدون اطلاعات حساس بنویسید"
                    required
                    maxLength={500}
                    value={reason}
                    onChange={(e) => {
                      write(e.target.value);
                      confirm(false);
                    }}
                  />
                </label>
                <label className="access-confirm">
                  <input type="checkbox" checked={confirmed} onChange={(e) => confirm(e.target.checked)} />
                  تغییر وضعیت حساب به «{labels[to]}» {to === "suspended" && "برای " + fa(+hours) + " ساعت "}
                  را تأیید می‌کنم.
                </label>
              </>
            )}
          </fieldset>
          {error && <p role="alert">نتیجه مشخص نیست. پنجره را ببندید و وضعیت به‌روز حساب را بررسی کنید.</p>}
          <footer>
            <button
              type="submit"
              className={"access-save " + (to || "active")}
              disabled={busy || !valid || error}
            >
              {busy ? "در حال ثبت…" : "ثبت تغییر وضعیت"}
            </button>
            <button type="button" disabled={busy} onClick={() => close()}>
              انصراف
            </button>
          </footer>
        </form>
      ) : (
        <p>تغییر وضعیت این حساب محافظت‌شده مجاز نیست.</p>
      )}
      <details open={!user.canChange}>
        <summary>
          <History />
          سوابق تغییر وضعیت
        </summary>
        {historyError ? (
          "دریافت تاریخچه ممکن نشد."
        ) : !history ? (
          "در حال دریافت…"
        ) : !history.length ? (
          "تغییری ثبت نشده است."
        ) : (
          <>
            <small>حداکثر ۲۰ تغییر اخیر به وقت تهران</small>
            <FilterRows rows={history} label="وضعیت، نام مدیر یا دلیل تغییر" values={h=>[labels[h.previousStatus],labels[h.status],name(h.actorId),h.reason,date(h.atUtc)]}>{(h) => (
              <article key={h.revision}>
                <b>
                  {labels[h.previousStatus]} به {labels[h.status]}
                </b>{" "}
                · {name(h.actorId)}
                <small>
                  {date(h.atUtc)}
                  {h.untilUtc && " تا " + date(h.untilUtc)}
                </small>
                {h.reason}
              </article>
            )}</FilterRows>
          </>
        )}
      </details>
    </dialog>
  );
}
