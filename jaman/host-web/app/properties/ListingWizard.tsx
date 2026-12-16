"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  House,
  MapPin,
  BedDouble,
  Layers,
  Images,
  ShieldCheck,
  Tag,
  Landmark,
  Eye,
  CheckCircle2,
  Save,
  UploadCloud,
  Star,
  Trash2,
  Lightbulb,
  FilePenLine,
} from "lucide-react";
import { type Props, Photo } from "../../../../Web/ui";
import { AmenitiesEditor, RulesEditor, defaults, invalidRules } from "../host/house-rules/Editors";
import { describeRules } from "../../../../Web/HouseRules";
import type { HouseRules } from "../../../../Shared/stays";
import { Pixels } from "../../../../Web/ListingGallery";
import { fa, kinds, money, type Stay } from "../../../../Shared/stays";
import "./listing.css";
import { encode } from "./encode";
import LocationPicker from "./map/LocationPicker";
import GalleryEditor from "./GalleryEditor";

const api = "host/listings";
const steps = [
  "اطلاعات پایه",
  "موقعیت مکانی",
  "ظرفیت و اتاق‌ها",
  "امکانات",
  "تصاویر و تور ۳۶۰",
  "قوانین و مقررات",
  "قیمت‌گذاری",
  "اطلاعات بانکی",
  "بررسی و ارسال",
];
const symbols = [House, MapPin, BedDouble, Layers, Images, ShieldCheck, Tag, Landmark, Eye];
const hints = [
  "نام و ویژگی‌های اصلی اقامتگاه خود را بنویسید.",
  "شهر و منطقه را انتخاب و نشانی دقیق را وارد کنید.",
  "ظرفیت واقعی و تعداد اتاق‌ها و تخت‌ها را مشخص کنید.",
  "فقط امکانات موجود و قابل استفاده را انتخاب کنید.",
  "تصویر اول، عکس اصلی آگهی است.",
  "زمان ورود و خروج و محدودیت‌ها را مشخص کنید.",
  "مبلغ پایه برای یک شب را به تومان وارد کنید.",
  "حساب تأییدشده متعلق به خودتان را انتخاب کنید.",
  "اطلاعات ثبت‌شده را پیش از ارسال به مدیریت بازبینی کنید.",
];
type Fields = HouseRules & {
  captions?: string[];
  title: string;
  kind: string;
  subtype: string;
  stars: number;
  description: string;
  city: string;
  cityId: string | null;
  districtId: string | null;
  address: string;
  latitude: number | null;
  longitude: number | null;
  capacity: number;
  baseCapacity: number;
  bedrooms: number;
  beds: number;
  baths: number;
  amenityIds: string[];
  rateIrr: number;
  picture: number;
};
type Draft = {
  id: string;
  step: number;
  title: string;
  stayId?: string;
  originalVersion?: string;
  revision: number;
  updatedUtc: string;
};
type Result = {
  eligible: boolean;
  drafts: Draft[];
  banks: { id: string; lastFour: string; bankName?: string; isDefault: boolean }[];
  plan?: Draft & {
    fields: Fields;
    images: string[];
    panorama: boolean;
    bankId?: string;
    submitted: boolean;
  };
};
type Panel = Pick<Props, "data" | "read"> & { stay?: Stay; list?: boolean };
const link = (d: Draft) =>
  (d.stayId ? "/properties/" + d.stayId + "/edit" : "/properties/new") + "?draft=" + d.id;
