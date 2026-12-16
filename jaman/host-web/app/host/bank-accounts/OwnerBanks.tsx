"use client";
import {FilterRows} from "../../../../../Web/ListFilters";
import { useEffect, useRef, useState } from "react";
import {
  Archive,
  Check,
  ChevronLeft,
  History,
  Landmark,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  X,
} from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { digits, fa } from "../../../../../Shared/stays";
import "./banks.css";

import {ListSearch} from "../../../../../Web/ListFilters";
import {matchesList} from "../../../../../Shared/stays";
const api = "host/bank-accounts";
const samples = process.env.NODE_ENV === "development" ? ["IR850000000000000000001001", "IR580000000000000000001002"] : [];
const actions = { add: "افزودن حساب", default: "انتخاب حساب پیش‌فرض", archive: "بایگانی حساب" };
const events: Record<string, string> = {
  "bank.add": "ثبت و تأیید حساب",
  "bank.archive": "بایگانی حساب",
  "bank.default": "تغییر حساب پیش‌فرض",
  "bank.restore": "تأیید مجدد حساب",
};
type Account = {
  id: string;
  suffix: string;
  bankName?: string;
  verified: boolean;
  verifiedUtc?: string;
  archivedUtc?: string;
  revision: number;
  isDefault: boolean;
  pending: number;
  paid: number;
  links: { id: string; title: string; stayId?: string; submitted: boolean }[];
};
type Page = {
  demo: boolean;
  available: boolean;
  eligible: boolean;
  holder: string;
  accounts: Account[];
  history: { action: string; atUtc: string; resourceId: string }[];
};
type Action = { type: "add" } | { type: "default" | "archive"; bank: Account };
const stamp = (d: string) =>
  new Date(d.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "medium",
    timeStyle: "short",
  });
