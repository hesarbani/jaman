"use client";
import {matchesList} from "../../../../../Shared/stays";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronLeft,
  House,
  Plus,
  RefreshCw,
  TicketPercent,
  Trash2,
  Wallet,
} from "lucide-react";
import { date, digits, fa, money, quote, shift } from "../../../../../Shared/stays";
import type { Props } from "../../../../../Web/ui";
import {
  initial,
  tehran,
  utc,
  value,
  type Terms,
  type Page,
  type Row,
} from "../../../../../Web/CampaignPanel";
import { horizon } from "../../calendar/dates";
import "./editor.css";

const api = "host/campaigns",
  base = "/" + api;
const steps = ["مشخصات و اقامتگاه‌ها", "کدهای تخفیف", "بررسی و ثبت"];
const local = (s: string) => new Date(s + "+03:30");
const timeLabel = (s: string) =>
  s && Number.isFinite(+local(s))
    ? local(s).toLocaleString("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "medium", timeStyle: "short" })
    : "";
const iso = (s: string, original?: string) =>
  original && tehran(utc(original)) === s ? utc(original).toISOString() : local(s).toISOString();
const amount = (n: number | null) => (n == null ? "" : String(n / 10));
function fields(t: Terms) {
  return {
    code: t.code,
    kind: t.fixedIrr == null ? "percent" : "fixed",
    discount: t.fixedIrr == null ? String((t.percentBps || 0) / 100) : amount(t.fixedIrr),
    cap: amount(t.capIrr),
    minimum: amount(t.minIrr),
    nights: String(t.minNights),
    uses: String(t.maxUses),
    guest: t.perGuest == null ? "" : String(t.perGuest),
    enabled: t.enabled,
  };
}
type Coupon = ReturnType<typeof fields>;
function terms(t: Coupon): Terms {
  return {
    code: t.code,
    percentBps: t.kind === "percent" ? Math.round(+t.discount * 100) : null,
    fixedIrr: t.kind === "fixed" ? +t.discount * 10 : null,
    capIrr: t.kind === "percent" && t.cap ? +t.cap * 10 : null,
    minIrr: +t.minimum * 10,
    minNights: +t.nights,
    maxUses: +t.uses,
    perGuest: t.guest ? +t.guest : null,
    enabled: t.enabled,
  };
}
const max = 90000000000000;
function invalid(t: Coupon, used: number, budget: number) {
  if (!/^[A-Z0-9][A-Z0-9_-]{2,59}$/.test(t.code))
    return "کد باید ۳ تا ۶۰ حرف انگلیسی، عدد، خط تیره یا زیرخط باشد و با حرف یا عدد شروع شود.";
  if (+t.discount <= 0 || +t.discount > (t.kind === "percent" ? 100 : max))
    return "درصد بین ۰٫۰۱ و ۱۰۰ یا مبلغ مثبت وارد کنید.";
  if (t.enabled && t.kind === "fixed" && +t.discount > budget && !used)
    return "مبلغ ثابت تخفیف بیشتر از بودجه کمپین است.";
  if ((t.cap && (+t.cap < 1 || +t.cap > max)) || +t.minimum > max)
    return "سقف تخفیف یا حداقل مبلغ رزرو معتبر نیست.";
  if (+t.nights < 1 || +t.nights > 90) return "حداقل تعداد شب باید بین ۱ تا ۹۰ باشد.";
  if (+t.uses < Math.max(used, 1) || +t.uses > 10000000)
    return "تعداد دفعات مجاز را با توجه به مصرف قبلی و سقف ۱۰ میلیون بررسی کنید.";
  if (t.guest && (+t.guest < 1 || +t.guest > +t.uses))
    return "سهم هر مسافر باید بین یک و کل دفعات مجاز باشد.";
  return "";
}
function NumberBox({
  title,
  name,
  v,
  set,
  decimal = false,
  hint = "",
}: {
  title: string;
  name: string;
  v: string;
  set: (s: string) => void;
  decimal?: boolean;
  hint?: string;
}) {
  return (
    <label>
      {title}
      <input
        dir="ltr"
        name={name}
        placeholder={hint}
        value={v}
        inputMode={decimal ? "decimal" : "numeric"}
        onChange={(e) => {
          const s = digits(e.target.value)
            .replace(/[٬,\s]/g, "")
            .replace("٫", ".");
          if ((decimal ? /^\d{0,3}(\.\d{0,2})?$/ : /^\d{0,14}$/).test(s) && s !== ".") set(s);
        }}
      />
      {+v >= 1000 && <small>{fa(+v)}</small>}
    </label>
  );
}
type Context = Pick<Props, "data" | "read">;
export default function CampaignEditor({ data, read, editing }: Context & { editing: boolean }) {
  const params = new URLSearchParams(location.search),
    id = editing ? params.get("id") : null;
  const [page, load] = useState<Page>(),
    [error, fail] = useState("");
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let live = true;
    if (editing && !id) {
      fail("شناسه کمپین مشخص نیست.");
      return;
    }
    reader.current<Page>(api + (id ? "?id=" + encodeURIComponent(id) : "")).then(
      (p) => {
        if (live) load(p);
      },
      (e) => {
        if (live) fail(e.message);
      },
    );
    return () => {
      live = false;
    };
  }, [id, editing]);
  const row = id ? page?.rows.find((r) => r.id === id) : undefined;
  if (error || (page && editing && (!row || row.suspended)))
    return (
      <div className="panel stack">
        <p role="alert">{error || "این کمپین در دسترس نیست یا توسط مدیریت تعلیق شده است."}</p>
        <a href={base}>بازگشت به کمپین‌ها</a>
      </div>
    );
  if (!page) return <p>در حال دریافت اقامتگاه‌ها و کدها…</p>;
  if (!page.listings.length)
    return (
      <div className="panel stack">
        برای ساخت کمپین ابتدا یک اقامتگاه ثبت کنید.<a href="/properties/new">ثبت اقامتگاه</a>
      </div>
    );
  return (
    <Editor
      data={data}
      read={read}
      page={page}
      row={row}
      unit={params.get("unit")}
      action={params.get("operation")}
    />
  );
}
function Editor({
  data,
  read,
  page,
  row,
  unit,
  action,
}: Context & { page: Page; row?: Row; unit: string | null; action: string | null }) {
  const [id] = useState(() => row?.id || crypto.randomUUID());
  const quick = row && (action === "pause" || action === "resume");
  const [step, go] = useState(quick ? 2 : 0),
    [name, title] = useState(row?.name || ""),
    [budget, setBudget] = useState(amount(row?.budgetIrr ?? null)),
    [start, from] = useState(() => tehran(row ? utc(row.startsUtc) : new Date())),
    [end, to] = useState(() => tehran(row ? utc(row.endsUtc) : new Date(Date.now() + 30 * 86400000)));
  const [ids, select] = useState(
      row?.stayIds || (unit && page.listings.some((s) => s.id === unit) ? [unit] : []),
    ),
    [q, search] = useState("");
  const [enabled, toggle] = useState(quick ? action === "resume" : (row?.enabled ?? false)),
    [codes, setCodes] = useState<Coupon[]>(
      () => row?.codes.map((c) => fields(c.terms)) || [fields(initial())],
    );
  const [sample, choose] = useState(""),
    [arrival, arrive] = useState(data.today),
    [length, count] = useState("2");
  const [reason, note] = useState(""),
    [confirmed, confirm] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const top = useRef<HTMLDivElement>(null);
  const stays = data.stays.filter((s) => ids.includes(s.id)),
    stay = stays.find((s) => s.id === sample) || stays[0];
  const visible = page.listings.filter((s) => matchesList(q,s.title,s.city));
  const spent = row?.spentIrr || 0,
    remaining = +budget * 10 - spent;
  const samples = arrival && +length > 0 && +length <= 90 ? shift(arrival, +length) : "";
  const gross =
    stay && samples && arrival >= data.today && samples <= horizon(data.today)
      ? quote(data, stay, arrival, samples)
      : 0;
  const unavailable =
    stay &&
    gross &&
    (data.bookings.some(
      (b) =>
        b.stayId === stay.id && b.status !== "cancelled" && b.arrival < samples && b.departure > arrival,
    ) ||
      data.nightLimits?.some(
        (r) => r.stayId === stay.id && r.blockReason && r.night >= arrival && r.night < samples,
      ));
  const checked = codes.map(terms);
  const basics =
    name.trim().length < 2
      ? "نام کمپین را با حداقل دو نویسه وارد کنید."
      : +budget < 1 || +budget > max || remaining < 0
        ? "بودجه مثبت و حداقل به اندازه مصرف قبلی تعیین کنید."
        : !timeLabel(start) || !timeLabel(end) || start >= end
          ? "زمان پایان باید بعد از شروع باشد."
          : !ids.length || ids.length > 500
            ? "از یک تا ۵۰۰ اقامتگاه انتخاب کنید."
            : "";
  function codeError() {
    for (const [i, t] of codes.entries()) {
      const issue = invalid(t, row?.codes[i]?.uses || 0, +budget);
      if (issue) return "کد " + fa(i + 1) + " · " + issue;
      if (codes.some((c, j) => j < i && t.code === c.code)) return "کد " + t.code + " تکراری است.";
    }
    return "";
  }
  function patch(i: number, values: Partial<Coupon>) {
    setCodes((list) => list.map((c, j) => (i === j ? { ...c, ...values } : c)));
  }
  function move(n: number) {
    const error = n > step ? basics || (n === 2 ? codeError() : "") : "";
    if (error) {
      fail(error);
      return;
    }
    fail("");
    confirm(false);
    go(n);
    top.current?.scrollIntoView({ block: "start" });
  }
  async function submit() {
    if (busy) return;
    const problem =
      basics ||
      codeError() ||
      (enabled && +local(end) <= Date.now()
        ? "زمان پایان کمپین گذشته است."
        : enabled && !codes.some((t) => t.enabled)
          ? "حداقل یک کد را فعال کنید."
          : reason.trim().length < 5
            ? "هدف یا دلیل تغییر را با حداقل پنج نویسه وارد کنید."
            : !confirmed
              ? "ابتدا شرایط کمپین را تأیید کنید."
              : "");
    if (problem) {
      fail(problem);
      return;
    }
    wait(true);
    fail("");
    try {
      await read(
        api,
        {
          id,
          action: row ? "edit" : "create",
          revision: row?.revision || 0,
          name: name.trim(),
          startsUtc: iso(start, row?.startsUtc),
          endsUtc: iso(end, row?.endsUtc),
          budgetIrr: +budget * 10,
          enabled,
          suspended: false,
          stayIds: ids,
          codes: checked,
          reason: reason.trim(),
        },
        "PUT",
      );
      location.assign(base + "/details?id=" + id);
    } catch (e) {
      fail((e as Error).message);
      wait(false);
    }
  }
  return (
    <div className="oc stack" ref={top} dir="rtl">
      <div className="oc-line">
        <a href={base}>
          <ArrowRight />
          همه کمپین‌ها
        </a>
        <small>مرحله {fa(step + 1)} از ۳</small>
      </div>
      {!page.enabled && <p role="alert">اعمال تخفیف در رزروها روی سرور غیرفعال است.</p>}
      <fieldset disabled={busy} onChange={() => fail("")}>
        <nav aria-label="مراحل کمپین">
          {steps.map((s, i) => (
            <button
              key={i}
              aria-current={i === step ? "step" : undefined}
              disabled={i > step + 1}
              onClick={() => move(i)}
            >
              <b>{step > i ? <Check /> : fa(i + 1)}</b>
              {s}
            </button>
          ))}
        </nav>
        <div className="oc-layout">
          <div className="stack">
            {step === 0 && (
              <>
                <section className="panel stack">
                  <h3>
                    <CalendarDays />
                    مشخصات کمپین
                  </h3>
                  <div className="oc-grid">
                    <label>
                      نام کمپین
                      <input
                        name="name"
                        maxLength={160}
                        value={name}
                        onChange={(e) => title(e.target.value)}
                        placeholder="مثلاً سفرهای پاییزی شمال"
                      />
                    </label>
                    <NumberBox title="بودجه کل تخفیف (تومان)" name="budget" v={budget} set={setBudget} />
                    <label>
                      شروع به وقت تهران
                      <input
                        type="datetime-local"
                        dir="ltr"
                        name="start"
                        value={start}
                        onChange={(e) => from(e.target.value)}
                      />
                      <small>{timeLabel(start)}</small>
                    </label>
                    <label>
                      پایان به وقت تهران
                      <input
                        type="datetime-local"
                        dir="ltr"
                        name="end"
                        value={end}
                        onChange={(e) => to(e.target.value)}
                      />
                      <small>{timeLabel(end)}</small>
                    </label>
                  </div>
                  <div className="oc-tools">
                    <small>مدت اعتبار</small>
                    {[7, 14, 30, 90].map((n) => (
                      <button
                        key={n}
                        disabled={!timeLabel(start)}
                        onClick={() => to(tehran(new Date(+local(start) + n * 86400000)))}
                      >
                        {fa(n)} روز
                      </button>
                    ))}
                  </div>
                  <small>
                    اعتبار کد هنگام ثبت رزرو سنجیده می‌شود. بودجه بین همه کدها و اقامتگاه‌های انتخابی مشترک
                    است.
                  </small>
                </section>
                <section className="panel stack">
                  <div className="oc-line">
                    <h3>
                      <House />
                      اقامتگاه‌های مشمول
                    </h3>
                    <b>{fa(ids.length)} انتخاب</b>
                  </div>
                  <div className="oc-tools">
                    <input
                      type="search"
                      aria-label="جست‌وجوی اقامتگاه"
                      placeholder="نام اقامتگاه یا شهر"
                      value={q}
                      onChange={(e) => search(e.target.value)}
                    />
                    <button onClick={() => select([...new Set([...ids, ...visible.map((s) => s.id)])])}>
                      انتخاب نتایج
                    </button>
                    <button onClick={() => select([])}>حذف انتخاب</button>
                  </div>
                  <div className="oc-stays">
                    {visible.map((s) => (
                      <label key={s.id} className={ids.includes(s.id) ? "on" : ""}>
                        <input
                          type="checkbox"
                          name="stay"
                          value={s.id}
                          checked={ids.includes(s.id)}
                          onChange={(e) =>
                            select(e.target.checked ? [...ids, s.id] : ids.filter((x) => x !== s.id))
                          }
                        />
                        <span>
                          {s.title}
                          <small>
                            {s.city} ·{" "}
                            {data.stays.find((x) => x.id === s.id)?.status === "published"
                              ? "منتشر شده"
                              : "در انتظار انتشار"}
                          </small>
                        </span>
                      </label>
                    ))}
                  </div>
                  {!visible.length && <p>اقامتگاهی با این مشخصات پیدا نشد.</p>}
                </section>
              </>
            )}

            {step === 1 && (
              <>
                {codes.map((t, i) => {
                  const old = row?.codes[i];
                  return (
                    <section className="panel stack oc-code" key={i}>
                      <div className="oc-line">
                        <h3>
                          <TicketPercent />
                          کد تخفیف {fa(i + 1)}
                        </h3>
                        <div className="oc-tools">
                          <label className="oc-check">
                            <input
                              type="checkbox"
                              checked={t.enabled}
                              onChange={(e) => patch(i, { enabled: e.target.checked })}
                            />
                            کد فعال
                          </label>
                          {!old && codes.length > 1 && (
                            <button onClick={() => setCodes(codes.filter((_, index) => index !== i))}>
                              <Trash2 />
                              حذف
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="oc-grid">
                        <label>
                          کد تخفیف
                          <span className="oc-key">
                            <input
                              dir="ltr"
                              name="coupon"
                              readOnly={!!old}
                              value={t.code}
                              maxLength={60}
                              placeholder="JAMAN10"
                              onChange={(e) =>
                                patch(i, { code: digits(e.target.value.trim()).toUpperCase() })
                              }
                            />
                            {!old && (
                              <button
                                aria-label="تولید کد"
                                title="تولید کد"
                                onClick={() =>
                                  patch(i, { code: "JM-" + crypto.randomUUID().slice(0, 8).toUpperCase() })
                                }
                              >
                                <RefreshCw />
                              </button>
                            )}
                          </span>
                        </label>
                        <label>
                          نوع تخفیف
                          <select
                            name="type"
                            value={t.kind}
                            onChange={(e) => patch(i, { kind: e.target.value, discount: "", cap: "" })}
                          >
                            <option value="percent">درصدی</option>
                            <option value="fixed">مبلغ ثابت</option>
                          </select>
                        </label>
                        <NumberBox
                          title={t.kind === "percent" ? "درصد تخفیف" : "مبلغ تخفیف (تومان)"}
                          name={t.kind}
                          v={t.discount}
                          decimal={t.kind === "percent"}
                          set={(s) => patch(i, { discount: s })}
                        />
                        {t.kind === "percent" && (
                          <NumberBox
                            title="سقف هر تخفیف (تومان)"
                            name="cap"
                            v={t.cap}
                            hint="بدون سقف"
                            set={(s) => patch(i, { cap: s })}
                          />
                        )}
                        <NumberBox
                          title="حداقل مبلغ رزرو (تومان)"
                          name="minimum"
                          v={t.minimum}
                          set={(s) => patch(i, { minimum: s })}
                        />
                        <NumberBox
                          title="حداقل شب"
                          name="nights"
                          v={t.nights}
                          set={(s) => patch(i, { nights: s })}
                        />
                        <NumberBox
                          title="کل دفعات مجاز"
                          name="uses"
                          v={t.uses}
                          set={(s) => patch(i, { uses: s })}
                        />
                        <NumberBox
                          title="سهم هر مسافر"
                          name="guest"
                          v={t.guest}
                          hint="بدون محدودیت"
                          set={(s) => patch(i, { guest: s })}
                        />
                      </div>
                      <small>
                        {old
                          ? "این کد " + fa(old.uses) + " بار استفاده شده است. می‌توانید آن را غیرفعال کنید."
                          : "پس از ثبت، نام کد ثابت می‌ماند. کد باید در کل جامان یکتا باشد."}
                      </small>
                    </section>
                  );
                })}
                <button
                  className="oc-add"
                  disabled={codes.length >= 100}
                  onClick={() => setCodes([...codes, fields(initial())])}
                >
                  <Plus />
                  افزودن کد تخفیف
                </button>
              </>
            )}
            {step === 2 && (
              <>
                <section className="panel stack">
                  <h3>
                    <TicketPercent />
                    پیش‌نمایش رزرو
                  </h3>
                  <label>
                    اقامتگاه نمونه
                    <select name="sample" value={stay?.id || ""} onChange={(e) => choose(e.target.value)}>
                      {stays.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} · {s.city}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="oc-grid">
                    <label>
                      تاریخ ورود
                      <input
                        type="date"
                        name="arrival"
                        min={data.today}
                        max={shift(horizon(data.today), -1)}
                        value={arrival}
                        onChange={(e) => arrive(e.target.value)}
                      />
                      <small>{arrival && date(arrival)}</small>
                    </label>
                    <NumberBox title="تعداد شب" name="length" v={length} set={count} />
                  </div>
                  {gross > 0 ? (
                    <>
                      <div className="oc-line">
                        <b>مبلغ قبل از تخفیف</b>
                        <b>{money(gross)}</b>
                      </div>
                      {!!unavailable && (
                        <small>
                          این بازه مسدود یا رزروشده است. مبلغ فقط برای مقایسه نمایش داده می‌شود.
                        </small>
                      )}
                    </>
                  ) : (
                    <small>بازه معتبر بین ۱ تا ۹۰ شب را انتخاب کنید.</small>
                  )}
                  {checked.map((t, i) => {
                    const discount =
                      t.fixedIrr ??
                      Math.min(
                        Math.floor(((gross / 10) * (t.percentBps || 0)) / 10000) * 10,
                        t.capIrr ?? Infinity,
                      );
                    const issue = !t.enabled
                      ? "کد متوقف است"
                      : !gross
                        ? "بازه نمونه را اصلاح کنید"
                        : +length < t.minNights || gross < t.minIrr
                          ? "حداقل شب یا مبلغ کافی نیست"
                          : discount <= 0 || discount >= gross
                            ? "مبلغ پرداخت باید مثبت باشد"
                            : discount > remaining
                              ? "بودجه کافی نیست"
                              : (row?.codes[i]?.uses ?? 0) >= t.maxUses
                                ? "سقف مصرف تکمیل شده"
                                : "";
                    return (
                      <div key={i} className="oc-ticket">
                        <div className="oc-line">
                          <code>{t.code}</code>
                          <b>
                            {value(t)} {t.capIrr ? "تا سقف " + money(t.capIrr) : ""}
                          </b>
                        </div>
                        <small>
                          حداقل {fa(t.minNights)} شب · حداقل خرید {money(t.minIrr)} · {fa(t.maxUses)} بار ·
                          هر مسافر {t.perGuest ? fa(t.perGuest) + " بار" : "بدون محدودیت"}
                        </small>
                        <strong>
                          {issue || "تخفیف " + money(discount) + " · پرداخت " + money(gross - discount)}
                        </strong>
                      </div>
                    );
                  })}
                  <small>
                    هر کد جداگانه محاسبه شده است. در زمان رزرو، اعتبار کمپین، وضعیت ملک، بودجه و سهمیه مسافر
                    دوباره بررسی می‌شود.
                  </small>
                </section>
                <section className="panel stack">
                  <h3>وضعیت کمپین</h3>
                  <label className="oc-check">
                    <input
                      name="enabled"
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => {
                        toggle(e.target.checked);
                        confirm(false);
                      }}
                    />
                    فعال در بازه تعیین‌شده
                  </label>
                  {!enabled && <small>کمپین متوقف ذخیره می‌شود و بعداً قابل فعال‌سازی است.</small>}
                  <label>
                    {row ? "دلیل تغییر" : "هدف کمپین"}
                    <textarea
                      name="reason"
                      rows={2}
                      placeholder="حداقل ۵ نویسه"
                      maxLength={500}
                      value={reason}
                      onChange={(e) => note(e.target.value)}
                    />
                  </label>
                  <label className="oc-check">
                    <input
                      name="confirm"
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => confirm(e.target.checked)}
                    />
                    اقامتگاه‌ها، بودجه و شرایط تخفیف را تأیید می‌کنم.
                  </label>
                </section>
              </>
            )}
          </div>
          <section className="panel stack oc-summary">
            <h3>
              <Wallet />
              خلاصه کمپین
            </h3>
            <b>{name || "کمپین جدید"}</b>
            <div className="oc-budget">
              <small>بودجه کل</small>
              <strong>{budget ? money(+budget * 10) : "تعیین نشده"}</strong>
              {row && (
                <small>
                  مصرف شده {money(spent)} · مانده {money(remaining)}
                </small>
              )}
            </div>
            <div className="oc-line">
              اقامتگاه‌ها<b>{fa(ids.length)} مورد</b>
            </div>
            {stays.length > 0 && (
              <div className="oc-titles">
                {stays.map((s) => (
                  <small key={s.id}>
                    {s.title} · {s.city}
                  </small>
                ))}
              </div>
            )}
            <div className="oc-line">
              کدها<b>{fa(codes.filter((t) => t.enabled && t.code).length)} کد فعال</b>
            </div>
            <div>
              شروع<small>{timeLabel(start)}</small>
            </div>
            <div>
              پایان<small>{timeLabel(end)}</small>
            </div>
            <div className="oc-line">
              وضعیت پس از ثبت
              <b>{!enabled ? "متوقف" : +local(start) > Date.now() ? "زمان‌بندی شده" : "فعال در بازه"}</b>
            </div>
          </section>
        </div>
        <div className="oc-footer panel">
          {error && <strong role="alert">{error}</strong>}
          <div className="oc-line">
            {step > 0 ? (
              <button onClick={() => move(step - 1)}>
                <ArrowRight />
                مرحله قبل
              </button>
            ) : (
              <a href={base}>انصراف</a>
            )}
            {step < 2 ? (
              <button className="primary oc-next" onClick={() => move(step + 1)}>
                {steps[step + 1]}
                <ChevronLeft />
              </button>
            ) : (
              <button className="primary oc-save" disabled={!confirmed || busy} onClick={submit}>
                <Check />
                {busy
                  ? "در حال ثبت…"
                  : !enabled
                    ? "ذخیره در حالت متوقف"
                    : row
                      ? "ذخیره تغییرات"
                      : "ثبت کمپین"}
              </button>
            )}
          </div>
        </div>
      </fieldset>
    </div>
  );
}
