import {FilterRows} from "../../../../../Web/ListFilters";
import { useEffect, useRef, useState } from "react";
import {
  UsersRound,
  UserPlus,
  ShieldCheck,
  RefreshCw,
  X,
  Copy,
  House,
  CalendarDays,
  History,
} from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { date, fa, shift } from "../../../../../Shared/stays";
import "./team.css";

type Context = Pick<Props, "data" | "read">;
type Unit = { id: string; title: string; city: string };
type Member = {
  id: string;
  displayName: string;
  owner: boolean;
  enabled: boolean;
  state: string;
  role: string;
  revision: number;
  expiresUtc: string;
  updatedUtc: string;
  stays: Unit[];
  history: { action: string; atUtc: string; revision: number }[];
};
import {matchesList} from "../../../../../Shared/stays";
type RecordSet = { code: string; items: Member[] };
type Command = { action: string; m?: Member };
const roles: Record<string, string> = {
  viewer: "مشاهده‌گر",
  booking: "مسئول رزرو",
  calendar: "مسئول تقویم",
  manager: "مدیر عملیات",
};
const rights: Record<string, string> = {
  viewer: "مشاهده شب‌های آزاد، مسدود و رزروشده",
  booking: "مشاهده تقویم و تأیید درخواست رزرو",
  calendar: "مشاهده تقویم و بستن یا باز کردن شب‌ها",
  manager: "مدیریت تقویم و تأیید درخواست رزرو",
};
const states: Record<string, string> = {
  active: "فعال",
  invited: "در انتظار پذیرش",
  paused: "تعلیق شده",
  revoked: "لغو شده",
  expired: "منقضی",
  left: "خارج شده",
  declined: "رد شده",
};
const labels: Record<string, string> = {
  invite: "دعوت همکار",
  edit: "تغییر دسترسی",
  renew: "دعوت مجدد",
  accept: "پذیرش دعوت",
  decline: "رد دعوت",
  pause: "تعلیق دسترسی",
  resume: "فعال‌سازی",
  revoke: "لغو دسترسی",
  leave: "خروج از تیم",
};
const when = (s: string) =>
  new Date(s.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "medium",
    timeStyle: "short",
  });