const masked = (s?: string) => <bdi dir="ltr">IR •• •••• •••• •••• •••• •• {s || "ــــ"}</bdi>;
function valid(iban: string) {
  if (!/^IR\d{24}$/.test(iban) || ["00", "01", "99"].includes(iban.slice(2, 4))) return false;
  let mod = 0;
  for (const digit of iban.slice(4) + "1827" + iban.slice(2, 4)) mod = (mod * 10 + Number(digit)) % 97;
  return mod === 1;
}
type Panel = Pick<Props, "read" | "data">;
export default function OwnerBanks({ read, data }: Panel) {
  const [q,search]=useState("");
  const [page, set] = useState<Page>(),
    [error, fail] = useState(""),
    [tick, refresh] = useState(0),
    [message, notify] = useState(""),
    [showArchive, tab] = useState(false),
    [action, edit] = useState<Action>();
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let live = true;
    fail("");
    set(undefined);
    reader.current<Page>(api).then(
      (result) => {
        if (live) set(result);
      },
      (e) => {
        if (live) fail(e.message);
      },
    );
    return () => {
      live = false;
    };
  }, [tick, data]);
  if (error)
    return (
      <section className="panel stack">
        <p role="alert">{error}</p>
        <button onClick={() => refresh(tick + 1)}>تلاش دوباره</button>
      </section>
    );
  if (!page) return <p role="status">در حال دریافت حساب‌های بانکی…</p>;
  const active = page.accounts.filter((b) => !b.archivedUtc),
    archive = page.accounts.filter((b) => b.archivedUtc);
  const visible = (showArchive ? archive : active).filter(b=>matchesList(q,b.bankName,b.suffix,b.isDefault?"پیش‌فرض":"",...b.links.map(x=>x.title)));
  return (
    <div dir="rtl" className="ob stack">
      <div className="ob-line">
        <a href="/earnings">
          درآمد و تسویه <ChevronLeft />
        </a>
        <div className="ob-tools">
          <button aria-label="تازه‌سازی حساب‌ها" onClick={() => refresh(tick + 1)}>
            <RefreshCw />
          </button>
          <button
            className="primary ob-add"
            disabled={!page.available || !page.eligible}
            onClick={() => edit({ type: "add" })}
          >
            <Plus />
            افزودن حساب بانکی
          </button>
        </div>
      </div>
      {(process.env.NODE_ENV === "development" && page.demo) && (
        <p className="ob-info">
          محیط آزمایشی است. فقط از شباهای نمونه استفاده کنید. استعلام و انتقال وجه واقعی انجام نمی‌شود.
        </p>
      )}
      {!page.eligible && (
        <p role="alert">
          برای تغییر حساب، مالک باید فعال و احراز هویت شده باشد.{" "}
          <a href="/host/verification">بررسی احراز هویت</a>
        </p>
      )}
      {!page.available && (
        <p role="alert">سرویس تطبیق بانکی پیکربندی نشده است. افزودن حساب جدید در دسترس نیست.</p>
      )}
      {message && <strong role="status">{message}</strong>}
      <div className="ob-layout">
        <div className="stack">
          <div className="ob-tools">
            {["حساب‌های جاری", "بایگانی"].map((s, i) => (
              <button key={i} aria-pressed={showArchive === !!i} onClick={() => tab(!!i)}>
                {s} ({fa((i ? archive : active).length)})
              </button>
            ))}
          </div>
          <ListSearch value={q} onChange={search} label="نام بانک، چهار رقم شبا یا نام ویلا"/>
          {!visible.length&&q.trim()?<p>حساب مطابق جست‌وجو پیدا نشد.</p>:!visible.length && (
            <div className="panel ob-empty">
              <Landmark />
              <h3>{showArchive ? "حساب بایگانی‌شده ندارید." : "هنوز حسابی ثبت نکرده‌اید."}</h3>
              {!showArchive && (
                <small>برای انتخاب حساب در فرم اقامتگاه، ابتدا شبای متعلق به خودتان را ثبت کنید.</small>
              )}
            </div>
          )}
          {visible.map((b, i) => (
            <article
              key={b.id}
              className={"panel stack ob-card" + (b.isDefault ? " primary-bank" : "")}
              data-suffix={b.suffix}
            >
              <div className="ob-line">
                <h3>
                  <span>
                    <Landmark />
                  </span>
                  {b.bankName || "حساب بانکی " + fa(i + 1)}
                </h3>
                <div className="ob-tools">
                  {b.isDefault && (
                    <strong>
                      <Star />
                      پیش‌فرض
                    </strong>
                  )}
                  <span className={"ob-badge " + (b.verified && !b.archivedUtc ? "verified" : "")}>
                    {b.archivedUtc ? "بایگانی شده" : b.verified ? "تأیید شده" : "تأیید نشده"}
                  </span>
                </div>
              </div>
              <div className="ob-details">
                <div>
                  <small>شماره شبا</small>
                  {masked(b.suffix)}
                </div>
                <div>
                  <small>صاحب حساب</small>
                  {b.verified ? page.holder : "تطبیق نشده"}
                </div>
              </div>
              <div className="ob-line">
                <small>
                  {b.archivedUtc
                    ? "بایگانی در " + stamp(b.archivedUtc)
                    : b.verified && b.verifiedUtc
                      ? "تأیید در " + stamp(b.verifiedUtc)
                      : "برای تسویه قابل انتخاب نیست"}
                </small>
                <small>
                  {fa(b.pending)} تسویه باز · {fa(b.paid)} واریز ثبت‌شده
                </small>
              </div>
              {!!b.links.length && (
                <details>
                  <summary>اقامتگاه‌ها و پیش‌نویس‌های مرتبط ({fa(b.links.length)})</summary>
                  {b.links.map((l) => (
                    <a
                      key={l.id}
                      href={
                        (l.stayId ? "/properties/" + l.stayId + "/edit" : "/properties/new") +
                        "?step=8" +
                        (l.submitted ? "" : "&draft=" + l.id)
                      }
                    >
                      {l.title || "بدون نام"} · {l.submitted ? "اقامتگاه" : "پیش‌نویس"}
                      <ChevronLeft />
                    </a>
                  ))}
                </details>
              )}
              {b.archivedUtc ? (
                <small>برای بازگردانی، شبا را از بخش افزودن حساب دوباره تأیید کنید.</small>
              ) : (
                <>
                  {(b.pending > 0 || b.links.length > 0) && (
                    <small>
                      بایگانی پس از بسته شدن تسویه‌ها و تغییر حساب در اقامتگاه‌ها و پیش‌نویس‌های مرتبط
                      امکان‌پذیر است.
                    </small>
                  )}
                  <div className="ob-tools">
                    {b.verified && !b.isDefault && (
                      <button
                        disabled={!page.eligible}
                        className="ob-default"
                        onClick={() => edit({ type: "default", bank: b })}
                      >
                        <Star />
                        انتخاب به‌عنوان پیش‌فرض
                      </button>
                    )}
                    <button
                      className="ob-archive"
                      disabled={!b.suffix || !page.eligible || !!b.pending || !!b.links.length}
                      onClick={() => edit({ type: "archive", bank: b })}
                    >
                      <Archive />
                      بایگانی
                    </button>
                  </div>
                </>
              )}
            </article>
          ))}
        </div>
        <div className="stack">
          <section className="panel stack ob-help">
            <h3>
              <ShieldCheck />
              تغییر امن حساب
            </h3>
            <p>برای تغییر شبا، حساب جدید را به نام خودتان ثبت و تأیید کنید. سپس آن را پیش‌فرض قرار دهید.</p>
            <small>
              حساب پیش‌فرض فقط برای ثبت اقامتگاه جدید پیشنهاد می‌شود. حساب ملک‌های قبلی و مقصد تسویه‌های باز
              تغییر نمی‌کند.
            </small>
            <a href="/properties">
              مدیریت اقامتگاه‌ها <ChevronLeft />
            </a>
          </section>
          <section className="panel stack ob-history">
            <h3>
              <History />
              آخرین تغییرات
            </h3>
            {!page.history.length && <small>هنوز تغییری ثبت نشده است.</small>}
            <FilterRows rows={page.history} label="نوع تغییر یا چهار رقم حساب" values={h=>[events[h.action],stamp(h.atUtc),page.accounts.find(b=>b.id===h.resourceId)?.suffix]}>{(h, i) => (
              <div key={i}>
                <b>
                  {events[h.action] || "تغییر حساب"} ·{" "}
                  <bdi>{page.accounts.find((b) => b.id === h.resourceId)?.suffix}</bdi>
                </b>
                <small>{stamp(h.atUtc)}</small>
              </div>
            )}</FilterRows>
          </section>
        </div>
      </div>
      {action && (
        <Change
          page={page}
          action={action}
          read={read}
          close={() => edit(undefined)}
          saved={() => {
            notify(
              action.type === "add"
                ? "حساب تأیید و ثبت شد."
                : action.type === "default"
                  ? "حساب پیش‌فرض تغییر کرد."
                  : "حساب بایگانی شد.",
            );
            edit(undefined);
            tab(false);
            refresh(tick + 1);
          }}
        />
      )}
    </div>
  );
}
function Change({
  page,
  action,
  read,
  close,
  saved,
}: {
  page: Page;
  action: Action;
  read: Props["read"];
  close: () => void;
  saved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [iban, enter] = useState(""),
    [suffix, last] = useState(""),
    [ok, toggle] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const bank = action.type === "add" ? undefined : action.bank,
    primary = page.accounts.find((b) => b.isDefault);
  const full = iban.startsWith("IR") ? iban : "IR" + iban;
  const expected = bank?.suffix ?? full.slice(-4);
  const ready = !!(bank || valid(full)) && suffix.length === 4 && expected === suffix && ok && !busy;
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  function change(s: string) {
    enter(s);
    toggle(false);
    last("");
    fail("");
  }
  async function submit() {
    if (!ready) return;
    wait(true);
    fail("");
    try {
      await read(
        api,
        {
          action: action.type,
          id: bank?.id,
          revision: bank?.revision ?? 0,
          currentDefault: primary?.id ?? null,
          iban: bank ? undefined : full,
          suffix,
          confirm: ok,
        },
        "PUT",
      );
      saved();
    } catch (e) {
      fail((e as Error).message);
      wait(false);
      toggle(false);
    }
  }
  return (
    <dialog
      className="ob-dialog"
      ref={ref}
      aria-labelledby="ob-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="ob-line">
        <h3 id="ob-title">
          <Landmark />
          {actions[action.type]}
        </h3>
        <button disabled={busy} onClick={close} aria-label="بستن">
          <X />
        </button>
      </div>
      <form
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset disabled={busy} className="stack">
          <div className="ob-info">
            مالک · {page.holder}
            {bank && <div>{masked(bank.suffix)}</div>}
          </div>
          {!bank ? (
            <>
              {(process.env.NODE_ENV === "development" && page.demo) ? (
                <label>
                  شبای ساختگی برای آزمون
                  <select name="sample" dir="ltr" value={iban} onChange={(e) => change(e.target.value)}>
                    <option value="">انتخاب نمونه</option>
                    {samples.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label>
                  شماره شبای متعلق به خودتان
                  <input
                    name="iban"
                    dir="ltr"
                    placeholder="IR + 24 digits"
                    autoComplete="off"
                    maxLength={32}
                    spellCheck={false}
                    value={iban}
                    onChange={(e) => change(digits(e.target.value).toUpperCase().replace(/[\s-]/g, ""))}
                  />
                </label>
              )}
              {iban && !valid(full) && (
                <small role="alert">شبا باید شامل IR و ۲۴ رقم با رقم کنترل معتبر باشد.</small>
              )}
              <small>
                {(process.env.NODE_ENV === "development" && page.demo)
                  ? "تأیید مالکیت در این محیط شبیه‌سازی می‌شود."
                  : "شبا برای تطبیق مالکیت به سرویس بانکی ارسال می‌شود. جامان توکن حساب و چهار رقم آخر را نگه می‌دارد."}
              </small>
            </>
          ) : (
            <p>
              {action.type === "archive"
                ? "این حساب از فهرست انتخاب حذف می‌شود. سوابق واریز باقی می‌ماند." +
                  (bank.isDefault ? " پس از بایگانی، حساب پیش‌فرض ندارید." : "")
                : "برای اقامتگاه‌های جدید، این حساب پیشنهاد خواهد شد. مقصد تسویه‌های قبلی تغییر نمی‌کند."}
            </p>
          )}
          <label>
            چهار رقم آخر شبا را وارد کنید
            <input
              name="suffix"
              dir="ltr"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              value={suffix}
              onChange={(e) => {
                last(digits(e.target.value).replace(/\D/g, ""));
                toggle(false);
              }}
            />
          </label>
          {suffix.length === 4 && suffix !== expected && (
            <small role="alert">چهار رقم واردشده با شبا یکسان نیست.</small>
          )}
          <label className="ob-check">
            <input name="confirm" type="checkbox" checked={ok} onChange={(e) => toggle(e.target.checked)} />
            {bank ? "تغییر حساب بانکی را تأیید می‌کنم." : "مالکیت حساب و ارسال برای تطبیق را تأیید می‌کنم."}
          </label>
          {error && (
            <div role="alert">
              {error}
              {!(process.env.NODE_ENV === "development" && page.demo) && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await (
                        await import("../../../../../Web/identity")
                      ).beginLogin(location.pathname, undefined, false, true, true);
                    } catch {
                      fail("اتصال به سامانه ورود ممکن نیست.");
                    }
                  }}
                >
                  ورود مجدد
                </button>
              )}
            </div>
          )}
          <div className="ob-tools">
            <button type="submit" className="primary" disabled={!ready}>
              {busy ? (
                "در حال بررسی…"
              ) : (
                <>
                  <Check />
                  {bank ? "تأیید تغییر" : "استعلام و ثبت"}
                </>
              )}
            </button>
            <button type="button" onClick={close}>
              انصراف
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}
