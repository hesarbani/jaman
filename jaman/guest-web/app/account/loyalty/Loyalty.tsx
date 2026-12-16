"use client";
import { useEffect, useRef, useState } from "react";
import {
  Award,
  Copy,
  Gift,
  History,
  RefreshCw,
  Ticket,
  MapPinned,
  ChevronLeft,
  CheckCircle2,
} from "lucide-react";
import { fa, date, money } from "../../../../../Shared/stays";
import type { Props } from "../../../../../Web/ui";
import "./loyalty.css";

type Offer = { points: number; valueIrr: number; minimumIrr: number };
type Voucher = Offer & {
  id: string;
  code?: string;
  status: string;
  issuedUtc: string;
  expiresUtc: string;
  releasedUtc?: string;
  bookingId?: string;
};
type Trip = {
  bookingId: string;
  title: string;
  totalIrr: number;
  departure: string;
  eligible: boolean;
  points: number;
};
type Club = {
  enabled: boolean;
  unitIrr: number;
  days: number;
  offers: Offer[];
  balance: {
    earned: number;
    spent: number;
    held: number;
    balance: number;
    trips: Trip[];
    vouchers: Voucher[];
  };
};
type Read = Props["read"];
const path = "guest/loyalty";
const labels: Record<string, string> = {
  used: "استفاده شده",
  released: "امتیاز آزاد شد",
  expired: "منقضی شده",
  ready: "آماده استفاده",
};
const stamp = (s: string) =>
  new Date(s.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "medium",
    timeStyle: "short",
  });