const path = "host/team";
function actions(m: Member) {
  if (!m.owner)
    return m.state === "invited"
      ? ["accept", "decline"]
      : ["active", "paused"].includes(m.state)
        ? ["leave"]
        : [];
  if (m.state === "active") return ["edit", "pause", "revoke"];
  if (m.state === "paused") return ["resume", "edit", "revoke"];
  if (m.state === "invited") return ["edit", "revoke"];
  return ["renew", "edit"];
}
function Editor({
  cmd,
  data,
  read,
  close,
  saved,
}: Context & { cmd: Command; close: () => void; saved: () => void }) {
  const { action, m } = cmd;
  const editing = action === "invite" || action === "edit";
  const ref = useRef<HTMLDialogElement>(null);
  const [role, choose] = useState(m?.role || "viewer"),
    [ids, setIds] = useState(m?.stays.map((s) => s.id) || []),
    [code, type] = useState(""),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [checked, tick] = useState(false);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const warning =
    action === "edit"
      ? "دسترسی فعلی بلافاصله قطع می‌شود. برای شروع همکاری با شرایط جدید، پذیرش دوباره لازم است."
      : action === "invite" || action === "renew"
        ? "دعوت تا ۷ روز معتبر است. دسترسی با پذیرش همکار فعال می‌شود."
        : action === "accept" || action === "resume"
          ? "دسترسی به اقامتگاه‌های بالا فعال می‌شود."
          : action === "decline"
            ? "دعوت رد خواهد شد."
            : "دسترسی به همه اقامتگاه‌های این همکاری قطع می‌شود.";
  return (
    <dialog
      ref={ref}
      aria-labelledby="team-editor"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="tm-row">
        <h2 id="team-editor">{labels[action]}</h2>
        <button disabled={busy} onClick={close} aria-label="بستن">
          <X size={18} />
        </button>
      </div>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !checked) return;
          setBusy(true);
          fail("");
          try {
            await read(
              path,
              {
                action,
                ...(m ? { id: m.id, revision: m.revision } : { memberId: code.trim() }),
                ...(editing ? { role, stayIds: ids } : {}),
              },
              "PUT",
            );
            saved();
          } catch (e) {
            fail((e as Error).message);
            setBusy(false);
          }
        }}
      >
        {m ? (
          <strong>{m.displayName}</strong>
        ) : (
          <label>
            شناسه همکاری میزبان
            <input
              dir="ltr"
              value={code}
              onChange={(e) => {
                type(e.target.value);
                tick(false);
              }}
              required
              maxLength={80}
            />
            <small>همکار شناسه خود را از صفحه تیم و همکاران کپی می‌کند.</small>
          </label>
        )}
        {editing ? (
          <>
            <label>
              نقش همکار
              <select
                value={role}
                onChange={(e) => {
                  choose(e.target.value);
                  tick(false);
                }}
              >
                {Object.entries(roles).map(([v, n]) => (
                  <option value={v} key={v}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <div className="tm-note">
              <ShieldCheck size={18} />
              {rights[role]}
            </div>
            <fieldset>
              <legend>اقامتگاه‌های مجاز · {fa(ids.length)} انتخاب</legend>
              {data.stays.map((s) => (
                <label className="tm-check" key={s.id}>
                  <input
                    type="checkbox"
                    checked={ids.includes(s.id)}
                    onChange={(e) => {
                      setIds(e.target.checked ? [...ids, s.id] : ids.filter((i) => i !== s.id));
                      tick(false);
                    }}
                  />
                  {s.title} · {s.city}
                </label>
              ))}
              {!data.stays.length && <p>ابتدا یک اقامتگاه ثبت کنید.</p>}
            </fieldset>
          </>
        ) : (
          <>
            <span>
              {roles[role]} · {rights[role]}
            </span>
            <p>{m?.stays.map((s) => s.title).join("، ")}</p>
          </>
        )}
        <p className="tm-warning">{warning}</p>
        <label className="tm-check">
          <input
            type="checkbox"
            name="confirm"
            required
            checked={checked}
            onChange={(e) => tick(e.target.checked)}
          />
          این اقدام را تأیید می‌کنم.
        </label>
        {error && <p role="alert">{error}</p>}
        <button
          className="tm-main"
          disabled={busy || !checked || (editing && (!ids.length || (!m && !code.trim())))}
        >
          {busy ? "در حال ثبت…" : "تأیید و ثبت"}
        </button>
      </form>
    </dialog>
  );
}

export default function Team({ work, ...props }: Context & { work: boolean }) {
  return <div className="tm">{work ? <Board {...props} /> : <Roster {...props} />}</div>;
}
function Roster({ read, data }: Context) {
  const [result, show] = useState<RecordSet>(),
    [cmd, edit] = useState<Command>(),
    [refresh, load] = useState(0),
    [error, fail] = useState(""),
    [notice, tell] = useState(""),
    [mine, select] = useState(true),
    [q, search] = useState(""),
    [state, filter] = useState("");
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let live = true;
    fail("");
    reader
      .current<RecordSet>(path)
      .then((v) => {
        if (live) show(v);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [refresh, data]);
  const rows = result?.items || [],
    out = rows.filter((m) => m.owner),
    incoming = rows.filter((m) => !m.owner);
  const visible = (mine ? out : incoming).filter(
    (m) =>
      (!state || state === m.state) &&
      matchesList(q,m.displayName, roles[m.role], ...m.stays.map((s) => s.title)),
  );
  const reload = () => load((n) => n + 1);
  return (
    <>
      <section className="tm-hero">
        <div>
          <h2>
            <UsersRound /> همکاری در مدیریت اقامتگاه‌ها
          </h2>
          <p>
            برای هر همکار نقش و اقامتگاه انتخاب کنید. اطلاعات مالی، مدارک و پیام‌های خصوصی در اختیار همکار
            قرار نمی‌گیرد.
          </p>
          <div className="tm-links">
            <button onClick={() => edit({ action: "invite" })}>
              <UserPlus size={19} />
              دعوت همکار
            </button>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(data.me.id);
                  tell("شناسه همکاری کپی شد.");
                } catch {
                  tell("شناسه را انتخاب و کپی کنید.");
                }
              }}
            >
              <Copy size={16} />
              شناسه من <bdi>{data.me.id}</bdi>
            </button>
          </div>
        </div>
        <div className="tm-total">
          <strong>{fa(out.filter((m) => m.enabled && m.state === "active").length)}</strong>همکار فعال
        </div>
      </section>
      <div className="panel stack">
        <div className="tm-row">
          <div className="tm-links">
            {[true, false].map((tab) => (
              <button
                key={String(tab)}
                aria-pressed={tab === mine}
                onClick={() => {
                  select(tab);
                  search("");
                  filter("");
                  tell("");
                }}
              >
                {tab ? "تیم من" : "همکاری‌های من"} ({fa((tab ? out : incoming).length)})
              </button>
            ))}
          </div>
          <button onClick={reload} aria-label="به‌روزرسانی تیم">
            <RefreshCw size={17} />
          </button>
        </div>
        {mine && incoming.some((m) => m.state === "invited") && (
          <button
            className="tm-note"
            onClick={() => {
              select(false);
              search("");
              filter("invited");
            }}
          >
            دعوت همکاری دارید · مشاهده دعوت‌ها
          </button>
        )}
        <div className="tm-filters">
          <input
            aria-label="جستجو در تیم"
            placeholder="نام همکار، نقش یا اقامتگاه"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          <select aria-label="وضعیت همکاری" value={state} onChange={(e) => filter(e.target.value)}>
            <option value="">همه وضعیت‌ها</option>
            {Object.entries(states).map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
        </div>
        {notice && (
          <p className="tm-note" role="status">
            {notice}
          </p>
        )}
        {error ? (
          <p role="alert">{error}</p>
        ) : !result ? (
          <p>دریافت اطلاعات تیم…</p>
        ) : !visible.length ? (
          <div className="tm-empty">
            <UsersRound size={36} />
            <h3>
              {q || state
                ? "موردی پیدا نشد."
                : mine
                  ? "هنوز همکاری دعوت نکرده‌اید."
                  : "دعوتی دریافت نکرده‌اید."}
            </h3>
            <p>
              {mine
                ? "برای شروع، شناسه همکاری یک میزبان را دریافت کنید."
                : "شناسه همکاری خود را برای مالک ارسال کنید."}
            </p>
          </div>
        ) : (
          visible.map((m) => (
            <article className="tm-card stack" key={m.id}>
              <div className="tm-row">
                <h3>
                  <span className="tm-avatar">{m.displayName.slice(0, 1)}</span>
                  {m.displayName}
                </h3>
                <span className={"tm-state " + m.state}>{states[m.state]}</span>
              </div>
              {!m.enabled && <p className="tm-warning">حساب طرف مقابل غیرفعال است.</p>}
              <div>
                <b>{roles[m.role]}</b> · {rights[m.role]}
              </div>
              <div className="tm-links">
                {m.stays.map((s) =>
                  !mine && m.enabled && m.state === "active" ? (
                    <a key={s.id} className="tm-main" href={"/host/team/work?stay=" + s.id}>
                      <CalendarDays size={16} />
                      {s.title} · {s.city}
                    </a>
                  ) : (
                    <span key={s.id} className="tm-unit">
                      <House size={15} />
                      {s.title} · {s.city}
                    </span>
                  ),
                )}
              </div>
              {m.state === "invited" && <small>مهلت پذیرش تا {when(m.expiresUtc)}</small>}
              <div className="tm-row">
                <div className="tm-links">
                  {actions(m).map((action) => (
                    <button
                      className={
                        action === "accept"
                          ? "tm-main"
                          : ["revoke", "leave", "decline"].includes(action)
                            ? "tm-danger"
                            : ""
                      }
                      key={action}
                      onClick={() => edit({ action, m })}
                    >
                      {labels[action]}
                    </button>
                  ))}
                </div>
                <small>آخرین تغییر · {when(m.updatedUtc)}</small>
              </div>
              <details>
                <summary>
                  <History size={15} /> تاریخچه همکاری
                </summary>
                <FilterRows rows={m.history} label="نوع یا تاریخ تغییر همکاری" values={e=>[labels[e.action.slice(5)],when(e.atUtc)]}>{(e) => (
                  <div key={e.revision} className="tm-row">
                    <span>{labels[e.action.slice(5)]}</span>
                    <small>{when(e.atUtc)}</small>
                  </div>
                )}</FilterRows>
              </details>
            </article>
          ))
        )}
      </div>
      {cmd && (
        <Editor
          read={read}
          data={data}
          cmd={cmd}
          close={() => edit(undefined)}
          saved={() => {
            tell(labels[cmd.action] + " ثبت شد.");
            edit(undefined);
            filter("");
            search("");
            select(cmd.m?.owner ?? true);
            show(undefined);
            reload();
          }}
        />
      )}
    </>
  );
}