const digits = (s: string) => s.replace(/[۰-۹٠-٩]/g, (x) => String(x.charCodeAt(0) % 16));
function initial(s?: Stay): Fields {
  return {
    title: s?.title ?? "",
    kind: s?.kind ?? kinds[0],
    subtype: "",
    stars: 0,
    description: s?.description ?? "",
    city: s?.city ?? "",
    cityId: s?.cityId ?? null,
    districtId: s?.districtId ?? null,
    address: "",
    latitude: null,
    longitude: null,
    capacity: s?.capacity ?? 2,
    baseCapacity: s?.capacity ?? 2,
    bedrooms: 1,
    beds: 2,
    baths: 1,
    amenityIds: s?.amenityIds ?? [],
    ...defaults,
    ...(s?.houseRules ?? {}),
    rateIrr: s?.rateIrr ?? 0,
    picture: s?.picture ?? 0,
  };
}
export default function ListingWizard(props: Panel) {
  const { stay, list, read, data } = props;
  const query = new URLSearchParams(location.search),
    id = list ? null : query.get("draft");
  const [result, set] = useState<Result>(),
    [error, fail] = useState(""),
    [tick, refresh] = useState(0),
    [busy, lock] = useState(false);
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let live = true;
    fail("");
    reader
      .current<Result>(api + (id ? "?id=" + encodeURIComponent(id) : stay ? "?stayId=" + stay.id : ""))
      .then(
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
  }, [id, stay?.id, tick]);
  if (error)
    return (
      <section className="panel" role="alert">
        {error} <button onClick={() => refresh(tick + 1)}>تلاش مجدد</button>{" "}
        <a href="/properties">اقامتگاه‌ها</a>
      </section>
    );
  if (!result) return list ? null : <section className="panel">در حال دریافت اطلاعات…</section>;
  if (list) {
    const sent = data.stays.find((s) => s.id === query.get("sent"));
    return (
      <>
        {sent && (
          <div className="lw-notice" role="status">
            اقامتگاه برای بررسی ارسال شد.{" "}
            <a href={"/host/ownership?stayId=" + sent.id}>بارگذاری مدارک مالکیت</a>
          </div>
        )}
        {query.has("saved") && result.drafts.some((d) => d.id === query.get("saved")) && (
          <div className="lw-notice" role="status">
            پیش‌نویس ذخیره شد.
          </div>
        )}
        {!!result.drafts.length && (
          <section className="panel stack lw-list">
            <h3>
              <FilePenLine /> پیش‌نویس‌های من ({fa(result.drafts.length)})
            </h3>
            {result.drafts.map((d) => (
              <div key={d.id}>
                <div>
                  <b>{d.title || "اقامتگاه بدون نام"}</b>
                  <small>
                    {d.stayId ? "ویرایش" : "ثبت جدید"} · {steps[d.step - 1]} ·{" "}
                    {new Date(d.updatedUtc.replace(/Z?$/, "Z")).toLocaleString("fa-IR")}
                  </small>
                </div>
                <a href={link(d)}>ادامه ثبت</a>
                <button
                  type="button"
                  className="danger"
                  disabled={busy}
                  aria-label="حذف پیش‌نویس"
                  onClick={async () => {
                    if (!window.confirm("پیش‌نویس و تصاویر آن حذف شوند؟ آگهی ثبت‌شده تغییر نمی‌کند."))
                      return;
                    lock(true);
                    try {
                      await read(
                        api,
                        {
                          id: d.id,
                          step: d.step,
                          revision: d.revision,
                          stayId: d.stayId,
                          version: d.originalVersion,
                          action: "delete",
                          confirm: true,
                        },
                        "PUT",
                      );
                      refresh(tick + 1);
                    } catch (e) {
                      fail((e as Error).message);
                    } finally {
                      lock(false);
                    }
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </section>
        )}
      </>
    );
  }
  if (result.plan && (result.plan.stayId ?? null) !== (stay?.id ?? null))
    return <a href="/properties">نشانی پیش‌نویس معتبر نیست. بازگشت به اقامتگاه‌ها</a>;
  if (result.plan && !result.plan.submitted && stay && result.plan.originalVersion !== stay.version)
    return (
      <section className="panel">
        نسخه این اقامتگاه تغییر کرده است. برای جلوگیری از بازنویسی، پیش‌نویس قدیمی را از{" "}
        <a href="/properties">فهرست اقامتگاه‌ها</a> حذف و ویرایش را دوباره آغاز کنید.
      </section>
    );
  return <Editor {...props} result={result} />;
}
function Editor({ result, stay, data, read }: Panel & { result: Result }) {
  const plan = result.plan,
    draft = plan && !plan.submitted ? plan : undefined;
  const [id] = useState(() => draft?.id ?? crypto.randomUUID());
  const query = Number(new URLSearchParams(location.search).get("step"));
  const step = draft
    ? Number.isInteger(query) && query >= 1 && query <= 9
      ? query
      : draft.step
    : stay && (query === 2 || query === 3 || query === 8)
      ? query
      : 1;
  const Icon = symbols[step - 1];
  const [f, set] = useState<Fields>(
    () =>
      (draft
        ? ({
            ...initial(),
            ...Object.fromEntries(Object.entries(draft.fields).filter(([, v]) => v != null)),
          } as Fields)
        : null) ??
      (plan
        ? {
            ...initial(stay),
            ...(plan.fields.baseCapacity ? plan.fields : {}),
            ...(stay?.houseRules ?? {}),
            title: stay!.title,
            description: stay!.description,
            city: stay!.city,
            kind: stay!.kind,
            capacity: stay!.capacity,
            rateIrr: stay!.rateIrr,
            amenityIds: stay!.amenityIds ?? [],
            cityId: stay!.cityId ?? null,
            districtId: stay!.districtId ?? null,
          }
        : initial(stay)),
  );
  const [photos, images] = useState(plan?.images.slice(0, plan.panorama ? -1 : undefined) ?? []),
    [panorama, wide] = useState(plan?.panorama ? (plan.images.at(-1) ?? "") : ""),
    [media, mark] = useState(!!plan?.submitted);
  const [captions, setCaptions] = useState(() => photos.map((_, i) => plan?.fields.captions?.[i] ?? ""));
  const [bank, choose] = useState(
      plan ? (plan.bankId ?? "") : (result.banks.find((b) => b.isDefault)?.id ?? ""),
    ),
    [ok, confirm] = useState(false),
    [saving, save] = useState(false),
    [busy, lock] = useState(false),
    [dirty, change] = useState(false),
    [error, fail] = useState("");
  const cities = data.destinations ?? [],
    city = cities.find((c) => c.id === f.cityId);
  const [province, region] = useState(city?.provinceId ?? "");
  const district = city?.districts.find((d) => d.id === f.districtId);
  const choices = cities.filter((c) => !province || c.provinceId === province);
  const account = result.banks.find((b) => b.id === bank);
  const patch = (part: Partial<Fields>) => {
    change(true);
    set((x) => ({ ...x, ...part }));
    fail("");
  };
  useEffect(() => {
    if (!dirty || saving) return;
    function guard(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty, saving]);
  const invalid = [
    !f.title.trim() || !f.description.trim() || !f.kind
      ? "عنوان، نوع و توضیحات اقامتگاه را کامل کنید."
      : "",
    !f.city.trim() ||
    (cities.length && !city) ||
    (f.districtId && !district) ||
    !f.address.trim() ||
    (f.latitude == null) !== (f.longitude == null) ||
    Math.abs(f.latitude ?? 0) > 90 ||
    Math.abs(f.longitude ?? 0) > 180
      ? "شهر، منطقه و نشانی را بررسی کنید. مختصات را به صورت جفت وارد کنید."
      : "",
    f.baseCapacity < 1 || f.capacity < f.baseCapacity || f.capacity > 100 || f.baths < 1
      ? "ظرفیت پایه و حداکثر را بررسی کنید."
      : "",
    f.amenityIds.some((id) => !data.amenities?.some((x) => x.id === id))
      ? "برخی امکانات غیرفعال شده‌اند. انتخاب‌ها را بازبینی کنید."
      : "",
    !photos.length ? "حداقل یک عکس از اقامتگاه انتخاب کنید." : "",
    invalidRules(f),
    f.rateIrr < 10 || f.rateIrr > 100000000000 ? "قیمت هر شب را بین ۱ تا ۱۰ میلیارد تومان وارد کنید." : "",
    bank && !account ? "یک حساب فعال انتخاب کنید یا گزینه تعیین در آینده را بزنید." : "",
  ];
  const issue = invalid.findIndex(Boolean);
  async function send(target: number, exit = false, submit = false) {
    if (saving || busy) return;
    if (!exit && target > step && invalid[step - 1]) {
      fail(invalid[step - 1]);
      return;
    }
    if (submit && (!ok || issue >= 0 || !result.eligible)) return;
    save(true);
    fail("");
    try {
      const response = await read<{ stayId?: string }>(
        api,
        {
          id,
          revision: draft?.revision ?? 0,
          stayId: stay?.id,
          version: stay?.version,
          step: target,
          action: submit ? "submit" : "save",
          fields: { ...f, captions },
          images: media ? [...photos, ...(panorama ? [panorama] : [])] : null,
          panorama: !!panorama,
          bankId: account?.id || null,
          confirm: ok,
        },
        "PUT",
      );
      change(false);
      if (submit || exit)
        location.replace("/properties?" + (submit ? "sent=" + response.stayId : "saved=" + id));
      else {
        const path = location.pathname + "?draft=" + id + "&step=" + target;
        if (!draft) location.replace(path);
        else location.assign(path);
      }
    } catch (e) {
      fail((e as Error).message);
      save(false);
    }
  }
  async function upload(files: File[], isWide = false) {
    if (!files.length) return;
    if (isWide && !photos.length) {
      fail("ابتدا عکس اصلی را اضافه کنید.");
      return;
    }
    if (!isWide && photos.length + files.length > 4) {
      fail("حداکثر ۴ عکس انتخاب کنید.");
      return;
    }
    lock(true);
    fail("");
    try {
      if (isWide) wide(await encode(files[0], true));
      else {
        const loaded = [];
        for (const file of files) loaded.push(await encode(file, false));
        if (new Set([...photos, ...loaded]).size !== photos.length + loaded.length)
          throw Error("عکس تکراری است");
        images([...photos, ...loaded]);
        setCaptions([...captions, ...loaded.map(() => "")]);
      }
      change(true);
      mark(true);
    } catch (e) {
      fail(e instanceof DOMException ? "تصویر خوانده نشد." : (e as Error).message);
    } finally {
      lock(false);
    }
  }
  const uploader = (isWide = false) => (
    <label className="lw-upload">
      <UploadCloud />
      {isWide ? "افزودن پانوراما" : "افزودن عکس"}
      <input
        name={isWide ? "panorama" : "images"}
        accept="image/jpeg,image/png,image/webp"
        type="file"
        multiple={!isWide}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void upload(files, isWide);
        }}
      />
    </label>
  );
  const cover = photos.length ? <Pixels pixels={photos[0]} /> : <Photo i={f.picture} />;
  const gallery = (
    <div className="lw-gallery">
      <div className="lw-cover">
        {cover}
        <span>{photos.length ? "تصویر اصلی" : "تصویر اصلی را بارگذاری کنید"}</span>
      </div>
      <div className="lw-thumbs">
        {photos.length < 4 && uploader()}
        {photos.map((src, i) => (
          <div key={i}>
            <button
              type="button"
              aria-label={"تصویر اصلی " + fa(i + 1)}
              onClick={() => {
                images([src, ...photos.filter((_, k) => k !== i)]);
                setCaptions([captions[i], ...captions.filter((_, k) => k !== i)]);
                change(true);
                mark(true);
              }}
            >
              <Pixels pixels={src} />
            </button>
            <button
              type="button"
              aria-label={"حذف تصویر " + fa(i + 1)}
              onClick={() => {
                if (photos.length === 1 && panorama) {
                  fail("قبل از حذف آخرین عکس، پانوراما را حذف کنید یا عکس دیگری اضافه کنید.");
                  return;
                }
                images(photos.filter((_, k) => k !== i));
                setCaptions(captions.filter((_, k) => k !== i));
                change(true);
                mark(true);
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </div>
  );
  const summary = [
    [f.title, f.kind, f.subtype, f.stars ? fa(f.stars) + " ستاره" : ""].filter(Boolean).join(" · "),
    [
      city?.province,
      f.city,
      district?.name,
      f.address,
      f.latitude != null && f.longitude != null
        ? f.latitude.toFixed(6) + " / " + f.longitude.toFixed(6)
        : "",
    ]
      .filter(Boolean)
      .join("، "),
    fa(f.baseCapacity) +
      " تا " +
      fa(f.capacity) +
      " نفر · " +
      fa(f.bedrooms) +
      " اتاق · " +
      fa(f.beds) +
      " تخت · " +
      fa(f.baths) +
      " سرویس",
    data.amenities
      ?.filter((x) => f.amenityIds.includes(x.id))
      .map((x) => x.name)
      .join("، ") || "بدون امکانات انتخابی",
    fa(photos.length) + " عکس" + (panorama ? " و پانوراما" : ""),
    describeRules(f),
    money(f.rateIrr) + " برای هر شب",
    account ? "حساب منتهی به " + account.lastFour : "تعیین در آینده",
  ];
  return (
    <div dir="rtl" className="lw">
      <div className="lw-main">
        <nav aria-label="مراحل ثبت اقامتگاه">
          {steps.slice(0, 8).map((text, i) => (
            <button
              type="button"
              key={text}
              aria-current={step === i + 1 ? "step" : undefined}
              disabled={
                busy || saving || i + 1 === step || (i + 1 > step && invalid.slice(0, i).some(Boolean))
              }
              onClick={() => send(i + 1)}
            >
              <b>{step > i + 1 && !invalid[i] ? "✓" : fa(i + 1)}</b>
              {text}
            </button>
          ))}
        </nav>
        <form
          className="panel stack"
          data-step={step}
          onSubmit={(e) => {
            e.preventDefault();
            void send(Math.min(9, step + 1), false, step === 9);
          }}
        >
          <header>
            <Icon />
            <div>
              <h2>
                {step < 9 ? "مرحله " + fa(step) + " · " : ""}
                {steps[step - 1]}
              </h2>
              <p>{hints[step - 1]}</p>
            </div>
          </header>
          <fieldset className="lw-body" disabled={saving || busy}>
            {step === 1 && (
              <div className="lw-first">
                <div className="lw-fields">
                  <label>
                    عنوان اقامتگاه <em>*</em>
                    <input
                      name="title"
                      required
                      maxLength={90}
                      placeholder="مثلاً ویلای جنگلی رامسر"
                      value={f.title}
                      onChange={(e) => patch({ title: e.target.value })}
                    />
                  </label>
                  <label>
                    نوع اقامتگاه <em>*</em>
                    <select name="kind" value={f.kind} onChange={(e) => patch({ kind: e.target.value })}>
                      {Array.from(new Set([...kinds, f.kind])).map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    نوع فضای اقامت
                    <select
                      name="subtype"
                      value={f.subtype}
                      onChange={(e) => patch({ subtype: e.target.value })}
                    >
                      <option value="">انتخاب کنید</option>
                      {["دربست", "واحد مستقل", "اتاق خصوصی", "فضای مشترک"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <div>
                    درجه اقامتگاه (اختیاری)
                    <div className="lw-stars">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          type="button"
                          key={n}
                          aria-label={fa(n) + " ستاره"}
                          aria-pressed={f.stars >= n}
                          onClick={() => patch({ stars: f.stars === n ? 0 : n })}
                        >
                          <Star />
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="lw-span">
                    توضیحات اقامتگاه <em>*</em>
                    <textarea
                      name="description"
                      rows={5}
                      maxLength={1500}
                      placeholder="فضا، چشم‌انداز و ویژگی‌های اقامتگاه را معرفی کنید."
                      required
                      value={f.description}
                      onChange={(e) => patch({ description: e.target.value })}
                    />
                    <small>{fa(f.description.length)} از ۱٬۵۰۰ نویسه</small>
                  </label>
                </div>
                {gallery}
              </div>
            )}
            {step === 2 && (
              <div className="lw-fields">
                {!!cities.length && (
                  <label>
                    استان
                    <select
                      name="province"
                      value={province}
                      onChange={(e) => {
                        region(e.target.value);
                        patch({
                          city: "",
                          cityId: null,
                          districtId: null,
                          latitude: null,
                          longitude: null,
                        });
                      }}
                    >
                      <option value="">همه استان‌ها</option>
                      {Array.from(new Map(cities.map((c) => [c.provinceId, c.province]))).map(([v, n]) => (
                        <option key={v} value={v}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  شهر <em>*</em>
                  <input
                    name="city"
                    required
                    maxLength={60}
                    list="lw-cities"
                    value={f.city}
                    onChange={(e) => {
                      const name = e.target.value.replace(/ي/g, "ی").replace(/ك/g, "ک"),
                        matches = choices.filter((x) => x.city === name.trim());
                      patch({
                        city: name,
                        latitude: null,
                        longitude: null,
                        cityId: matches.length === 1 ? matches[0].id : null,
                        districtId: null,
                      });
                    }}
                  />
                  <datalist id="lw-cities">
                    {choices.map((c) => (
                      <option key={c.id} value={c.city}>
                        {c.province}
                      </option>
                    ))}
                  </datalist>
                </label>
                <input type="hidden" name="cityId" value={f.cityId ?? ""} />
                {city && (
                  <label>
                    منطقه
                    <select
                      name="districtId"
                      value={f.districtId ?? ""}
                      onChange={(e) =>
                        patch({ districtId: e.target.value || null, latitude: null, longitude: null })
                      }
                    >
                      <option value="">بدون منطقه</option>
                      {city.districts.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="lw-span">
                  نشانی دقیق <em>*</em>
                  <textarea
                    required
                    name="address"
                    maxLength={400}
                    rows={3}
                    value={f.address}
                    onChange={(e) => patch({ address: e.target.value })}
                  />
                </label>
                <LocationPicker
                  city={f.city}
                  province={city?.province}
                  latitude={f.latitude}
                  longitude={f.longitude}
                  onChange={patch}
                />
              </div>
            )}
            {step === 3 && (
              <div className="lw-fields">
                {(["baseCapacity", "capacity", "bedrooms", "beds", "baths"] as const).map((key, i) => (
                  <label key={key}>
                    {
                      [
                        "ظرفیت پایه (نفر)",
                        "حداکثر ظرفیت (نفر)",
                        "تعداد اتاق خواب",
                        "تعداد تخت",
                        "تعداد سرویس بهداشتی",
                      ][i]
                    }
                    <input
                      type="number"
                      name={key}
                      min={i === 2 || i === 3 ? 0 : 1}
                      max={100}
                      value={f[key] || ""}
                      placeholder="۰"
                      required={i !== 2 && i !== 3}
                      onChange={(e) => patch({ [key]: +e.target.value })}
                    />
                  </label>
                ))}
              </div>
            )}
            {step === 4 && (
              <AmenitiesEditor
                items={data.amenities}
                selected={f.amenityIds}
                change={(amenityIds) => patch({ amenityIds })}
              />
            )}
            {step === 5 && (
              <GalleryEditor
                value={{ photos, panorama, captions }}
                disabled={busy || saving}
                lock={lock}
                onChange={(v) => {
                  images(v.photos);
                  wide(v.panorama);
                  setCaptions(v.captions);
                  change(true);
                  mark(true);
                  fail("");
                }}
              />
            )}
            {step === 6 && <RulesEditor value={f} patch={patch} />}
            {step === 7 && (
              <div className="stack">
                <label>
                  قیمت هر شب (تومان)
                  <input
                    required
                    inputMode="numeric"
                    name="rate"
                    dir="ltr"
                    maxLength={11}
                    value={f.rateIrr ? String(f.rateIrr / 10) : ""}
                    onChange={(e) =>
                      patch({ rateIrr: Number(digits(e.target.value).replace(/[^0-9]/g, "")) * 10 })
                    }
                  />
                </label>
                <b>{money(f.rateIrr)}</b>
                <p>قیمت روزانه و مناسبتی پس از ثبت اقامتگاه از بخش قیمت‌گذاری قابل تنظیم است.</p>
              </div>
            )}
            {step === 8 && (
              <div className="stack">
                <label>
                  حساب پیشنهادی برای تسویه
                  <select
                    value={bank}
                    name="bank"
                    onChange={(e) => {
                      choose(e.target.value);
                      change(true);
                    }}
                  >
                    <option value="">تعیین در آینده</option>
                    {result.banks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bankName || "حساب"} منتهی به {b.lastFour}
                        {b.isDefault ? " · پیش‌فرض" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <a className="link" href="/host/bank-accounts">
                  مدیریت حساب‌های بانکی
                </a>
                {!result.banks.length && (
                  <p>
                    حساب تأییدشده‌ای ندارید. می‌توانید ثبت اقامتگاه را ادامه دهید و وضعیت حساب را در{" "}
                    <a href="/earnings">درآمد و تسویه</a> پیگیری کنید.
                  </p>
                )}
                <small>
                  این انتخاب به‌عنوان ترجیح شما ذخیره می‌شود. انتخاب نهایی حساب در فرایند تسویه انجام
                  می‌شود.
                </small>
              </div>
            )}
            {step === 9 && (
              <div className="stack">
                <div className="lw-preview">
                  {photos.map((src, i) => (
                    <div key={i}>
                      <Pixels pixels={src} />
                      <small>{captions[i]}</small>
                    </div>
                  ))}
                  {panorama && <Pixels pixels={panorama} panorama />}
                </div>
                {summary.map((line, i) => (
                  <div className="lw-summary" key={i}>
                    <div>
                      <b>{steps[i]}</b>
                      <p>{line}</p>
                      {i === 0 && <p>{f.description}</p>}
                      {invalid[i] && <em>{invalid[i]}</em>}
                    </div>
                    <button type="button" onClick={() => send(i + 1)}>
                      ویرایش
                    </button>
                  </div>
                ))}
                {!result.eligible && (
                  <p role="alert">
                    برای ارسال، حساب میزبانی باید فعال و احراز هویت تکمیل شده باشد.{" "}
                    <a href="/host/verification">بررسی پرونده</a>
                  </p>
                )}
                <label className="lw-check">
                  <input
                    name="confirm"
                    required
                    type="checkbox"
                    checked={ok}
                    onChange={(e) => confirm(e.target.checked)}
                  />
                  صحت اطلاعات و مجوز انتشار تصاویر را تأیید می‌کنم.
                </label>
              </div>
            )}
          </fieldset>
          {step === 1 && (
            <div className="lw-tips">
              <b>
                <CheckCircle2 /> نکات این مرحله
              </b>
              <p>
                ۱ تا ۴ عکس واقعی با فرمت JPG، PNG یا WebP، هرکدام تا ۸ مگابایت و حداقل ۴۸۰ × ۳۲۰ پیکسل
                انتخاب کنید. برای تعیین عکس اصلی روی تصویر کوچک بزنید.
              </p>
            </div>
          )}
          {busy && <p role="status">در حال آماده‌سازی…</p>}
          {error && <p role="alert">{error}</p>}
          <footer>
            <button type="button" disabled={saving || busy || step === 1} onClick={() => send(step - 1)}>
              <ArrowRight />
              مرحله قبل
            </button>
            <button
              type="submit"
              className="primary"
              disabled={saving || busy || (step === 9 && (!ok || issue >= 0 || !result.eligible))}
            >
              {saving
                ? "در حال ذخیره…"
                : step === 9
                  ? "ثبت و ارسال برای بررسی"
                  : step === 8
                    ? "پیش‌نمایش"
                    : "ادامه مرحله بعد"}
              <ArrowLeft />
            </button>
            <button
              type="button"
              className="lw-save"
              disabled={busy || saving}
              onClick={() => send(step, true)}
            >
              <Save />
              ذخیره پیش‌نویس
            </button>
            <a href="/properties">انصراف</a>
          </footer>
        </form>
      </div>
      <section className="lw-side panel stack">
        <div className="lw-sample">
          {cover}
          <b>{f.title || "راهنمای ثبت اقامتگاه"}</b>
        </div>
        <b>{step === 9 ? "پیش‌نمایش نهایی" : "مرحله " + fa(step) + " از ۸"}</b>
        <progress value={step} max={9} aria-label="پیشرفت ثبت" />
        {[
          [MapPin, "اطلاعات دقیق و واقعی وارد کنید."],
          [Images, "از تصاویر روشن و باکیفیت استفاده کنید."],
          [Layers, "ظرفیت و امکانات را کامل بنویسید."],
          [ShieldCheck, "قوانین اقامتگاه را شفاف توضیح دهید."],
          [Landmark, "حساب بانکی باید به نام مالک باشد."],
        ].map(([Symbol, text]) => {
          const I = Symbol as typeof House;
          return (
            <p key={String(text)}>
              <I />
              {String(text)}
            </p>
          );
        })}
        <div>
          <b>
            <Lightbulb /> نکته مهم
          </b>
          <p>
            هر مرحله با ادامه ثبت ذخیره می‌شود. انتشار آگهی پس از تأیید مدیریت انجام می‌شود.{" "}
            {stay && "پس از ارسال، نمایش عمومی تا تأیید مجدد متوقف می‌شود. رزروهای قبلی محفوظ‌اند."}
          </p>
        </div>
      </section>
    </div>
  );
}
