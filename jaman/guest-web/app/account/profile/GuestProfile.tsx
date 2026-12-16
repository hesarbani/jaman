"use client";
import {GuestAccountMenu} from "../../GuestMenu";
import { useEffect, useRef, useState } from "react";
import {
  Settings,
  UserRound,
  Heart,
  CalendarDays,
  Bell,
  History,
  House,
  Mail,
  Phone,
  ShieldCheck,
  MapPin,
  Camera,
  Trash2,
  Pencil,
  LogOut,
  MessageSquare,
  LifeBuoy,
  Save,
  CheckCircle2,
  Compass,
} from "lucide-react";
import { Session, type Props } from "../../../../../Web/ui";
import { Portrait, loadPhoto } from "../../../../../Web/ProfilePhoto";
import { fa } from "../../../../../Shared/stays";
import "./guest-profile.css";
import AccountSettings from "../settings/AccountSettings";
import GuestVerification from "../verification/GuestVerification";

const api = "guest/profile",
  route = "/account/profile";
const gender: Record<string, string> = { female: "زن", male: "مرد", other: "سایر" };
const statuses: Record<string, string> = {
  approved: "تأیید شده",
  pending: "در حال بررسی",
  rejected: "تأیید نشده",
};
type Profile = {
  displayName: string;
  firstName: string | null;
  lastName: string | null;
  gender: string | null;
  birth: string | null;
  phone: string | null;
  phoneVerified: boolean;
  email: string | null;
  avatar: string | null;
  preferences: string | null;
  verification: string | null;
  revision: number;
  cityId: string | null;
  createdUtc: string;
  updatedUtc: string | null;
  cities: { id: string; name: string; provinceId: string; province: string; active: boolean }[];
  changes: { revision: number; atUtc: string; fields: string }[];
};
const stamp = (v: string) =>
  new Date(v.replace(/Z?$/, "Z")).toLocaleDateString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "medium",
  });
