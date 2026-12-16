import { useEffect, useRef, useState } from "react";
import { LogIn, LogOut, UsersRound, RefreshCw, Search, X, House, Clock3 } from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { fa, date } from "../../../../../Shared/stays";
import "./visits.css";

type Row = {
  id: string;
  stayId: string;
  title: string;
  city: string;
  displayName: string;
  guests: number;
  arrival: string;
  departure: string;
  arrivalTime?: string;
  departureTime?: string;
  paid: boolean;
  blocked: boolean;
  headcount?: number;
  enteredUtc?: string;
  exitedUtc?: string;
  entryNote?: string;
  exitNote?: string;
};
type Page = {
  today: string;
  items: Row[];
  arrivals: number;
  inside: number;
  departures: number;
  page: number;
  total: number;
  size: number;
};
const states: Record<string, string> = {
  arrivals: "در بازه ورود",
  inside: "مسافران حاضر",
  departures: "موعد خروج",
  upcoming: "رزروهای آینده",
  finished: "خروج ثبت‌شده",
  missed: "پایان بازه بدون ثبت ورود",
};
const stamp = (time: string) =>
  new Date(time.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "medium",
    timeStyle: "short",
  });
const path = "host/checkin";
function status(r: Row, today: string) {
  if (r.exitedUtc) return "finished";
  if (r.enteredUtc) return r.departure <= today ? "departures" : "inside";
  return r.arrival > today ? "upcoming" : r.departure <= today ? "missed" : "arrivals";
}
function Form({
  row: r,
  today,
  read,
  done,
  close,
}: {
  row: Row;
  today: string;
  read: Props["read"];
  done: () => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [count, setCount] = useState(String(r.guests)),
    [note, write] = useState(""),
    [ok, check] = useState(false);
  const exit = !!r.enteredUtc,
    early = exit && today < r.departure;
  const title = exit ? "ثبت خروج" : "ثبت ورود";
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="vi-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="vi-row">
        <h2 id="vi-title">{title} مسافر</h2>
        <button disabled={busy} onClick={close} aria-label="بستن">
          <X size={18} />
        </button>
      </div>
      <div className="vi-summary">
        <b>
          {r.displayName} · {r.title}
        </b>
        <p>
          {date(r.arrival)} تا {date(r.departure)} · کد <bdi>{r.id.slice(0, 8)}</bdi>
        </p>
        {r.enteredUtc && (
          <small>
            ورود {stamp(r.enteredUtc)} · {fa(r.headcount!)} نفر
          </small>
        )}
      </div>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!ok || busy || (early && !note.trim())) return;
          wait(true);
          fail("");
          try {
            await read(
              path,
              {
                bookingId: r.id,
                action: exit ? "exit" : "enter",
                headcount: exit ? null : Number(count),
                note: note.trim(),
                confirm: ok,
              },
              "PUT",
            );
            done();
          } catch (e) {
            fail((e as Error).message);
            wait(false);
          }
        }}
      >
        {!exit && (
          <label>
            تعداد افراد حاضر
            <input
              type="number"
              min={1}
              max={r.guests}
              required
              value={count}
              onChange={(e) => {
                setCount(e.target.value);
                check(false);
              }}
            />
            <small>حداکثر {fa(r.guests)} نفر طبق رزرو</small>
          </label>
        )}
        {early && (
          <p className="vi-warn">
            خروج پیش از تاریخ رزرو است. ثبت خروج، مبلغ و تقویم رزرو را تغییر نمی‌دهد.
          </p>
        )}
        <label>
          {early ? "دلیل خروج زودهنگام" : "یادداشت داخلی (اختیاری)"}
          <textarea
            required={early}
            value={note}
            onChange={(e) => {
              write(e.target.value);
              check(false);
            }}
            maxLength={500}
            rows={3}
            placeholder="اطلاعات هویتی و بانکی وارد نکنید."
          />
          <small>فقط برای مالک · {fa(note.length)} از ۵۰۰ نویسه</small>
        </label>
        <p>زمان فعلی سرور ثبت می‌شود. پس از تأیید امکان بازگرداندن این اقدام از پنل وجود ندارد.</p>
        <label className="vi-check">
          <input
            name="confirm"
            type="checkbox"
            checked={ok}
            onChange={(e) => check(e.target.checked)}
            required
          />
          {exit
            ? "خروج مسافر و تحویل اقامتگاه را تأیید می‌کنم."
            : "حضور مسافر و تعداد افراد را تأیید می‌کنم."}
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="vi-primary" disabled={busy || !ok || (early && !note.trim())}>
          {busy ? "در حال ثبت…" : "تأیید و " + title}
        </button>
      </form>
    </dialog>
  );
}
export default function Visits({ data, read }: Pick<Props, "data" | "read">) {
  const booking = new URLSearchParams(location.search).get("booking");
  const [page, jump] = useState(1),
    [stayId, choose] = useState(""),
    [q, type] = useState(""),
    [term, search] = useState(""),
    [state, filter] = useState("");
  const [result, show] = useState<Page>(),
    [error, fail] = useState(""),
    [notice, tell] = useState(""),
    [row, edit] = useState<Row>(),
    [tick, reload] = useState(0);
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  const query = new URLSearchParams({ page: String(page) });
  for (const [k, v] of Object.entries({ bookingId: booking, stayId, q: term, state }))
    if (v) query.set(k, v);
  const url = path + "?" + query;
  useEffect(() => {
    let live = true;
    fail("");
    show(undefined);
    reader
      .current<Page>(url)
      .then((v) => {
        if (live) show(v);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [url, tick, data]);
  function reset() {
    jump(1);
    choose("");
    type("");
    search("");
    filter("");
  }
  const today = result?.today || data.today;
  return (
    <div className="vi">
      <div className="vi-row">
        <span>
          <Clock3 size={17} /> {date(today)} · به وقت تهران
        </span>
        <div className="vi-links">
          {booking && <a href="/host/checkin">همه رزروها</a>}
          <button onClick={() => reload((v) => v + 1)}>
            <RefreshCw size={16} />
            به‌روزرسانی
          </button>
        </div>
      </div>
      {!booking && (
        <>
          <div className="vi-stats">
            {(
              [
                ["arrivals", LogIn],
                ["inside", UsersRound],
                ["departures", LogOut],
              ] as const
            ).map(([v, Icon]) => (
              <button
                key={v}
                aria-pressed={state === v}
                onClick={() => {
                  filter(state === v ? "" : v);
                  jump(1);
                }}
              >
                <Icon size={23} />
                {states[v]}
                <strong>{result ? fa(result[v]) : "…"}</strong>
              </button>
            ))}
          </div>
          <form
            className="vi-filters panel"
            onSubmit={(e) => {
              e.preventDefault();
              search(q.trim());
              jump(1);
            }}
          >
            <input
              aria-label="جستجوی رزرو"
              placeholder="نام مسافر، اقامتگاه یا کد رزرو"
              value={q}
              maxLength={100}
              onChange={(e) => type(e.target.value)}
            />
            <select
              aria-label="اقامتگاه"
              value={stayId}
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
            <select
              aria-label="وضعیت اقامت"
              value={state}
              onChange={(e) => {
                filter(e.target.value);
                jump(1);
              }}
            >
              <option value="">همه وضعیت‌ها</option>
              {Object.entries(states).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <button className="vi-primary">
              <Search size={16} />
              جستجو
            </button>
            <button type="button" onClick={reset}>
              پاک کردن
            </button>
          </form>
        </>
      )}
      {notice && (
        <p role="status" className="vi-summary">
          {notice}
        </p>
      )}
      {error ? (
        <div className="panel" role="alert">
          {error}
        </div>
      ) : !result ? (
        <p>در حال دریافت رزروها…</p>
      ) : (
        <>
          {!booking && (
            <div className="vi-row">
              <h3>رزروهای تأییدشده · {fa(result.total)}</h3>
              <small>ثبت ورود از روز ورود تا پیش از روز خروج و پس از پرداخت کامل ممکن است.</small>
            </div>
          )}
          {!result.total && <div className="panel">رزروی با این شرایط پیدا نشد.</div>}
          {result.items.map((r) => {
            const key = status(r, today),
              inside = !!r.enteredUtc && !r.exitedUtc,
              enter = key === "arrivals" && r.paid && !r.blocked;
            return (
              <article key={r.id} className="panel stack">
                <div className="vi-row">
                  <h3>
                    <House size={18} />
                    {r.title} · {r.city}
                  </h3>
                  <span className={"vi-state " + key}>
                    {key === "departures" && today > r.departure ? "موعد خروج گذشته" : states[key]}
                  </span>
                </div>
                <div className="vi-grid">
                  <div>
                    <small>مسافر</small>
                    <b>
                      {r.displayName} · {fa(r.guests)} نفر
                    </b>
                  </div>
                  <div>
                    <small>ورود برنامه‌ریزی‌شده</small>
                    <b>
                      {date(r.arrival)} {r.arrivalTime && <bdi>{r.arrivalTime}</bdi>}
                    </b>
                  </div>
                  <div>
                    <small>خروج برنامه‌ریزی‌شده</small>
                    <b>
                      {date(r.departure)} {r.departureTime && <bdi>{r.departureTime}</bdi>}
                    </b>
                  </div>
                  <div>
                    <small>وضعیت پرداخت</small>
                    <b className={r.paid ? "vi-paid" : ""}>
                      {r.paid ? "پرداخت کامل" : "نیازمند تأیید پرداخت"}
                    </b>
                  </div>
                </div>
                {r.enteredUtc && (
                  <div className="vi-history">
                    <div>
                      <b>
                        <LogIn size={17} /> ورود · {stamp(r.enteredUtc)} · {fa(r.headcount!)} نفر
                      </b>
                      {r.entryNote && <p>{r.entryNote}</p>}
                    </div>
                    {r.exitedUtc && (
                      <div>
                        <b>
                          <LogOut size={17} /> خروج · {stamp(r.exitedUtc)}
                        </b>
                        {r.exitNote && <p>{r.exitNote}</p>}
                      </div>
                    )}
                  </div>
                )}
                {key === "arrivals" && r.blocked && (
                  <p className="vi-warn">ابتدا خروج مسافر قبلی را ثبت کنید.</p>
                )}
                <div className="vi-row">
                  <a href={"/reservations/" + r.id}>
                    رزرو <bdi>{r.id.slice(0, 8)}</bdi>
                  </a>
                  <div className="vi-links">
                    {r.paid && <a href={"/host/messages?booking=" + r.id}>گفتگو با مسافر</a>}
                    {(enter || inside) && (
                      <button className="vi-primary" onClick={() => edit(r)}>
                        {inside ? (
                          <>
                            <LogOut size={17} />
                            ثبت خروج
                          </>
                        ) : (
                          <>
                            <LogIn size={17} />
                            ثبت ورود
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
          {result.total > result.size && (
            <div className="vi-row">
              <button disabled={result.page === 1} onClick={() => jump(result.page - 1)}>
                قبلی
              </button>
              <span>
                صفحه {fa(result.page)} از {fa(Math.ceil(result.total / result.size))}
              </span>
              <button
                disabled={result.page * result.size >= result.total}
                onClick={() => jump(result.page + 1)}
              >
                بعدی
              </button>
            </div>
          )}
        </>
      )}
      {row && (
        <Form
          row={row}
          today={today}
          read={read}
          close={() => edit(undefined)}
          done={() => {
            tell(
              (row.enteredUtc ? "خروج" : "ورود") +
                " " +
                row.displayName +
                " برای " +
                row.title +
                " ثبت شد.",
            );
            edit(undefined);
            filter("");
            jump(1);
            reload((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
