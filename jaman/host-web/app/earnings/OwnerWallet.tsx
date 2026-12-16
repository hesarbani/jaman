import {ListSearch} from "../../../../Web/ListFilters";
import {matchesList} from "../../../../Shared/stays";
import { useEffect, useRef, useState } from "react";
import { Wallet, ArrowDownLeft, ArrowUpRight, LockKeyhole, Landmark, RefreshCw } from "lucide-react";
import type { Props } from "../../../../Web/ui";
import { bank } from "../../../../Web/payouts";
import OwnerPayouts from "../OwnerPayouts";
import "./wallet.css";

type Input = Pick<Props, "data" | "read" | "demo"> & { request: boolean };
const kinds = {
  payment: "پرداخت رزرو",
  fee: "کمیسیون",
  payout: "تسویه",
  reverse: "برگشت سند",
  transfer: "انتقال وجه",
};
type Summary = {
  exists: true;
  code: string;
  balance: string;
  incoming: string;
  outgoing: string;
  available: string;
  reserved: string;
  limit: string;
  delayDays: number;
  stamp: string;
  blocks: string[];
  frozen: boolean;
  banks: { id: string; bankName?: string; lastFour: string; isDefault: boolean }[];
  eligible: {
    bookingId: string;
    title: string;
    departure: string;
    gross: string;
    fee: string;
    net: string;
  }[];
  statement: {
    total: number;
    size: number;
    items: {
      id: string;
      postedUtc: string;
      direction: string;
      amountIrr: string;
      kind: keyof typeof kinds;
    }[];
  };
};
const money = (n: string | bigint) => BigInt(n).toLocaleString("fa-IR") + " ریال";
const num = (n: number) => n.toLocaleString("fa-IR");
const date = (s: string) =>
  new Date(s.length === 10 ? s : s.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "medium",
    timeStyle: s.length === 10 ? undefined : "short",
  });
