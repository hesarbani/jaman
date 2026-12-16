"use client";
import {FilterRows} from "../../../../../Web/ListFilters";
import {Gallery} from "../../../../../Web/ListingGallery";
import { useEffect, useRef, useState } from "react";
import {
  BadgeCheck,
  Building2,
  Camera,
  CalendarDays,
  ChevronLeft,
  CircleCheck,
  History,
  House,
  Languages,
  Mail,
  MapPin,
  Pencil,
  Save,
  ShieldCheck,
  Star,
  Trash2,
  UserRound,
  Wallet,
} from "lucide-react";
import { fa, labels } from "../../../../../Shared/stays";
import { type Props } from "../../../../../Web/ui";
import "./profile.css";

const api = "host/profile",
  route = "/host/profile";
const tongues: Record<string, string> = {
  fa: "فارسی",
  en: "انگلیسی",
  ar: "عربی",
  tr: "ترکی",
  az: "آذری",
  ku: "کردی",
  fr: "فرانسوی",
  de: "آلمانی",
  ru: "روسی",
  ur: "اردو",
};
const verification: Record<string, string> = {
  none: "تکمیل نشده",
  pending: "در انتظار بررسی",
  approved: "تأیید شده",
  rejected: "نیاز به اصلاح",
};
type Profile = {
  name: string;
  businessName?: string;
  bio?: string;
  email?: string;
  phone?: string;
  avatar?: string;
  languages: string[];
  hostingSince?: number;
  city?: { id: string; name: string; province: string; active: boolean };
  year: number;
  joinedUtc: string;
  verifiedUtc?: string;
  verification: string;
  suspended: boolean;
  reviewCount: number;
  rating?: number;
  revision: number;
  updatedUtc?: string;
  sessions: number;
  banks: { suffix?: string; verified: boolean }[];
  changes: { revision: number; atUtc: string; fields: string }[];
};
const stamp = (v?: string, withTime = false) =>
  v
    ? new Date(v.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
        timeZone: "Asia/Tehran",
        dateStyle: "medium",
        timeStyle: withTime ? "short" : undefined,
      })
    : "—";