const digits = (s: string) => s.replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16));
export default function GuestProfile({ edit, verify = false, settings=false }: { edit: boolean; verify?: boolean; settings?:boolean }) {
  return <Session role="guest">{(props) => <Panel settings={settings} edit={edit} verify={verify} {...props} />}</Session>;
}
function Panel({ edit, verify, settings, read, logout, data }: Props & { edit: boolean; verify: boolean; settings:boolean }) {
  const [p, set] = useState<Profile>(),
    [error, warn] = useState(""),
    [tick, retry] = useState(0);
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let active = true;
    warn("");
    reader.current<Profile>(api).then(
      (result) => {
        if (active) set(result);
      },
      (e) => {
        if (active) warn(e.message);
      },
    );
    return () => {
      active = false;
    };
  }, [tick]);
  const name = p?.displayName ?? data.me.name;
  const phone = p?.phone ?? "ثبت نشده";
  return (
    <main className="gp">
      <header>
        <div>
          <a href="/" className="gp-brand">
            <House /> جامان
          </a>
          <a href="/search">جستجوی اقامتگاه</a>
          <a href="/account/bookings">سفرهای من</a>
          <a href="/account/favorites" aria-label="علاقه‌مندی‌ها">
            <Heart />
          </a>
          <a href="/account/notifications" aria-label="اعلان‌ها">
            <Bell />
          </a>
          <a href={route} aria-label="حساب مسافر">
            <Portrait image={p?.avatar} name={name} />
          </a>
        </div>
      </header>
      <div className="gp-wrap">
        <div className="gp-side">
          <div className="gp-card gp-person">
            <div className="gp-cover" />
            <Portrait name={name} image={p?.avatar} />
            <strong>{name}</strong>
            <small dir="ltr">{phone}</small>
            <span className="gp-tag">مسافر</span>
          </div>
          <GuestAccountMenu current={settings ? "/account/settings" : verify ? "/account/verification" : route} logout={logout}/>          
        </div>
        <div className="gp-main">
          <div className="gp-hero">
            {settings ? <Settings/> : <UserRound />}
            <div>
              <h1>
                {settings ? "تنظیمات حساب" : verify ? "احراز هویت و مدارک" : edit ? "ویرایش اطلاعات شخصی" : "پروفایل و اطلاعات شخصی"}
              </h1>
              <span>{p ? "عضو جامان از " + stamp(p.createdUtc) : "حساب کاربری مسافر"}</span>
            </div>
          </div>
          {error ? (
            <div className="gp-card" role="alert">
              {error}
              <button onClick={() => retry(tick + 1)}>تلاش مجدد</button>
            </div>
          ) : !p ? (
            <div className="gp-card" role="status">
              در حال دریافت اطلاعات…
            </div>
          ) : settings ? (
            <AccountSettings read={read} phoneVerified={p.phoneVerified}/>
          ) : verify ? (
            <GuestVerification read={read} />
          ) : edit ? (
            <Editor p={p} read={read} />
          ) : (
            <Summary p={p} />
          )}
        </div>
      </div>
    </main>
  );
}
function Summary({ p }: { p: Profile }) {
  const city = p.cities.find((c) => c.id === p.cityId);
  const fields = [p.firstName, p.lastName, p.birth, p.email, city?.active, p.avatar];
  const complete = Math.round((100 * fields.filter(Boolean).length) / fields.length);
  const saved = new URLSearchParams(location.search).get("saved") === String(p.revision) && p.revision > 0;
  return (
    <>
      {saved && (
        <div className="gp-success" role="status">
          <CheckCircle2 /> اطلاعات شما ذخیره شد.
        </div>
      )}
      <section className="gp-card gp-progress">
        <div>
          <h2>
            تکمیل پروفایل <em>{fa(complete)}٪</em>
          </h2>
          <progress max="100" value={complete} aria-label="تکمیل پروفایل" />
          <small>
            {complete === 100
              ? "اطلاعات اصلی تکمیل شده است."
              : "برای تکمیل پروفایل، نام، نام خانوادگی، تاریخ تولد، شهر، ایمیل و عکس را ثبت کنید."}
          </small>
        </div>
        <a className="gp-btn" href={route + "/edit"}>
          <Pencil />
          ویرایش اطلاعات
        </a>
      </section>
      <div className="gp-grid">
        <section className="gp-card">
          <h2>
            <UserRound /> مشخصات فردی
          </h2>
          <dl>
            {[
              ["نام نمایشی", p.displayName],
              ["نام", p.firstName],
              ["نام خانوادگی", p.lastName],
              ["تاریخ تولد", p.birth?.replace(/\d/g, (d) => fa(+d))],
              ["جنسیت", gender[p.gender ?? ""]],
              [
                "محل سکونت",
                city ? city.province + "، " + city.name + (city.active ? "" : " (غیرفعال)") : null,
              ],
            ].map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>
                  <bdi>{v || "ثبت نشده"}</bdi>
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="gp-card">
          <h2>
            <ShieldCheck /> ارتباط و وضعیت حساب
          </h2>
          <dl>
            <div>
              <dt>
                <Phone />
                شماره همراه
              </dt>
              <dd dir="ltr">{p.phone || "ثبت نشده"}</dd>
            </div>
            <div>
              <dt>تأیید پیامکی</dt>
              <dd>{p.phoneVerified ? "تأیید شده" : "ثبت نشده"}</dd>
            </div>
            <div>
              <dt>
                <Mail /> ایمیل تماس
              </dt>
              <dd dir="ltr">{p.email || "ثبت نشده"}</dd>
            </div>
            <div>
              <dt>احراز هویت</dt>
              <dd>
                <a href="/account/verification">{statuses[p.verification ?? ""] ?? "تکمیل احراز هویت"} ‹</a>
              </dd>
            </div>
          </dl>
          <p className="gp-info">
            نام نمایشی شما در ارتباط با میزبان استفاده می‌شود. شماره ورود از این صفحه قابل تغییر نیست.
          </p>
        </section>
        <section className="gp-card">
          <h2>
            <Compass />
            ترجیحات سفر
          </h2>
          <p>{p.preferences || "هنوز ترجیحی برای سفر ثبت نکرده‌اید."}</p>
          <small>یادداشت شخصی شما فقط در این پروفایل نمایش داده می‌شود.</small>
        </section>
        <section className="gp-card">
          <h2>
            <History /> آخرین تغییرات
          </h2>
          {!p.changes.length ? (
            <p>تغییری ثبت نشده است.</p>
          ) : (
            <ul>
              {p.changes.map((c) => (
                <li key={c.revision}>
                  <small>
                    {stamp(c.atUtc)} • نسخه {fa(c.revision)}
                  </small>
                  {c.fields}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
function Editor({ p, read }: { p: Profile; read: Props["read"] }) {
  const [avatar, photo] = useState(p.avatar),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  const [province, region] = useState(p.cities.find((c) => c.id === p.cityId)?.provinceId ?? "");
  const [city, choose] = useState(p.cityId ?? "");
  const [birth, date] = useState(p.birth ?? "");
  const locked = p.verification === "pending" || p.verification === "approved";
  const activeCities = p.cities.filter((c) => c.active || c.id === p.cityId);
  const provinces = Array.from(new Map(activeCities.map((c) => [c.provinceId, c.province])));
  async function upload(file?: File) {
    if (!file) return;
    wait(true);
    warn("");
    try {
      photo(await loadPhoto(file));
    } catch (e) {
      warn(e instanceof DOMException ? "تصویر خوانده نشد. فایل دیگری انتخاب کنید." : (e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function save(form: HTMLFormElement) {
    if (busy) return;
    const fields = new FormData(form);
    if (province && !city) {
      warn("شهر محل سکونت را هم انتخاب کنید.");
      return;
    }
    wait(true);
    warn("");
    const action = avatar === p.avatar ? "keep" : avatar ? "replace" : "remove";
    try {
      const result = await read<{ revision: number }>(
        api,
        {
          revision: p.revision,
          confirm: true,
          displayName: fields.get("displayName"),
          firstName: fields.get("firstName"),
          lastName: fields.get("lastName"),
          birth: birth || null,
          gender: fields.get("gender") || null,
          email: fields.get("email"),
          cityId: city || null,
          preferences: fields.get("preferences"),
          photoAction: action,
          avatar: action === "replace" ? avatar : null,
        },
        "PUT",
      );
      if (new URLSearchParams(location.search).get("next") === "verification") {
        location.replace("/account/verification");
        return;
      }
      location.replace(route + (result.revision !== p.revision ? "?saved=" + result.revision : ""));
    } catch (e) {
      warn((e as Error).message);
      wait(false);
    }
  }
  return (
    <form
      className="gp-card"
      onSubmit={(e) => {
        e.preventDefault();
        void save(e.currentTarget);
      }}
    >
      <fieldset disabled={busy}>
        <div className="gp-photo">
          <Portrait name={p.displayName} image={avatar} />
          <div>
            <label className="gp-file">
              <Camera /> انتخاب عکس
              <input
                aria-label="انتخاب عکس"
                type="file"
                accept="image/png,image/jpeg"
                onChange={(e) => {
                  void upload(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            <small>JPG یا PNG تا ۵ مگابایت، حداقل ۹۶ در ۹۶ پیکسل</small>
          </div>
          {avatar && (
            <button type="button" onClick={() => photo(null)}>
              <Trash2 /> حذف عکس
            </button>
          )}
        </div>
        {locked && (
          <p className="gp-info">
            نام، نام خانوادگی و تاریخ تولد در زمان بررسی و پس از تأیید قفل هستند. برای اصلاح با{" "}
            <a href="/support">پشتیبانی</a> تماس بگیرید.
          </p>
        )}
        <div className="gp-fields">
          <label>
            نام نمایشی
            <input name="displayName" required minLength={2} maxLength={80} defaultValue={p.displayName} />
            <small>این نام برای میزبان قابل مشاهده است.</small>
          </label>
          <label>
            شماره همراه
            <input dir="ltr" readOnly value={p.phone ?? "ثبت نشده"} />
            <small>شماره ورود قابل ویرایش نیست.</small>
          </label>
          <label>
            نام
            <input
              autoComplete="given-name"
              name="firstName"
              readOnly={locked}
              maxLength={60}
              defaultValue={p.firstName ?? ""}
            />
          </label>
          <label>
            نام خانوادگی
            <input
              autoComplete="family-name"
              name="lastName"
              readOnly={locked}
              maxLength={80}
              defaultValue={p.lastName ?? ""}
            />
          </label>
          <label>
            تاریخ تولد شمسی
            <input
              name="birth"
              readOnly={locked}
              dir="ltr"
              inputMode="numeric"
              placeholder="1372/05/10"
              maxLength={10}
              value={birth}
              onChange={(e) => {
                const s = digits(e.target.value).replace(/\D/g, "").slice(0, 8);
                date([s.slice(0, 4), s.slice(4, 6), s.slice(6)].filter(Boolean).join("/"));
              }}
            />
          </label>
          <label>
            جنسیت
            <select name="gender" defaultValue={p.gender ?? ""}>
              <option value="">تمایلی به پاسخ ندارم</option>
              {Object.entries(gender).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            استان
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
            شهر محل سکونت
            <select name="city" value={city} disabled={!province} onChange={(e) => choose(e.target.value)}>
              <option value="">انتخاب شهر</option>
              {activeCities
                .filter((c) => c.provinceId === province)
                .map((c) => (
                  <option key={c.id} value={c.id} disabled={!c.active}>
                    {c.name}
                    {!c.active ? " (غیرفعال)" : ""}
                  </option>
                ))}
            </select>
          </label>
          <label>
            ایمیل تماس
            <input
              name="email"
              type="email"
              autoComplete="email"
              dir="ltr"
              maxLength={254}
              defaultValue={p.email ?? ""}
            />
          </label>
          <label>
            ترجیحات سفر
            <input
              name="preferences"
              maxLength={500}
              defaultValue={p.preferences ?? ""}
              placeholder="مثلاً اقامتگاه آرام نزدیک جنگل"
            />
          </label>
        </div>
        {error && (
          <div role="alert">
            {error} <a href={route + "/edit"}>دریافت آخرین نسخه</a>
          </div>
        )}
        <div className="gp-actions">
          <button className="gp-btn" disabled={busy}>
            <Save />
            {busy ? "در حال پردازش…" : "ذخیره تغییرات"}
          </button>
          <a href={route}>انصراف</a>
        </div>
      </fieldset>
    </form>
  );
}