const requestPath = "/host/earnings/request";
function Withdrawal({ v, read, reload }: { v: Summary; read: Input["read"]; reload: () => void }) {
  const [ids, select] = useState<string[]>([]),
    [account, choose] = useState(v.banks[0]?.id || ""),
    [confirmed, confirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  const key = useRef("");
  function reset() {
    confirm(false);
    fail("");
    key.current = "";
  }
  const [query,search]=useState("");
  const visible=v.eligible.filter(b=>matchesList(query,b.title,b.bookingId,b.departure,date(b.departure)));
  const allVisible=visible.length>0&&visible.every(b=>ids.includes(b.bookingId));
  const selected = v.eligible.filter((x) => ids.includes(x.bookingId));
  const total = selected.reduce((sum, x) => sum + BigInt(x.net), BigInt(0));
  const over = total > BigInt(v.limit) || ids.length > 500;
  const valid = confirmed && account && ids.length && !over && !v.blocks.length;
  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    fail("");
    try {
      key.current ||= crypto.randomUUID();
      const id = await read<string>(
        "host/payouts",
        {
          requestId: key.current,
          bankId: account,
          bookings: ids,
          amountIrr: total.toString(),
          stamp: v.stamp,
          confirm: true,
        },
        "PUT",
      );
      location.assign("/earnings?requested=" + encodeURIComponent(id));
    } catch (e) {
      fail((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <fieldset className="ow-form" disabled={busy}>
      <div className="panel stack">
        <div className="ow-row">
          <h3>۱. انتخاب رزروها</h3>
          {visible.length > 0 && visible.length <= 500 && (
            <button
              onClick={() => {
                reset();
                const shown=new Set(visible.map(x=>x.bookingId));
                select(allVisible?ids.filter(id=>!shown.has(id)):[...new Set([...ids,...shown])]);
              }}
            >
              {allVisible ? "لغو انتخاب همه" : "انتخاب همه"}{query.trim()?" نتایج":""}
            </button>
          )}
        </div>
        <p>
          مبلغ هر رزرو به‌صورت کامل پس از کسر کمیسیون تسویه می‌شود. در هر درخواست حداکثر ۵۰۰ رزرو انتخاب
          کنید.
        </p>
        <ListSearch value={query} onChange={search} label="نام ویلا، تاریخ خروج یا کد رزرو"/>
        <small>{visible.length.toLocaleString("fa-IR")} نتیجه · {ids.length.toLocaleString("fa-IR")} رزرو انتخاب شده در کل فهرست</small>
        {visible.map((x) => (
          <label key={x.bookingId} className="ow-item">
            <input
              type="checkbox"
              checked={ids.includes(x.bookingId)}
              onChange={(e) => {
                reset();
                select(e.target.checked ? [...ids, x.bookingId] : ids.filter((id) => id !== x.bookingId));
              }}
            />
            <span>
              <strong>{x.title}</strong>
              <small>
                خروج {date(x.departure)} · کد <bdi>{x.bookingId.slice(0, 8)}</bdi>
              </small>
              <small>
                ناخالص {money(x.gross)} · کمیسیون {money(x.fee)}
              </small>
            </span>
            <b>{money(x.net)}</b>
          </label>
        ))}
      </div>
      <div className="panel stack">
        <h3>۲. حساب مقصد</h3>
        {v.banks.map((b) => (
          <label className="ow-item" key={b.id}>
            <input
              type="radio"
              name="destination"
              checked={account === b.id}
              onChange={() => {
                reset();
                choose(b.id);
              }}
            />
            <Landmark size={20} />
            {b.bankName || "حساب تأییدشده"} <bdi dir="ltr">{bank(b.lastFour)}</bdi>
            {b.isDefault && <small>پیش‌فرض</small>}
          </label>
        ))}
        {!v.banks.length && <p>حساب تأییدشده‌ای در دسترس نیست.</p>}
      </div>
      <div className="panel stack">
        <h3>۳. تأیید نهایی</h3>
        <div className="ow-row">
          <span>خالص {num(ids.length)} رزرو</span>
          <strong>{money(total)}</strong>
        </div>
        {over && <p role="alert">مبلغ یا تعداد رزروها از سقف مجاز بیشتر است.</p>}
        <label className="ow-check">
          <input
            type="checkbox"
            checked={confirmed}
            disabled={!ids.length || over || !!v.blocks.length}
            onChange={(e) => confirm(e.target.checked)}
          />
          مبلغ و حساب مقصد را تأیید می‌کنم. تا پایان بررسی، مبلغ در کیف پول رزرو می‌شود.
        </label>
        {error && (
          <div role="alert">
            {error} <button onClick={reload}>دریافت اطلاعات جدید</button>
          </div>
        )}
        <button className="ow-action" disabled={!valid || busy} onClick={submit}>
          {busy ? "در حال ثبت…" : "ثبت درخواست تسویه"}
        </button>
      </div>
    </fieldset>
  );
}
export default function OwnerWallet({ data, read, demo, request }: Input) {
  const [tick, refresh] = useState(0),
    [filter, setFilter] = useState(""),
    [page, setPage] = useState(1),
    [v, show] = useState<Summary | { exists: false }>(),
    [error, fail] = useState("");
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  const reload = () => refresh((n) => n + 1);
  useEffect(() => {
    let active = true;
    show(undefined);
    fail("");
    reader
      .current<Summary | { exists: false }>("host/wallet?page=" + page + filter)
      .then((x) => {
        if (active) show(x);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [data, tick, page, filter]);
  return (
    <div className="ow">
      <div className="ow-row">
        {request ? (
          <a href="/earnings">بازگشت به کیف پول</a>
        ) : (
          <a href="/host/bank-accounts">
            <Landmark size={18} /> مدیریت حساب‌های بانکی
          </a>
        )}
        <button onClick={reload}>
          <RefreshCw size={16} /> به‌روزرسانی
        </button>
      </div>
      {error ? (
        <div className="panel" role="alert">
          {error}{" "}
          <button
            onClick={() => {
              setFilter("");
              setPage(1);
              reload();
            }}
          >
            بازنشانی و تلاش دوباره
          </button>
        </div>
      ) : !v ? (
        <div role="status">دریافت کیف پول…</div>
      ) : !v.exists ? (
        <section className="panel stack">
          <h3>کیف پول مالک هنوز ایجاد نشده است.</h3>
          <a href="/host/verification">بررسی احراز هویت</a>
        </section>
      ) : (
        <>
          <section className="ow-hero">
            <div>
              <span>
                <Wallet size={22} /> مانده کیف پول <bdi>{v.code}</bdi> {v.frozen && "· مسدود"}
              </span>
              <strong>{money(v.balance)}</strong>
              <small>
                مانده آزاد {money(v.available)} · رزرو شده {money(v.reserved)}
              </small>
            </div>
            <div>
              <span>سقف درخواست تسویه</span>
              <strong>{money(v.limit)}</strong>
              {!request &&
                (BigInt(v.limit) > 0 && v.eligible.some((x) => BigInt(x.net) <= BigInt(v.limit)) ? (
                  <a className="ow-action" href={requestPath}>
                    درخواست تسویه <ArrowUpRight size={18} />
                  </a>
                ) : (
                  <button disabled>درخواست تسویه</button>
                ))}
            </div>
          </section>
          {!request && (
            <div className="ow-grid">
              {(
                [
                  [ArrowDownLeft, "کل واریزی‌ها", money(v.incoming)],
                  [ArrowUpRight, "کل برداشت‌ها", money(v.outgoing)],
                  [LockKeyhole, "رزروهای واجد شرایط", num(v.eligible.length) + " رزرو"],
                ] as const
              ).map(([Icon, title, value]) => (
                <div className="panel" key={title}>
                  <Icon size={21} />
                  <span>{title}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
          )}
          <section className="panel stack">
            <h3>شرایط تسویه</h3>
            <p>
              رزرو تأییدشده با پرداخت قطعی،{" "}
              {v.delayDays ? num(v.delayDays) + " روز پس از خروج" : "از روز خروج"} و پس از رفع اختلاف مالی و
              تعیین تکلیف استرداد، قابل انتخاب است.
            </p>
            {!v.eligible.length ? (
              <b>فعلاً رزروی با این شرایط ندارید.</b>
            ) : (
              !v.blocks.length &&
              !v.eligible.some((x) => BigInt(x.net) <= BigInt(v.limit)) && (
                <b>مانده آزاد برای تسویه یک رزرو کافی نیست.</b>
              )
            )}
            {v.blocks.length > 0 && (
              <ul>
                {v.blocks.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
            <div className="ow-links">
              {request && <a href="/host/bank-accounts">مدیریت حساب‌های بانکی</a>}
              {v.blocks.length > 0 && (
                <>
                  <a href="/host/verification">بررسی احراز هویت</a>
                  <a href="/support">پشتیبانی</a>
                </>
              )}
              {!demo && (
                <button
                  onClick={async () => {
                    await (
                      await import("../../../../Web/identity")
                    ).beginLogin(location.pathname, undefined, false, true, true);
                  }}
                >
                  ورود مجدد برای تأیید عملیات
                </button>
              )}
            </div>
          </section>
          {request ? <Withdrawal v={v} read={read} reload={reload} /> : null}
        </>
      )}
      {!request && <OwnerPayouts key={tick} read={read} reload={reload} />}
      {!request && v?.exists && (
        <section className="panel stack">
          <div className="ow-row">
            <h3>گردش کیف پول</h3>
            <small>{num(v.statement.total)} سند · زمان تهران</small>
          </div>
          <form
            className="ow-links"
            onSubmit={(e) => {
              e.preventDefault();
              const q = new URLSearchParams();
              new FormData(e.currentTarget).forEach((value, k) => {
                if (value) q.set(k, String(value));
              });
              setFilter("&" + q);
              setPage(1);
            }}
          >
            <label>
              نوع گردش
              <select name="direction" defaultValue={new URLSearchParams(filter).get("direction") || ""}>
                <option value="">همه</option>
                <option value="credit">واریز</option>
                <option value="debit">برداشت</option>
              </select>
            </label>
            {["from", "to"].map((k, i) => (
              <label key={k}>
                {i ? "تا تاریخ" : "از تاریخ"} (میلادی)
                <input type="date" name={k} defaultValue={new URLSearchParams(filter).get(k) || ""} />
              </label>
            ))}
            <button>اعمال فیلتر</button>
            <button
              type="button"
              onClick={() => {
                setPage(1);
                setFilter("");
                reload();
              }}
            >
              پاک کردن
            </button>
          </form>
          {!v.statement.items.length && <p>گردشی با این مشخصات پیدا نشد.</p>}
          {v.statement.items.map((x) => (
            <div key={x.id} className="ow-row ow-line">
              <span>
                {kinds[x.kind]}
                <small>
                  {date(x.postedUtc)} · <bdi>{x.id.slice(0, 8)}</bdi>
                </small>
              </span>
              <b className={x.direction}>
                {x.direction === "credit" ? "واریز" : "برداشت"} {money(x.amountIrr)}
              </b>
            </div>
          ))}
          <div className="ow-links">
            {page > 1 && <button onClick={() => setPage(page - 1)}>قبلی</button>}
            {page * v.statement.size < v.statement.total && (
              <button onClick={() => setPage(page + 1)}>بعدی</button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