type BoardData = {
  stay: Unit & { version: string };
  role: string;
  revision: number;
  start: string;
  occupied: string[];
  limits: { night: string; blocked: boolean; revision: string }[];
  reservations: { id: string; arrival: string; departure: string; guests: number; status: string }[];
};
function Board({ read, data }: Context) {
  const id = new URLSearchParams(location.search).get("stay");
  const [offset, move] = useState(0),
    [tick, refresh] = useState(0),
    [v, show] = useState<BoardData>(),
    [error, fail] = useState(""),
    [busy, setBusy] = useState(false),
    [selected, select] = useState<string[]>([]),
    [reason, explain] = useState(""),
    [notice, tell] = useState("");
  const start = shift(data.today, offset);
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let live = true;
    show(undefined);
    select([]);
    explain("");
    fail("");
    reader
      .current<BoardData>(path + "/work?stayId=" + encodeURIComponent(id || "") + "&start=" + start)
      .then((x) => {
        if (live) show(x);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [id, start, tick, data]);
  const canBlock = v && ["manager", "calendar"].includes(v.role);
  const canBook = v && ["manager", "booking"].includes(v.role);
  async function save(action: string, bookingId?: string) {
    if (!v || busy) return;
    const question = bookingId
      ? "رزرو " + bookingId.slice(0, 8) + " تأیید شود؟"
      : fa(selected.length) + " شب " + (action === "block" ? "مسدود" : "باز") + " شود؟";
    if (!window.confirm(question)) return;
    setBusy(true);
    tell("");
    fail("");
    try {
      await read(
        path + "/work",
        {
          stayId: id,
          revision: v.revision,
          ...(bookingId
            ? { action: "confirm", bookingId }
            : {
                action: "calendar",
                calendar: {
                  action,
                  version: v.stay.version,
                  stayId: id,
                  days: selected.map((night) => ({
                    night,
                    revision: v.limits.find((x) => x.night === night)?.revision || null,
                  })),
                  reason,
                },
              }),
        },
        "PUT",
      );
      tell("تغییر ثبت شد.");
      refresh((n) => n + 1);
    } catch (e) {
      fail((e as Error).message);
      show(undefined);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel stack">
      <div className="tm-row">
        <a href="/host/team">بازگشت به تیم</a>
        <button disabled={busy} onClick={() => refresh((t) => t + 1)}>
          به‌روزرسانی
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {error ? (
        <p role="alert">{error}</p>
      ) : !v ? (
        "دریافت تقویم…"
      ) : (
        <>
          <h2>
            {v.stay.title} · {v.stay.city}
          </h2>
          <p className="tm-note">
            {roles[v.role]} · {rights[v.role]}
          </p>
          <div className="tm-row">
            <button disabled={busy || offset === 0} onClick={() => move(offset - 28)}>
              قبلی
            </button>
            <b>
              {date(start)} تا {date(shift(start, 27))}
            </b>
            <button disabled={busy || offset + 28 >= 730} onClick={() => move(offset + 28)}>
              بعدی
            </button>
          </div>
          <div className="tm-days">
            {Array.from({ length: 28 }, (_, i) => {
              const night = shift(start, i),
                occupied = v.occupied.includes(night),
                blocked = v.limits.some((l) => l.night === night && l.blocked);
              return (
                <button
                  key={night}
                  className={occupied ? "taken" : blocked ? "blocked" : ""}
                  disabled={busy || !canBlock || occupied || offset + i >= 730}
                  aria-pressed={selected.includes(night)}
                  onClick={() =>
                    select(
                      selected.includes(night) ? selected.filter((x) => x !== night) : [...selected, night],
                    )
                  }
                >
                  <span>{date(night).split("/").slice(-2).join("/")}</span>
                  <small>{occupied ? "رزرو" : blocked ? "مسدود" : "آزاد"}</small>
                </button>
              );
            })}
          </div>
          {canBlock && (
            <>
              <p>برای تغییر وضعیت، شب‌های موردنظر را انتخاب کنید.</p>
              <div className="tm-links">
                <input
                  placeholder="دلیل مسدودسازی"
                  aria-label="دلیل مسدودسازی"
                  maxLength={200}
                  value={reason}
                  onChange={(e) => explain(e.target.value)}
                />
                <button disabled={busy || !selected.length || !reason.trim()} onClick={() => save("block")}>
                  مسدود کردن
                </button>
                <button disabled={busy || !selected.length} onClick={() => save("open")}>
                  باز کردن
                </button>
              </div>
            </>
          )}
          {canBook && (
            <>
              <h3>رزروهای این بازه</h3>
              {!v.reservations.length && <p>رزروی در این بازه وجود ندارد.</p>}
              <FilterRows rows={v.reservations} label="کد رزرو، وضعیت یا تاریخ اقامت" values={b=>[b.id,date(b.arrival),date(b.departure),b.status==='requested'?'در انتظار':'تأیید شده']}>{(b) => (
                <div key={b.id} className="tm-row tm-card">
                  <bdi>{b.id.slice(0, 8)}</bdi>
                  <span>
                    {date(b.arrival)} تا {date(b.departure)} · {fa(b.guests)} نفر
                  </span>
                  {b.status === "requested" ? (
                    <button
                      className="tm-main"
                      disabled={busy || b.arrival < data.today}
                      onClick={() => save("confirm", b.id)}
                    >
                      تأیید رزرو
                    </button>
                  ) : (
                    <span>تأیید شده</span>
                  )}
                </div>
              )}</FilterRows>
            </>
          )}
        </>
      )}
    </section>
  );
}