import {Portrait,loadPhoto} from "../../../../../Web/ProfilePhoto";
export {Portrait};
const title = (p: Profile) => (p.verification === "approved" ? "میزبان تأییدشده" : "میزبان جامان");
type Panel = Pick<Props, "data" | "read"> & { edit: boolean };
export default function OwnerProfile({ data, read, edit }: Panel) {
  const [p, set] = useState<Profile>(),
    [error, fail] = useState(""),
    [tick, refresh] = useState(0);
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let live = true;
    fail("");
    reader.current<Profile>(api).then(
      (x) => {
        if (live) set(x);
      },
      (e) => {
        if (live) fail(e.message);
      },
    );
    return () => {
      live = false;
    };
  }, [tick]);
  if (!p)
    return (
      <div className="panel">
        {error ? (
          <div role="alert">
            {error}
            <button onClick={() => refresh(tick + 1)}>تلاش مجدد</button>
          </div>
        ) : (
          "در حال دریافت پروفایل… "
        )}
      </div>
    );
  if (edit) return <Editor p={p} data={data} read={read} />;
  const missing = [
    !p.avatar && "عکس",
    !p.businessName && "نام مجموعه",
    !p.bio && "معرفی",
    !p.email && "ایمیل",
    !p.city?.active && "شهر",
    !p.languages.length && "زبان",
    !p.hostingSince && "سابقه",
  ].filter(Boolean);
  const percent = Math.round((100 * (7 - missing.length)) / 7);
  const stays = data.stays,
    active = stays.filter((x) => x.status === "published").length;
  const approved = p.verification === "approved";
  return (
    <div dir="rtl" className="op stack">
      {new URLSearchParams(location.search).get("saved") === String(p.revision) && p.updatedUtc && (
        <div className="op-note" role="status">
          تغییرات پروفایل ذخیره شد.
        </div>
      )}
      <div className="op-banner">
        <Portrait image={p.avatar} name={p.name} />
        <div className="op-intro">
          <div className="op-name">
            <h2>{p.name}</h2>
            <span>
              {approved && <BadgeCheck size={16} />}
              {title(p)}
            </span>
          </div>
          <div className="op-sub">
            {p.businessName && <b>{p.businessName}</b>}
            <span>
              <CalendarDays />
              عضو از {stamp(p.joinedUtc)}
            </span>
            {p.city && (
              <span>
                <MapPin />
                {p.city.name}
              </span>
            )}
          </div>
        </div>
        <a href={route + "/edit"}>
          <Pencil size={17} />
          ویرایش پروفایل
        </a>
      </div>
      {p.suspended && (
        <div className="op-alert">
          پذیرش رزرو جدید تعلیق شده است. <a href="/support">پیگیری از پشتیبانی</a>
        </div>
      )}
      <div className="op-stats">
        {(
          [
            [House, "اقامتگاه فعال", fa(active) + " از " + fa(stays.length), "/properties"],
            [
              CalendarDays,
              "رزرو تأییدشده",
              fa(data.bookings.filter((b) => b.status === "confirmed").length),
              "/reservations",
            ],
            [
              Star,
              "میانگین امتیاز",
              p.rating == null ? "—" : fa(Math.round(p.rating * 10) / 10) + " از ۵",
              "/host/reviews",
            ],
            [Building2, "نظر منتشرشده", fa(p.reviewCount), "/host/reviews"],
          ] as const
        ).map(([Icon, label, value, href]) => (
          <a key={label} href={href} className="panel">
            <span className="op-icon">
              <Icon />
            </span>
            <div>
              <small>{label}</small>
              <b>{value}</b>
            </div>
          </a>
        ))}
      </div>
      <div className="op-grid">
        <div className="stack">
          <section className="panel stack">
            <h3>
              <UserRound />
              اطلاعات مالک
            </h3>
            <dl>
              {[
                ["نام و نام خانوادگی", p.name],
                ["نام مجموعه", p.businessName],
                ["شماره همراه", p.phone],
                ["ایمیل تماس", p.email],
                [
                  "استان و شهر",
                  p.city && p.city.province + "، " + p.city.name + (!p.city.active ? " (غیرفعال)" : ""),
                ],
                [
                  "شروع میزبانی",
                  p.hostingSince && p.hostingSince.toLocaleString("fa-IR", { useGrouping: false }),
                ],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    <bdi>{value || "ثبت نشده"}</bdi>
                  </dd>
                </div>
              ))}
            </dl>
            <div>
              <small>درباره من</small>
              <p className="op-bio">{p.bio || "هنوز معرفی خود را ننوشته‌اید."}</p>
            </div>
            <div className="op-tags">
              <Languages size={18} />
              {p.languages.length
                ? p.languages.map((l) => <span key={l}>{tongues[l]}</span>)
                : "زبانی ثبت نشده است"}
            </div>
          </section>
          <section className="panel">
            <div className="op-row">
              <h3>
                <House />
                اقامتگاه‌های من
              </h3>
              <a href="/properties">
                همه ({fa(stays.length)}) <ChevronLeft />
              </a>
            </div>
            {stays.slice(0, 4).map((s) => (
              <a className="op-stay" href={"/properties/" + s.id + "/edit"} key={s.id}>
                <Gallery stay={s} read={read}/>
                <div>
                  <b>{s.title}</b>
                  <small>{s.city}</small>
                </div>
                <span>{labels[s.status] ?? s.status}</span>
              </a>
            ))}
            {!stays.length && (
              <p>
                هنوز اقامتگاهی ثبت نشده است.{" "}
                <a href={approved ? "/properties/new" : "/host/verification"}>
                  {approved ? "افزودن اقامتگاه" : "تکمیل احراز هویت"}
                </a>
              </p>
            )}
          </section>
        </div>
        <div className="stack">
          <section className="panel stack">
            <div className="op-row">
              <h3>
                <CircleCheck />
                تکمیل پروفایل
              </h3>
              <b>{fa(percent)}٪</b>
            </div>
            <progress value={percent} max={100} aria-label="درصد تکمیل پروفایل" />
            {missing.length ? (
              <>
                <p>بخش‌های باقی‌مانده شامل {missing.join("، ")} است.</p>
                <a className="op-link" href={route + "/edit"}>
                  تکمیل اطلاعات <ChevronLeft />
                </a>
              </>
            ) : (
              <p>همه بخش‌های پروفایل تکمیل شده‌اند.</p>
            )}
          </section>
          <section className="panel stack">
            <h3>
              <ShieldCheck />
              وضعیت حساب
            </h3>
            <a className="op-row" href="/host/verification">
              <span>احراز هویت</span>
              <strong className={approved ? "ok" : ""}>{verification[p.verification]}</strong>
            </a>
            {p.verifiedUtc && <small>تاریخ تأیید ‌ {stamp(p.verifiedUtc)}</small>}
            <div className="op-row">
              <span>نشست‌های فعال</span>
              <b>{fa(p.sessions)}</b>
            </div>
            <small>برای اصلاح نام هویتی و شماره همراه از پشتیبانی کمک بگیرید.</small>
            <a href="/support">
              ارتباط با پشتیبانی <ChevronLeft />
            </a>
          </section>
          <section className="panel stack">
            <h3>
              <Wallet />
              حساب‌های تسویه
            </h3>
            {p.banks.length ? (
              p.banks.map((x, i) => (
                <div className="op-row" key={i}>
                  <bdi dir="ltr">•••• {x.suffix ?? "—"}</bdi>
                  <strong className={x.verified ? "ok" : ""}>
                    {x.verified ? "تأیید شده" : "تأیید نشده"}
                  </strong>
                </div>
              ))
            ) : (
              <p>حساب بانکی ثبت نشده است.</p>
            )}
            <a href="/host/bank-accounts">مدیریت حساب‌های بانکی <ChevronLeft /></a>
            <a href="/earnings">
              درآمد و تسویه <ChevronLeft />
            </a>
          </section>
          <section className="panel stack">
            <h3>
              <History />
              آخرین تغییرات
            </h3>
            {!p.changes.length && <small>هنوز ویرایشی ثبت نشده است.</small>}
            <FilterRows rows={p.changes} label="عنوان یا تاریخ تغییر" values={c=>[c.fields,stamp(c.atUtc,true)]}>{(c) => (
              <div key={c.revision}>
                <small>{stamp(c.atUtc, true)}</small>
                <p>{c.fields}</p>
              </div>
            )}</FilterRows>
          </section>
        </div>
      </div>
    </div>
  );
}

