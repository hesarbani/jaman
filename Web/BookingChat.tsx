"use client";
import {matchesList} from "../Shared/stays";
import { useEffect, useRef, useState } from "react";
import {
  MessagesSquare,
  Send,
  Search,
  CheckCheck,
  Check,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  ReceiptText,
  MapPin,
  Clock3,
  KeyRound,
  ChevronDown,
} from "lucide-react";
import { date, fa, type Booking } from "../Shared/stays";
import type { Props } from "./ui";
import "./booking-chat.css";

type Room = {
  bookingId: string;
  partner: string;
  title: string;
  arrival: string;
  departure: string;
  preview: string | null;
  unread: number;
  atUtc: string;
};
type Message = { id: string; body: string; sentUtc: string; mine: boolean; seen: boolean };
type Page = { items: Message[]; more: boolean };
type Read = Props["read"];
const clock = (value: string) =>
  new Date(value.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
const suggestions = [
  { label: "زمان ورود", Icon: Clock3, body: "سلام، از چه ساعتی می‌توانیم وارد اقامتگاه شویم؟" },
  {
    label: "تحویل کلید",
    Icon: KeyRound,
    body: "سلام، لطفاً بفرمایید کلید اقامتگاه را کجا و از چه کسی تحویل بگیریم؟",
  },
  {
    label: "مسیر دسترسی",
    Icon: MapPin,
    body: "سلام، لطفاً مسیر رسیدن به اقامتگاه و نشانی دقیق ورودی را راهنمایی می‌کنید؟",
  },
];
function useRooms(read: Read) {
  const [rooms, list] = useState<Room[]>(),
    [error, fail] = useState(""),
    [revision, reload] = useState(0);
  const retry = () => reload((r) => r + 1);
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);

  useEffect(() => {
    let live = true,
      pending = false;
    async function sync() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const data = await reader.current<Room[]>("chats");
        if (live) {
          list(data);
          fail("");
        }
      } catch (e) {
        if (live) {
          fail((e as Error).message);
          list(undefined);
        }
      } finally {
        pending = false;
      }
    }
    sync();
    const timer = setInterval(sync, 15000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [revision]);
  return { rooms, error, retry };
}
export function TripConversations({ read }: { read: Read }) {
  const { rooms, error, retry } = useRooms(read);
  const unread = rooms?.reduce((sum, r) => sum + r.unread, 0) ?? 0;
  return (
    <section className="bc-trips" aria-label="گفتگوهای سفر">
      <div>
        <h3>
          <MessagesSquare />
          گفتگو با میزبان {unread > 0 && <em>{fa(unread)} پیام جدید</em>}
        </h3>
        <a href="/account/messages">همه گفتگوها</a>
      </div>
      {error ? (
        <p role="alert">
          دریافت گفتگوها ممکن نشد. <button onClick={retry}>تلاش دوباره</button>
        </p>
      ) : !rooms ? (
        <small>در حال بررسی رزروها…</small>
      ) : !rooms.length ? (
        <small>پس از تأیید مالک و پرداخت کامل، گفتگوی هر رزرو اینجا فعال می‌شود.</small>
      ) : (
        <div className="bc-trip-list">
          {rooms.slice(0, 3).map((r) => (
            <a key={r.bookingId} href={"/account/messages?booking=" + r.bookingId}>
              <strong>
                {r.title} {r.unread > 0 && <em>{fa(r.unread)} خوانده‌نشده</em>}
              </strong>
              <small>
                {date(r.arrival)} تا {date(r.departure)} · <bdi>{r.bookingId.slice(0, 8)}</bdi>
              </small>
              <span>
                {r.partner} · {r.preview || "شروع گفتگو"}
              </span>
            </a>
          ))}
        </div>
      )}
    </section>
  );
}
export default function BookingChat({
  host,
  read,
  bookings = [],
}: {
  host: boolean;
  read: Read;
  bookings?: Booking[];
}) {
  const base = host ? "/host/messages" : "/account/messages";
  const id = new URLSearchParams(location.search).get("booking")?.toLowerCase();
  const { rooms, error, retry } = useRooms(read);
  const [q, search] = useState(""),
    [only, filter] = useState(false);
  const ownBooking = !host && id ? bookings.find((b) => b.id === id) : undefined;
  const current = rooms?.find((r) => r.bookingId === id);
  const visible = rooms?.filter(
    (r) =>
      (!only || r.unread) &&
      matchesList(q,r.title,r.partner,r.bookingId),
  );
  return (
    <section className={"bc" + (host ? "" : " bc-guest") + (id ? " bc-open" : "")}>
      <div className="bc-index">
        <div className="bc-head">
          <strong>گفتگوها {rooms && "(" + fa(rooms.length) + ")"}</strong>
          <button title="به‌روزرسانی گفتگوها" onClick={retry}>
            <RefreshCw size={17} />
          </button>
        </div>
        <label className="bc-search">
          <Search size={18} />
          <input
            aria-label="جستجوی گفتگو"
            placeholder="نام، اقامتگاه یا کد رزرو"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <div className="bc-tabs">
          <button aria-pressed={!only} onClick={() => filter(false)}>
            همه
          </button>
          <button aria-pressed={only} onClick={() => filter(true)}>
            خوانده‌نشده {fa(rooms?.reduce((s, x) => s + x.unread, 0) || 0)}
          </button>
        </div>
        <div className="bc-rooms">
          {!rooms &&
            (error ? (
              <p role="alert">
                {error} <button onClick={retry}>تلاش دوباره</button>
              </p>
            ) : (
              <p>دریافت گفتگوها…</p>
            ))}
          {visible?.map((r) => (
            <a
              key={r.bookingId}
              className="bc-card"
              aria-current={r === current ? "page" : undefined}
              href={base + "?booking=" + r.bookingId}
            >
              <span className="bc-avatar">{r.partner.slice(0, 1)}</span>
              <div>
                <div className="bc-between">
                  <b>{r.partner}</b>
                  {!!r.unread && <em>{fa(r.unread)}</em>}
                </div>
                <span>
                  {r.title} · <bdi>{r.bookingId.slice(0, 8)}</bdi>
                </span>
                {!host && (
                  <small>
                    {date(r.arrival)} تا {date(r.departure)}
                  </small>
                )}
                <small>
                  {r.preview || (host ? date(r.arrival) + " تا " + date(r.departure) : "شروع گفتگو")}
                </small>
              </div>
            </a>
          ))}
          {visible?.length === 0 && (
            <p>
              {rooms?.length
                ? "گفتگویی با این مشخصات پیدا نشد."
                : "پس از تأیید رزرو و پرداخت کامل، گفتگو در اینجا فعال می‌شود."}
            </p>
          )}
        </div>
        {!host && (
          <a className="bc-travel" href="/account/bookings">
            مشاهده سفرها و وضعیت پرداخت
          </a>
        )}
      </div>
      <div className="bc-main">
        {current ? (
          <Thread
            key={current.bookingId}
            room={current}
            base={base}
            host={host}
            read={read}
            refresh={retry}
          />
        ) : (
          <div className="bc-empty">
            <MessagesSquare size={48} />
            {error ? (
              <button onClick={retry}>تلاش دوباره</button>
            ) : !rooms ? (
              "دریافت گفتگوها…"
            ) : id ? (
              <p>این گفتگو در دسترس نیست. رزرو باید تأیید و مبلغ آن کامل پرداخت شده باشد.</p>
            ) : (
              <>
                <strong>{rooms.length ? "یک رزرو را انتخاب کنید" : "هنوز گفتگویی ندارید"}</strong>
                <p>برای هر رزرو تأییدشده و پرداخت‌شده، یک گفتگوی خصوصی جداگانه دارید.</p>
              </>
            )}
            {ownBooking && rooms && !error && (
              <a className="bc-travel" href={"/payment/" + ownBooking.id}>
                بررسی وضعیت پرداخت همین رزرو
              </a>
            )}
            {id && <a href={base}>بازگشت به گفتگوها</a>}
          </div>
        )}
      </div>
    </section>
  );
}
function Thread({
  room,
  base,
  host,
  read,
  refresh,
}: {
  room: Room;
  base: string;
  host: boolean;
  read: Read;
  refresh: () => void;
}) {
  const path = "chats/" + room.bookingId;
  const [items, show] = useState<Message[]>([]),
    [more, setMore] = useState(false),
    [draft, edit] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, load] = useState(false),
    [error, fail] = useState(""),
    [blocked, block] = useState(""),
    [tick, retry] = useState(0),
    [ready, setReady] = useState(false),
    [away, setAway] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const key = useRef(""),
    log = useRef<HTMLDivElement>(null),
    lastRead = useRef(""),
    hooks = useRef({ read, refresh });
  useEffect(() => {
    hooks.current = { read, refresh };
  }, [read, refresh]);
  useEffect(() => {
    let live = true,
      pending = false;
    async function update() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const latest = await hooks.current.read<Page>(path);
        if (!live) return;
        const node = log.current,
          follow = !node || node.scrollHeight - node.scrollTop - node.clientHeight < 70;
        show((previous) => {
          const start = previous.findIndex((m) => m.id === latest.items[0]?.id);
          return start > 0 ? [...previous.slice(0, start), ...latest.items] : latest.items;
        });
        if (!latest.more) setMore(false);
        else if (!node?.querySelector('[data-id="' + latest.items[0].id + '"]')) setMore(true);
        setReady(true);
        block("");
        if (follow || !node?.querySelector("[data-id]"))
          requestAnimationFrame(() => {
            if (log.current) log.current.scrollTop = log.current.scrollHeight;
          });
      } catch (e) {
        if (live) {
          show([]);
          block((e as Error).message);
          setReady(false);
          hooks.current.refresh();
        }
      } finally {
        pending = false;
      }
    }
    update();
    const timer = setInterval(update, 5000);
    document.addEventListener("visibilitychange", update);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [path, tick]);
  useEffect(() => {
    const node = log.current;
    if (!node) return;
    const incoming = items.filter((m) => !m.mine).at(-1);
    if (!incoming || incoming.id === lastRead.current) return;
    const mark = () => {
      if (
        document.hidden ||
        node.scrollHeight - node.scrollTop - node.clientHeight > 70 ||
        lastRead.current === incoming.id
      )
        return;
      lastRead.current = incoming.id;
      hooks.current
        .read(path + "/read", { messageId: incoming.id }, "PUT")
        .then(() => hooks.current.refresh())
        .catch(() => {
          lastRead.current = "";
        });
    };
    const frame = requestAnimationFrame(mark);
    node.addEventListener("scroll", mark);
    document.addEventListener("visibilitychange", mark);
    return () => {
      cancelAnimationFrame(frame);
      node.removeEventListener("scroll", mark);
      document.removeEventListener("visibilitychange", mark);
    };
  }, [items, path]);
  async function older() {
    if (loading || !items.length) return;
    load(true);
    fail("");
    try {
      const page = await read<Page>(path + "?before=" + items[0].id);
      const node = log.current,
        height = node?.scrollHeight || 0;
      show((old) => [...page.items, ...old]);
      setMore(page.more);
      requestAnimationFrame(() => {
        if (node) node.scrollTop = node.scrollHeight - height;
      });
    } catch (e) {
      fail((e as Error).message);
    } finally {
      load(false);
    }
  }
  async function send() {
    if (busy || !draft.trim() || !ready) return;
    setBusy(true);
    fail("");
    try {
      key.current ||= crypto.randomUUID();
      await read(path, { requestId: key.current, body: draft.trim() }, "PUT");
      edit("");
      key.current = "";
      if (log.current) log.current.scrollTop = log.current.scrollHeight;
      retry((n) => n + 1);
      refresh();
    } catch (e) {
      fail((e as Error).message);
      retry((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <header className="bc-head">
        <a href={base} aria-label="بازگشت به گفتگوها">
          <ArrowRight size={20} />
        </a>
        <span className="bc-avatar">{room.partner.slice(0, 1)}</span>
        <div>
          <strong>{room.partner}</strong>
          <small>
            {host ? "مسافر" : "میزبان"} · {room.title}
          </small>
        </div>
        <a className="bc-res" href={(host ? "/reservations/" : "/account/bookings/") + room.bookingId}>
          رزرو <bdi>{room.bookingId.slice(0, 8)}</bdi>
        </a>
      </header>
      <div className="bc-info">
        <ShieldCheck size={18} />
        {host ? (
          "پرداخت تأیید شده"
        ) : (
          <a href={"/payment/" + room.bookingId}>
            <ReceiptText size={16} />
            رسید پرداخت
          </a>
        )}
        <span>
          {date(room.arrival)} تا {date(room.departure)}
        </span>
      </div>
      <div
        className="bc-log"
        role="log"
        aria-label="پیام‌های رزرو"
        ref={log}
        onScroll={(e) => {
          const el = e.currentTarget;
          setAway(el.scrollHeight - el.scrollTop - el.clientHeight > 70);
        }}
      >
        {blocked ? (
          <p role="alert">{blocked}</p>
        ) : !ready ? (
          <p>دریافت پیام‌ها…</p>
        ) : !items.length ? (
          <div className="bc-empty">
            <MessagesSquare size={36} />
            <b>شروع گفتگو با {room.partner}</b>
            <p>درباره زمان ورود، تحویل کلید یا مسیر اقامتگاه هماهنگ کنید.</p>
          </div>
        ) : (
          <>
            {more && (
              <button disabled={loading} onClick={older}>
                پیام‌های قبلی
              </button>
            )}
            {items.map((m) => (
              <div key={m.id} data-id={m.id} className={"bc-bubble" + (m.mine ? " bc-mine" : "")}>
                <div dir="auto">{m.body}</div>
                <small>
                  {clock(m.sentUtc)}{" "}
                  {m.mine &&
                    (m.seen ? (
                      <CheckCheck size={16} aria-label="خوانده شده" />
                    ) : (
                      <Check size={16} aria-label="ارسال شده" />
                    ))}
                </small>
              </div>
            ))}
          </>
        )}
      </div>
      <div className="bc-bottom">
        {away && ready && (
          <button
            className="bc-jump"
            onClick={() => {
              if (log.current) log.current.scrollTop = log.current.scrollHeight;
            }}
          >
            <ChevronDown />
            آخرین پیام
          </button>
        )}
        {!host && ready && !draft && !busy && (
          <div className="bc-prompts" aria-label="پیام‌های پیشنهادی">
            {suggestions.map(({ label, Icon, body }) => (
              <button
                type="button"
                key={label}
                onClick={() => {
                  key.current = "";
                  edit(body);
                  input.current?.focus();
                }}
              >
                <Icon />
                {label}
              </button>
            ))}
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <textarea
            ref={input}
            disabled={!ready || busy}
            rows={2}
            placeholder="پیام خود را بنویسید…"
            aria-label="متن پیام"
            value={draft}
            maxLength={2000}
            onChange={(e) => {
              key.current = "";
              edit(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <button disabled={!ready || busy || !draft.trim()} aria-label="ارسال پیام">
            <Send size={19} />
            ارسال
          </button>
        </form>
        <small>
          رمز و اطلاعات بانکی را در گفتگو ارسال نکنید. <bdi>{fa(draft.length)} / ۲٬۰۰۰</bdi>
        </small>
      </div>
    </>
  );
}