export function ClubCode({
  read,
  apply,
  amount,
}: {
  read: Read;
  apply: (code: string) => void;
  amount?: number;
}) {
  const [club, set] = useState<Club>(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const ready = club?.balance?.vouchers.filter((v) => v.status === "ready" && v.code);
  return (
    <section className="jc-apply">
      <button
        className="link"
        disabled={busy}
        onClick={async () => {
          if (club) {
            set(undefined);
            return;
          }
          wait(true);
          fail("");
          try {
            set(await read<Club>(path));
          } catch (e) {
            fail((e as Error).message);
          } finally {
            wait(false);
          }
        }}
        aria-expanded={!!club}
      >
        <Gift />
        {busy ? "دریافت پاداش‌ها…" : "استفاده از پاداش باشگاه"}
      </button>
      {error && <small role="alert">{error}</small>}
      {club &&
        (club.enabled ? (
          <>
            <small>موجودی · {fa(Math.max(0, club.balance.balance))} امتیاز</small>
            {ready?.length ? (
              ready.map((v) => (
                <div key={v.id}>
                  <small>حداقل خرید {money(v.minimumIrr)} · جایگزین کد فعلی می‌شود.</small>
                  <button
                    className="primary"
                    disabled={club.balance.balance < 0 || (amount != null && amount < v.minimumIrr)}
                    onClick={() => {
                      apply(v.code!);
                      set(undefined);
                    }}
                  >
                    اعمال {money(v.valueIrr)} تخفیف
                  </button>
                </div>
              ))
            ) : (
              <p>کد فعال ندارید.</p>
            )}
            <a href="/account/loyalty" target="_blank" rel="noopener">
              مدیریت پاداش‌ها در پنجره جدید
            </a>
          </>
        ) : (
          <small>باشگاه فعلاً فعال نیست.</small>
        ))}
    </section>
  );
}

type Operation = { action: "issue" | "release"; id: string; points?: number };
export default function Loyalty({ read, demo }: { read: Read; demo: boolean }) {
  const [page, set] = useState<Club>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [notice, tell] = useState(""),
    [command, plan] = useState<Operation>(),
    [tab, pick] = useState("trips"),
    [tick, refresh] = useState(0);
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let alive = true;
    fail("");
    reader
      .current<Club>(path)
      .then((value) => {
        if (alive) set(value);
      })
      .catch((e) => {
        if (alive) fail(e.message);
      });
    return () => {
      alive = false;
    };
  }, [tick]);
  const update = () => {
    plan(undefined);
    set(undefined);
    refresh((n) => n + 1);
  };
  async function save() {
    if (busy || !command) return;
    wait(true);
    fail("");
    tell("");
    try {
      await read(path, command, "PUT");
      tell(
        command.action === "issue"
          ? "کد شخصی شما صادر شد. در بخش کدهای فعال آن را ببینید."
          : "کد باطل شد و امتیاز آن به موجودی برگشت.",
      );
      pick("codes");
      update();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      tell("کد تخفیف کپی شد.");
      fail("");
    } catch {
      fail("کد را انتخاب و کپی کنید.");
    }
  }
  const retry = (
    <button onClick={update} disabled={busy}>
      <RefreshCw />
      تازه‌سازی
    </button>
  );
  if (!page)
    return (
      <div className="jc">
        {error ? (
          <>
            <p role="alert">{error}</p>
            {retry}
          </>
        ) : (
          "دریافت اطلاعات باشگاه…"
        )}
      </div>
    );
  if (!page.enabled)
    return (
      <div className="jc">
        <p>باشگاه مسافران فعلاً فعال نیست.</p>
        <a href="/account/bookings">سفرهای من</a>
      </div>
    );
  const { earned, spent, held, balance, trips, vouchers } = page.balance;
  const ready = vouchers.filter((v) => v.status === "ready");
  const available = Math.max(0, balance);
  const next = page.offers.find((o) => o.points > available);
  const level = earned >= 250 ? "طلایی" : earned >= 100 ? "نقره‌ای" : "برنزی";
  return (
    <section className="jc">
      <div className="jc-top">
        <div className="jc-pass">
          <div className="jc-row">
            <strong>
              <Award />
              عضویت {level}
            </strong>
            <span>جامان {process.env.NODE_ENV === "development" && demo && "· آزمایشی"}</span>
          </div>
          <p className="jc-total">
            <b>{fa(available)}</b> امتیاز قابل استفاده
          </p>
          <progress aria-label="پیشرفت تا پاداش" max={next?.points || available || 1} value={available} />
          <p>
            {next
              ? fa(next.points - available) + " امتیاز دیگر تا تخفیف " + money(next.valueIrr)
              : "امتیاز هر دو پاداش را دارید."}
          </p>
          <div className="jc-ledger">
            {[
              ["کسب‌شده", earned],
              ["در کد فعال", held],
              ["مصرف‌شده", spent],
            ].map(([t, n]) => (
              <span key={t}>
                {t}
                <b>{fa(Number(n))}</b>
              </span>
            ))}
          </div>
        </div>
        <div className="jc-panel jc-guide">
          <div className="jc-row">
            <h3>
              <MapPinned />
              چطور امتیاز بگیرم؟
            </h3>
            {retry}
          </div>
          <p>
            با هر {money(page.unitIrr)} از مبلغ پرداخت‌شده هر سفر، پس از ثبت خروج توسط میزبان، یک امتیاز
            می‌گیرید.
          </p>
          <small>
            فقط پرداخت کامل و تأییدشده حساب می‌شود. در صورت استرداد وجه یا بررسی مالی، امتیاز آن سفر از
            موجودی کنار گذاشته می‌شود.
          </small>
          <p>
            سطح نقره‌ای از ۱۰۰ و طلایی از ۲۵۰ امتیاز کسب‌شده است. خرج کردن امتیاز سطح شما را تغییر نمی‌دهد.
          </p>
          <a href="/account/bookings">
            مشاهده سفرهای من
            <ChevronLeft />
          </a>
        </div>
      </div>
      {notice && (
        <p role="status">
          <CheckCircle2 />
          {notice}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {balance < 0 && (
        <p role="alert">
          به دلیل تغییر وضعیت سفرها، {fa(-balance)} امتیاز کسری دارید. تا جبران کسری، امکان استفاده از کد
          وجود ندارد.
        </p>
      )}
      {!!ready.length && (
        <div className="jc-panel">
          <h3>
            <Ticket />
            کدهای فعال
          </h3>
          {ready.map((v) => (
            <div key={v.id} className="jc-voucher">
              <div>
                <b>{money(v.valueIrr)} تخفیف</b>
                <small>
                  حداقل خرید {money(v.minimumIrr)} · اعتبار تا {stamp(v.expiresUtc)} به وقت تهران
                </small>
              </div>
              <code dir="ltr">{v.code}</code>
              <button disabled={busy} onClick={() => copy(v.code!)}>
                <Copy />
                کپی کد
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  fail("");
                  tell("");
                  plan({ action: "release", id: v.id });
                }}
              >
                بازگرداندن {fa(v.points)} امتیاز
              </button>
            </div>
          ))}
          <small>
            کد فقط در حساب شما و برای یک رزرو قابل استفاده است. در صورت لغو رزرو، کد تا پایان اعتبار دوباره
            قابل استفاده است.
          </small>
          <a href="/search">
            انتخاب اقامتگاه
            <ChevronLeft />
          </a>
        </div>
      )}
      {command?.action === "release" && (
        <div className="jc-confirm">
          <p>کد استفاده‌نشده باطل و امتیاز آن آزاد شود؟</p>
          <button disabled={busy} className="primary" onClick={save}>
            تأیید بازگردانی
          </button>
          <button disabled={busy} onClick={() => plan(undefined)}>
            انصراف
          </button>
        </div>
      )}
      <div className="jc-row">
        <h3>
          <Gift />
          پاداش‌های سفر
        </h3>
        <small>
          اعتبار هر کد {fa(page.days)} روز است. امتیاز کدهای استفاده‌نشده پس از انقضا آزاد می‌شود.
        </small>
      </div>
      <div className="jc-offers">
        {page.offers.map((o) => (
          <div className="jc-panel jc-ticket" key={o.points}>
            <Ticket />
            <div>
              <b>{money(o.valueIrr)} تخفیف</b>
              <small>حداقل خرید {money(o.minimumIrr)}</small>
              <strong>{fa(o.points)} امتیاز</strong>
            </div>
            {command?.action === "issue" && command.points === o.points ? (
              <div className="jc-confirm">
                <p>با صدور کد، {fa(o.points)} امتیاز کنار گذاشته می‌شود.</p>
                <button className="primary" disabled={busy} onClick={save}>
                  تأیید صدور کد
                </button>
                <button disabled={busy} onClick={() => plan(undefined)}>
                  انصراف
                </button>
              </div>
            ) : (
              <button
                className="primary"
                disabled={busy || held > 0 || available < o.points}
                onClick={() => {
                  fail("");
                  tell("");
                  plan({ action: "issue", id: crypto.randomUUID(), points: o.points });
                }}
              >
                {held
                  ? "کد فعال دارید"
                  : available >= o.points
                    ? "دریافت کد"
                    : fa(o.points - available) + " امتیاز کم دارید"}
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="jc-panel">
        <div className="jc-row">
          <h3>
            <History />
            تاریخچه باشگاه
          </h3>
          <div>
            {[
              ["trips", "امتیاز سفرها"],
              ["codes", "کدهای من"],
            ].map(([value, label]) => (
              <button key={value} aria-pressed={tab === value} onClick={() => pick(value)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {tab === "trips" ? (
          trips.length ? (
            trips.map((t) => (
              <div className="jc-entry" key={t.bookingId}>
                <a href={"/account/bookings/" + t.bookingId}>
                  {t.title}
                  <ChevronLeft />
                </a>
                <span>تاریخ خروج رزرو · {date(t.departure)}</span>
                <span>{money(t.totalIrr)}</span>
                <b>{t.eligible ? fa(t.points) + " امتیاز" : "پرداخت واجد شرایط نیست"}</b>
              </div>
            ))
          ) : (
            <p>پس از ثبت خروج از اولین اقامتگاه، امتیاز سفر را اینجا می‌بینید.</p>
          )
        ) : vouchers.length ? (
          vouchers.map((v) => (
            <div className="jc-entry" key={v.id}>
              <b>{money(v.valueIrr)} تخفیف</b>
              <span>{fa(v.points)} امتیاز</span>
              <span>صدور · {stamp(v.issuedUtc)}</span>
              <span>
                {labels[v.status]} {v.releasedUtc && stamp(v.releasedUtc)}
              </span>
              {v.bookingId && <a href={"/account/bookings/" + v.bookingId}>رزرو مرتبط</a>}
            </div>
          ))
        ) : (
          <p>هنوز کدی دریافت نکرده‌اید.</p>
        )}
      </div>
    </section>
  );
}
