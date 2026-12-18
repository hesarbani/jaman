"use client";
import { useEffect, useState, useRef, type ReactNode } from "react";
import {useBookingFilters} from "./ListFilters";
import {RecordedCosts} from "./GuestCosts";
import GuestConditions from "./GuestConditions";
import PanelLogin from "./PanelLogin";
import {
  Bell,
  ChevronLeft,
  LogOut,
  RefreshCw,
  X,
  Mountain,
  Search,
  CalendarDays,
  Users,
  House,
  CircleCheck,
  MessageSquare,
  TriangleAlert,
  User,
  ChartColumn,
  CreditCard,
  Layers,
  Settings,
  List,
  Menu,
  Plus,
  MapPin,
  Heart,
  Star,
  Trees,
  Building,
  Palmtree,
  Gem,
  Tag,
  Sprout,
  Waves,
  Check,
  ArrowLeft,
  ArrowRight,
  Pencil,
  Eye,
  Download,
  CircleHelp,
  Mail,
  Filter,
  LayoutGrid,
} from "lucide-react";

import { client, deviceHeaders, resetDemoSession } from "./session";
import {
  clearPending,
  SessionExpired,
  roles,
  labels,
  date,
  fa,
  money,
  shift,
  type Role,
  type Workspace,
  type Stay,
} from "../Shared/stays";
import scenery from "../Documentation/Web-Manager/1.png";
import homes from "../Documentation/Web-User/1.png";
export const icons = {
  Bell,
  ChevronLeft,
  LogOut,
  RefreshCw,
  X,
  Mountain,
  Search,
  CalendarDays,
  Users,
  House,
  CircleCheck,
  MessageSquare,
  TriangleAlert,
  User,
  ChartColumn,
  CreditCard,
  Layers,
  Settings,
  List,
  Menu,
  Plus,
  MapPin,
  Heart,
  Star,
  Trees,
  Building,
  Palmtree,
  Gem,
  Tag,
  Sprout,
  Waves,
  Check,
  ArrowLeft,
  ArrowRight,
  Pencil,
  Eye,
  Download,
  CircleHelp,
  Mail,
  Filter,
  LayoutGrid,
};
const production = process.env.NODE_ENV === "production";
const fixtures = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_JAMAN_FIXTURES === "1";
const url = production ? "/internal" : (process.env.NEXT_PUBLIC_JAMAN_API ?? "http://localhost:4000");
export type Action = (
  path: string,
  body: object,
  method?: string,
  done?: (id: string) => void,
  failure?: (message: string) => void,
) => Promise<boolean>;
export type Props = {
  read: <T>(path: string, body?: object, method?: string) => Promise<T>;
  unavailable: (a: string, d: string, guests?: number) => Promise<string[]>;
  data: Workspace;
  run: Action;
  logout: () => void;
  refresh: () => void;
  demo: boolean;
};
export function Session({ role, children, browse }: { role: Role; children: (p: Props) => ReactNode; browse?: ReactNode }) {
  const [key, setKey] = useState(""),
    [visitor, setVisitor] = useState(false),
    [publicOnly, setPublicOnly] = useState(false),
    [panelOtp, setPanelOtp] = useState(false),
    [demo, setDemo] = useState(false),
    [busy, setBusy] = useState(false);
  const [data, setData] = useState<Workspace>(),
    [error, setError] = useState(""),
    [checking, setChecking] = useState(true);
  const started = useRef(false);
  const [expires, expire] = useState(0);
  useEffect(() => {
    if (!expires) return;
    const timeout = setTimeout(logout, Math.max(0, expires - Date.now()));
    return () => clearTimeout(timeout);
  }, [expires]);
  async function load(token: string) {
    const value = await client(url, token)<Workspace>("workspace");
    if (value.me.role !== role) throw Error("این کلید برای پنل دیگری است");
    setKey(token);
    setData(value);
    if (fixtures && (token === role || token === role + "2")) sessionStorage.setItem("demo-" + role, token);
  }
  function redirectAdmin(reason = "") {
    const params = new URLSearchParams({ returnTo: location.pathname + location.search });
    if (reason) params.set("reason", reason);
    location.replace("/admin/login?" + params);
  }
  async function start() {
    setChecking(true);
    setError("");
    try {
      const callback = new URLSearchParams(location.search).has("state");
      if (callback && production && location.protocol !== "https:") throw Error("برای ورود به اتصال امن HTTPS نیاز است.");
      if (callback) {
        const user = await (await import("./identity")).finishLogin();
        const signup = role === "host" && (user.state as {hostSignup?:boolean}|undefined)?.hostSignup===true;
        if (production) {
          const response = await fetch(signup?"/internal/session?register=host":"/internal/session", {
            method: "POST",
            headers: { ...deviceHeaders(), Authorization: "Bearer " + user.access_token },
          });
          if (role === "admin" && response.status === 429) {
            redirectAdmin("limited");
            return;
          }
          if (!response.ok) throw Error(signup?"ثبت‌نام انجام نشد. تأیید شماره همراه یا حساب قبلی را بررسی کنید.":"ورود به این پنل ممکن نیست");
          const path = (user.state as { returnTo?: string } | undefined)?.returnTo;
          const target = new URL(path || "/", location.origin);
          location.replace(target.origin === location.origin ? target.href : "/");
          return;
        }
        if(signup)await client(url,user.access_token)("auth/host-register",{});
        await load(user.access_token);
        expire((user.expires_at ?? Math.floor(Date.now() / 1000) + 900) * 1000);
        return;
      }
      const mode = await client(url, "")<{ demo: boolean; publicOnly?: boolean; panelOtp?: boolean }>("mode");
      if (typeof mode.demo !== "boolean" || (mode.demo && !fixtures)) throw Error("سرویس ورود در دسترس نیست.");
      if (role === "guest" && browse && (mode.publicOnly || (production && location.protocol !== "https:"))) {
        setVisitor(true);
        return;
      }
      if (mode.publicOnly === true) {
        if (role === "admin") redirectAdmin();
        else setPublicOnly(true);
        return;
      }
      if (production && location.protocol !== "https:") throw Error("برای ورود به اتصال امن HTTPS نیاز است.");
      setDemo(fixtures && mode.demo);
      setPanelOtp(mode.panelOtp === true);
      if (!production && role !== "guest" && mode.panelOtp && sessionStorage.getItem(role + "-otp-token")) {
        await load(sessionStorage.getItem(role + "-otp-token")!);
        return;
      }
      if (production) {
        try {
          await load("");
          return;
        } catch (e) {
          if (!(e instanceof SessionExpired)) throw e;
        }
      }
      if (role === "guest" && !production && sessionStorage.getItem("guest-otp-token")) {
        await load(sessionStorage.getItem("guest-otp-token")!);
        return;
      }
      if (role === "admin") {
        const adminId = fixtures ? sessionStorage.getItem("demo-admin") : null;
        if (fixtures && mode.demo && (adminId === "admin" || adminId === "operator")) await load(adminId);
        else redirectAdmin();
      } else if (fixtures && mode.demo && sessionStorage.getItem("demo-" + role) !== "out")
        await load(sessionStorage.getItem("demo-" + role) || role);
      else if (role === "guest" && browse) setVisitor(true);
    } catch (e) {
      if (e instanceof SessionExpired && !production) {
        sessionStorage.removeItem(role + "-otp-token");
        if (fixtures) sessionStorage.setItem("demo-" + role, "out");
        resetDemoSession();
      }
      if (role === "admin") {
        redirectAdmin("failed");
        return;
      }
      setError((e as Error).message);
    } finally {
      setChecking(false);
    }
  }
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void start();
    }
  }, []);
  async function sync(
    token: string,
    path?: string,
    body?: object,
    method?: string,
    done?: (id: string) => void,
    failure?: (message: string) => void,
  ) {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      const result = path ? await client(url, token)<string>(path, body, method) : undefined;
      await load(token);
      if (result) done?.(result);
      return true;
    } catch (e) {
      if (e instanceof SessionExpired) logout();
      failure?.((e as Error).message);
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    function restore(event: PageTransitionEvent) {
      if (event.persisted) location.reload();
    }
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);
  useEffect(() => {
    if (!data) return;
    let live = true;
    const check = () => {
      if (document.visibilityState === "visible")
        void client(
          url,
          key,
        )("auth/check").catch((e) => {
          if (live && e instanceof SessionExpired) logout();
        });
    };
    const timer = setInterval(check, 60000);
    document.addEventListener("visibilitychange", check);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [data, key]);
  function logout() {
    if (role === "guest" && browse) setVisitor(true);
    sessionStorage.removeItem(role + "-otp-token");
    if (!production && key) {
      void client(url, key)("auth/logout", {}).catch(() => setError("خروج از سرور کامل نشد."));
      resetDemoSession();
    }
    if (role === "admin") {
      if (fixtures) sessionStorage.removeItem("demo-admin");
      clearPending();
      setData(undefined);
      if (!production) {
        location.replace("/admin/login");
        return;
      }
      void fetch("/internal/session", { method: "DELETE", keepalive: true })
        .then((r) => location.replace("/admin/login" + (r.ok ? "" : "?reason=logout")))
        .catch(() => location.replace("/admin/login?reason=logout"));
      return;
    }
    if (production)
      void fetch("/internal/session", { method: "DELETE", keepalive: true })
        .then((response) => {
          if (!response.ok) throw Error();
        })
        .catch(() => setError("خروج از حساب کامل نشد. دوباره تلاش کنید."));
    clearPending();
    expire(0);
    if (expires) void import("./identity").then(async (m) => (await m.identity()).removeUser());
    setData(undefined);
    setKey("");
    if (fixtures) sessionStorage.setItem("demo-" + role, "out");
  }
  return (
    <div
      dir="rtl"
      style={
        {
          "--forest": "url(" + scenery.src + ")",
          "--homes": "url(" + homes.src + ")",
        } as React.CSSProperties
      }
    >
      {visitor && browse ? browse : publicOnly ? (
        <main className="login">
          <section className="panel stack" role="status">
            <Mountain size={56} />
            <h1>جامان | {roles[role]}</h1>
            <p>فعلاً فقط مطالب عمومی جامان در دسترس است. ورود و ثبت‌نام هنوز فعال نشده‌اند.</p>
            <a className="primary" href={role === "guest" ? "/blog" : "//jaman.ir/blog"}>مشاهدهٔ مجله سفر</a>
          </section>
        </main>
      ) : data ? (
        children({
          data,
          read: client(url, key),
          unavailable: (a, d, guests=1) => client(url, key)<string[]>("unavailable?arrival=" + a + "&departure=" + d + "&guests=" + guests),
          run: (p, b, m, done, failure) => sync(key, p, b, m, done, failure),
          logout,
          refresh: () => void sync(key),
          demo,
        })
      ) : role === "host" && panelOtp ? (
        <main className="login"><PanelLogin role="host" back={location.pathname + location.search} /></main>
      ) : role === "admin" ? (
        <main className="login" role="status">
          در حال بررسی دسترسی…
        </main>
      ) : (
        <main className="login">
          <form
            className="panel stack"
            onSubmit={(e) => {
              e.preventDefault();
              void import("./identity")
                  .then((m) => m.beginLogin(undefined,undefined,false,role==="host"))
                  .catch(() => setError("اتصال به سرویس ورود ممکن نیست"));
            }}
          >
            <Mountain size={56} />
            <h1>جامان | ورود {roles[role]}</h1>
            {role==="guest"&&!checking&&<a className="primary" href={"/auth/login?returnTo="+encodeURIComponent(location.pathname+location.search)}>ورود یا ثبت‌نام با پیامک</a>}
            {role==="host"&&<a href="/host/register">ثبت‌نام به‌عنوان مالک جدید</a>}
            {checking ? (
              "در حال اتصال…"
            ) : fixtures && demo ? (
              <>
                <button type="button" className="primary" onClick={() => sync(role)}>
                  ورود آزمایشی
                </button>
                {demo && (
                  <button type="button" onClick={() => sync(role + "2")}>
                    حساب آزمایشی دوم
                  </button>
                )}
              </>
            ) : (
              <>
                {!(role === "guest" && panelOtp) && <button className="primary">ورود</button>}
                <button type="button" onClick={start}>
                  اتصال مجدد
                </button>
              </>
            )}
          </form>
        </main>
      )}
      {busy && <div className="busy">در حال پردازش…</div>}
      {error && (
        <button role="alert" className="error" onClick={() => setError("")}>
          {error}
          <X />
        </button>
      )}
    </div>
  );
}
export {default as Inbox} from "./Inbox";
export function Photo({ i = 0 }: { i?: number }) {
  if (!fixtures) return <div className="photo" style={{background:"#eef3f6",display:"grid",placeItems:"center",color:"#536475"}}>بدون تصویر</div>;
  return (
    <div
      aria-hidden
      className="photo"
      style={{ backgroundPosition: [63.6, 35.6, 9, 91.3][i] + "% 74.9%" }}
    />
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [close]);
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section className="panel stack dialog" role="dialog" aria-modal aria-label={title}>
        <div className="row">
          <h2>{title}</h2>
          <button aria-label="بستن" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
export function Badge({ status }: { status: string }) {
  return <span className={"badge " + status}>{labels[status] || status}</span>;
}
export function Empty() {
  return <p className="empty">موردی برای نمایش وجود ندارد</p>;
}
export function SearchBox({ value, change }: { value: string; change: (s: string) => void }) {
  return (
    <label className="search">
      <Search />
      <input placeholder="جست‌وجو…" value={value} onChange={(e) => change(e.target.value)} />
    </label>
  );
}
export function PageList({ items }: { items: ReactNode[] }) {
  const [page, set] = useState(0),
    last = Math.max(0, Math.ceil(items.length / 8) - 1),
    index = Math.min(page, last);
  return items.length ? (
    <>
      {items.slice(index * 8, index * 8 + 8)}
      {last > 0 && (
        <div className="row">
          <button disabled={!index} onClick={() => set(index - 1)}>
            قبلی
          </button>
          {fa(index + 1)} از {fa(last + 1)}
          <button disabled={index === last} onClick={() => set(index + 1)}>
            بعدی
          </button>
        </div>
      )}
    </>
  ) : (
    <Empty />
  );
}
function ChatAccess({id,guest,read}:{id:string;guest:boolean;read:Props["read"]}){
  const [allowed,set]=useState<boolean>();
  useEffect(()=>{
    let live=true;
    read<{bookingId:string}[]>("chats?bookingId="+id)
      .then(rows=>{if(live)set(rows.some(r=>r.bookingId===id))})
      .catch(()=>{if(live)set(false)});
    return ()=>{live=false};
  },[id,read]);
  if(allowed===undefined)return <small>بررسی دسترسی به گفتگو…</small>;
  return allowed?<a className="primary" href={(guest?"/account":"/host")+"/messages?booking="+id}>{guest?"گفتگو با میزبان":"گفتگو با مسافر"}</a>:<small>گفتگو پس از تأیید رزرو و پرداخت کامل فعال می‌شود.</small>
}
export function Reservations({
  statusFilter,
  read,
  bookingId,
  data,
  run,
}: {
  statusFilter?:{value:string;change:(v:string)=>void};
  read?: Props["read"];
  bookingId?: string;
  data: Workspace;
  run: Action;
}) {
  const filtered=useBookingFilters(data,data.bookings,statusFilter,statusFilter?new URLSearchParams(location.search).get("q")||"":"");
  const guest=data.me.role==="guest";
  const b = data.bookings.find((x) => x.id === bookingId);
  const base = data.me.role === "guest" ? "/account/bookings" : "/reservations";
  const [reason, why] = useState("");
  if (bookingId && !b)
    return (
      <p role="alert">
        رزرو پیدا نشد. <a href={base}>فهرست رزروها</a>
      </p>
    );
  async function decide(status: string) {
    if (b && (await run("bookings/" + b.id, { status, reason }))) location.replace(base);
  }
  return (
    <section className={guest?"panel list":"panel list lf-bookings"}>
      {!guest&&filtered.bar}
      <div className="line headings">
        <strong>اقامتگاه</strong>
        <span>ورود و خروج</span>
        <span>مبلغ کل</span>
        <span>وضعیت</span>
        <span>جزئیات</span>
      </div>
      <PageList
        key={guest?"guest":filtered.key}
        items={(guest?data.bookings:filtered.items).map((x) => (
          <button
            className="line"
            key={x.id}
            onClick={() => {
              location.assign(base + "/" + x.id);
              why("");
            }}
          >
            <b>{x.title}</b>
            <span>
              {date(x.arrival)} تا {date(x.departure)}
            </span>
            <span>{money(x.totalIrr)}</span>
            <Badge status={x.status} />
            <Eye />
          </button>
        ))}
      />
      {b && (
        <Modal title="جزئیات رزرو" close={() => location.replace(base)}>
          <h3>
            {b.title} <Badge status={b.status} />
          </h3>
          <small dir="ltr">{b.id}</small>
          <div>
            {date(b.arrival)} تا {date(b.departure)} · {fa(b.guests)} نفر
          </div>
          {data.me.role==="guest"&&read?<RecordedCosts booking={b} read={read}/>:<>
            {!!b.discountIrr && <p>مبلغ اولیه {money(b.totalIrr+b.discountIrr)} · تخفیف {money(b.discountIrr)}</p>}
            <b>{money(b.totalIrr)}</b>
          </>}
          {data.me.role==="guest"&&<a className="primary" href={"/payment/"+b.id}>{b.status==="requested"?"پیگیری وضعیت پرداخت":"پرداخت و مشاهده رسید"}</a>}
          {data.me.role==="guest"&&b.status==="confirmed"&&(
            b.departure<data.today?<a className="link" href={"/account/reviews?booking="+b.id}>ثبت و پیگیری نظر و امتیاز</a>
              :<small>از روز بعد از خروج می‌توانید برای این سفر نظر و امتیاز ثبت کنید.</small>)}
          <p>{b.reason}</p>
          {read&&data.me.role==="guest"&&<GuestConditions read={read} booking={b} stay={data.stays.find(s=>s.id===b.stayId)}/>} 
          {b.enteredUtc&&<small>ورود ثبت‌شده · {new Date(b.enteredUtc.replace(/Z?$/,"Z")).toLocaleString("fa-IR",{timeZone:"Asia/Tehran"})}</small>}
          {b.exitedUtc&&<small>خروج ثبت‌شده · {new Date(b.exitedUtc.replace(/Z?$/,"Z")).toLocaleString("fa-IR",{timeZone:"Asia/Tehran"})}</small>}
          {data.me.role==="host"&&b.status==="confirmed"&&<a href={"/host/checkin?booking="+b.id}>ورود و خروج مسافر</a>}
          {read&&b.status!=="cancelled"&&<ChatAccess key={b.id} id={b.id} read={read} guest={data.me.role==="guest"}/>} 
          {data.me.role!=="admin"&&<a href={(data.me.role==="guest"?"/account":"/host")+"/disputes?booking="+b.id}>ثبت و پیگیری اختلاف این رزرو</a>}
          {(data.me.role !== "admin" || data.me.permissions?.includes("bookings.manage")) &&
            b.status !== "cancelled" &&
            !b.enteredUtc && b.arrival >= data.today && (
              <>
                {data.me.role === "host" && b.status === "requested" && (
                  <button className="primary" onClick={() => decide("confirmed")}>
                    تأیید درخواست
                  </button>
                )}
                <input placeholder="دلیل لغو" value={reason} onChange={(e) => why(e.target.value)} />
                <button
                  className="danger"
                  disabled={!reason.trim()}
                  onClick={() => {
                    if (confirm("این رزرو لغو شود؟")) void decide("cancelled");
                  }}
                >
                  لغو رزرو
                </button>
              </>
            )}
        </Modal>
      )}
    </section>
  );
}
export {default as Support} from "./TicketPanel";
export function Charts({ data, days }: { data: Workspace; days: number }) {
  const list = data.bookings.filter((b) => b.createdUtc.slice(0, 10) >= shift(data.today, 1 - days));
  const counts = ["confirmed", "requested", "cancelled"].map(
    (k) => list.filter((b) => b.status === k).length,
  );
  const pct = counts.map((n) => Math.round((100 * n) / (list.length || 1)));
  const points = Array.from({ length: 7 }, (_, i) => {
    const start = shift(data.today, 1 - days + Math.floor((i * days) / 7));
    const end = shift(data.today, 1 - days + Math.floor(((i + 1) * days) / 7));
    return {
      start,
      n: list.filter((b) => b.createdUtc.slice(0, 10) >= start && b.createdUtc.slice(0, 10) < end).length,
    };
  });
  const max = Math.max(1, ...points.map((x) => x.n));
  const coords = points.map(({ n }, i) => [i * 100, 154 - (140 * n) / max]);
  return (
    <div className="charts">
      <article className="panel">
        <h3>
          <ChartColumn />
          روند رزروها
        </h3>
        <svg
          viewBox="-12 0 624 180"
          className="chart"
          preserveAspectRatio="none"
          role="img"
          aria-label="تعداد رزرو در هفت بازه"
        >
          <defs>
            <linearGradient id="fade" x2="0%" y2="100%">
              <stop stopColor="#2bd96a" stopOpacity=".5" />
              <stop offset="1" stopColor="#2bd96a" stopOpacity=".04" />
            </linearGradient>
          </defs>
          {[14, 49, 84, 119, 154].map((y) => (
            <path key={y} d={"M0 " + y + "h600"} stroke="#edf0f3" />
          ))}
          <polygon fill="url(#fade)" points={"0,158 " + coords.join(" ") + " 600,158"} />
          <polyline fill="none" stroke="#009637" strokeWidth="3" points={coords.join(" ")} />
          {coords.map(([x, y], i) => (
            <circle key={x} cx={x} cy={y} r={5} fill="white" stroke="#009637" strokeWidth="3">
              <title>{fa(points[i].n)} رزرو</title>
            </circle>
          ))}
        </svg>
        <div className="row ticks" dir="ltr">
          {points.map((x) => (
            <small key={x.start}>{date(x.start).split("/").slice(-2).join("/")}</small>
          ))}
        </div>
      </article>
      <article className="panel">
        <h3>وضعیت رزروها</h3>
        <div className="row split">
          <div className="stack legend">
            {["تأیید شده", "در انتظار", "لغو شده"].map((l, i) => (
              <div className="row" key={l}>
                <i style={{ background: ["#009642", "#ffc034", "#ff6363"][i] }} />
                {l}
                <b>{fa(pct[i])}٪</b>
              </div>
            ))}
          </div>
          <div
            className="ring"
            style={{
              background: list.length
                ? "conic-gradient(#009642 " + pct[0] + "%,#ffc034 0 " + (pct[0] + pct[1]) + "%,#ff6363 0)"
                : "#e5edf0",
            }}
          >
            <strong>
              {fa(list.length)}
              <br />
              رزرو
            </strong>
          </div>
        </div>
      </article>
    </div>
  );
}