function Editor({ p, data, read }: { p: Profile } & Pick<Props, "data" | "read">) {
  const locations = data.destinations ?? [];
  const provinces = Array.from(new Map(locations.map((x) => [x.provinceId, x.province])));
  const [province, region] = useState(locations.find((x) => x.id === p.city?.id)?.provinceId ?? "");
  const [city, choose] = useState(p.city?.id ?? ""),
    [languages, select] = useState(p.languages),
    [avatar, picture] = useState(p.avatar ?? "");
  const [email, contact] = useState(p.email ?? ""),
    [bio, describe] = useState(p.bio ?? ""),
    [business, brand] = useState(p.businessName ?? ""),
    [year, since] = useState(String(p.hostingSince ?? ""));
  const [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [saving, submit] = useState(false);
  const changed =
    avatar !== (p.avatar ?? "") ||
    city !== (p.city?.id ?? "") ||
    bio.trim() !== (p.bio ?? "") ||
    email.trim() !== (p.email ?? "") ||
    business.trim() !== (p.businessName ?? "") ||
    year !== String(p.hostingSince ?? "") ||
    languages.length !== p.languages.length ||
    languages.some((l) => !p.languages.includes(l));
  useEffect(() => {
    if (!changed || saving) return;
    function guard(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [changed, saving]);
  return (
    <form
      className="op op-grid"
      dir="rtl"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!changed || busy || saving) return;
        const f = new FormData(e.currentTarget);
        submit(true);
        fail("");
        const photoAction = avatar === (p.avatar ?? "") ? "keep" : avatar ? "replace" : "remove";
        try {
          const result = await read<{ revision: number }>(
            api,
            {
              revision: p.revision,
              confirm: f.has("confirm"),
              businessName: business,
              bio,
              email,
              cityId: city || null,
              languages,
              hostingSince: year ? Number(year) : null,
              photoAction,
              avatar: photoAction === "replace" ? avatar : null,
            },
            "PUT",
          );
          location.replace(route + "?saved=" + result.revision);
        } catch (e) {
          fail((e as Error).message);
          submit(false);
        }
      }}
    >
      <div className="stack">
        <section className="panel stack">
          <h3>
            <UserRound />
            مشخصات و ارتباط
          </h3>
          <div className="op-pair">
            <label>
              نام و نام خانوادگی
              <input value={p.name} readOnly />
            </label>
            <label>
              شماره همراه
              <input value={p.phone || "ثبت نشده"} readOnly dir={p.phone ? "ltr" : "rtl"} />
            </label>
          </div>
          <small>
            نام و شماره همراه از پرونده حساب خوانده می‌شوند.{" "}
            <a href="/host/verification">وضعیت احراز هویت</a>
          </small>
          <div className="op-pair">
            <label>
              نام مجموعه
              <input
                name="business"
                maxLength={120}
                value={business}
                readOnly={p.verification === "pending"}
                onChange={(e) => brand(e.target.value)}
              />
            </label>
            <label>
              <Mail size={15} /> ایمیل تماس
              <input
                type="email"
                name="email"
                autoComplete="email"
                dir="ltr"
                maxLength={254}
                value={email}
                onChange={(e) => contact(e.target.value)}
              />
            </label>
          </div>
          <small>
            {p.verification === "pending" ? "تغییر نام مجموعه تا پایان بررسی هویت غیرفعال است. " : ""}ایمیل
            تماس برای ورود یا بازیابی حساب استفاده نمی‌شود.
          </small>
          <div className="op-pair">
            <label>
              استان محل سکونت
              <select
                name="province"
                value={province}
                onChange={(e) => {
                  region(e.target.value);
                  choose("");
                }}
              >
                <option value="">انتخاب استان</option>
                {provinces.map(([id, n]) => (
                  <option key={id} value={id}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              شهر
              <select
                name="city"
                disabled={!province && !city}
                required={!!province}
                value={city}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">انتخاب شهر</option>
                {p.city && !p.city.active && !province && (
                  <option value={p.city.id}>{p.city.name} (غیرفعال)</option>
                )}
                {locations
                  .filter((x) => x.provinceId === province)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.city}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        </section>
        <section className="panel stack">
          <h3>
            <House />
            معرفی و سابقه میزبانی
          </h3>
          <label>
            سال شروع میزبانی (شمسی)
            <input
              name="year"
              type="text"
              inputMode="numeric"
              dir="ltr"
              maxLength={4}
              pattern="[0-9]{4}"
              value={year}
              placeholder={"۱۳۰۰ تا " + p.year.toLocaleString("fa-IR", { useGrouping: false })}
              onChange={(e) =>
                since(e.target.value.replace(/[۰-۹٠-٩]/g, (x) => String(x.charCodeAt(0) % 16)))
              }
            />
          </label>
          <fieldset>
            <legend>زبان‌های ارتباط با مسافر</legend>
            <div className="op-tags">
              {Object.entries(tongues).map(([v, n]) => (
                <label key={v}>
                  <input
                    type="checkbox"
                    name="language"
                    value={v}
                    checked={languages.includes(v)}
                    onChange={(e) =>
                      select(e.target.checked ? [...languages, v] : languages.filter((x) => x !== v))
                    }
                  />
                  {n}
                </label>
              ))}
            </div>
          </fieldset>
          <label>
            درباره من
            <textarea
              rows={5}
              name="bio"
              maxLength={1500}
              placeholder="از تجربه میزبانی و شیوه پذیرایی خود بنویسید."
              value={bio}
              onChange={(e) => describe(e.target.value)}
            />
          </label>
          <small>{fa(bio.length)} از ۱٬۵۰۰ نویسه · اطلاعات بانکی یا هویتی را در معرفی وارد نکنید.</small>
        </section>
      </div>
      <div className="stack">
        <section className="panel stack op-picture">
          <h3>
            <Camera />
            عکس پروفایل
          </h3>
          <Portrait name={p.name} image={avatar} />
          <b>{p.name}</b>
          <label className="op-file">
            انتخاب عکس
            <input
              name="avatar"
              type="file"
              accept="image/png,image/jpeg"
              disabled={saving || busy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                lock(true);
                fail("");
                try {
                  picture(await loadPhoto(file));
                } catch (err) {
                  fail(
                    err instanceof DOMException
                      ? "تصویر خوانده نشد. فایل دیگری انتخاب کنید."
                      : (err as Error).message,
                  );
                } finally {
                  lock(false);
                }
              }}
            />
          </label>
          <small>JPG یا PNG تا ۵ مگابایت · بخش مربعی وسط تصویر ذخیره می‌شود.</small>
          {avatar && (
            <button type="button" className="danger" disabled={busy || saving} onClick={() => picture("")}>
              <Trash2 size={16} />
              حذف عکس
            </button>
          )}
        </section>
        <section className="panel stack">
          <h3>
            <ShieldCheck />
            ذخیره اطلاعات
          </h3>
          <p>اطلاعات پروفایل برای حساب شما ثبت می‌شود. عنوان مجموعه در پنل مدیریت مالکان هم دیده می‌شود.</p>
          <label className="op-confirm">
            <input type="checkbox" name="confirm" required />
            درستی اطلاعات را تأیید می‌کنم.
          </label>
          {error && (
            <div className="op-alert" role="alert">
              {error} <a href={route + "/edit"}>دریافت دوباره</a>
            </div>
          )}
          <button type="submit" className="primary" disabled={!changed || busy || saving}>
            <Save size={17} />
            {saving ? "در حال ذخیره…" : "ذخیره تغییرات"}
          </button>
          <a className="op-cancel" href={route}>
            انصراف
          </a>
        </section>
      </div>
    </form>
  );
}
