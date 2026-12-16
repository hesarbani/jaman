"use client";
import { useEffect, useRef, useState } from "react";
import { House, Save, RotateCcw } from "lucide-react";
import { Badge, type Props } from "../../../../../Web/ui";
import { fa, type Stay } from "../../../../../Shared/stays";
import GalleryEditor, { type Album } from "../../properties/GalleryEditor";
type Panel = Pick<Props, "data" | "read">;
type Result = {
  eligible: boolean;
  plan?: {
    id: string;
    revision: number;
    submitted: boolean;
    originalVersion?: string;
    images: string[];
    panorama: boolean;
    fields: { captions?: string[] };
  };
};
const path = "/host/gallery?stayId=";
export default function OwnerGallery({ data, read }: Panel) {
  const id = new URLSearchParams(location.search).get("stayId");
  const stay = id ? data.stays.find((s) => s.id === id) : data.stays[0];
  if (!stay)
    return (
      <section className="panel stack">
        <p>
          {id
            ? "این اقامتگاه در فهرست شما نیست."
            : "برای ساخت گالری، عکس‌ها را در مرحله پنجم ثبت اقامتگاه اضافه کنید."}
        </p>
        <a className="link" href={id ? "/properties" : "/properties/new"}>
          {id ? "اقامتگاه‌های من" : "ثبت اقامتگاه جدید"}
        </a>
      </section>
    );
  return (
    <div dir="rtl" className="og stack">
      <section className="panel og-stay">
        <label>
          <House /> انتخاب اقامتگاه
          <select name="stay" value={stay.id} onChange={(e) => location.assign(path + e.target.value)}>
            {data.stays.map((s, i) => (
              <option key={s.id} value={s.id}>
                {fa(i + 1)}. {s.title} · {s.city}
              </option>
            ))}
          </select>
        </label>
        <div>
          <small>وضعیت آگهی</small>
          <Badge status={stay.status} />
        </div>
        <div>
          <small>گالری ثبت‌شده</small>
          <b>
            {fa(stay.details?.photoCount ?? 0)} عکس {stay.details?.panorama && " و پانوراما"}
          </b>
        </div>
        <a href={"/properties/" + stay.id + "/edit"}>ویرایش اقامتگاه</a>
      </section>
      {stay.status === "rejected" && stay.reason && <p role="alert">دلیل رد آگهی ‌ {stay.reason}</p>}
      <Load key={stay.id} stay={stay} read={read} />
    </div>
  );
}
type Context = { stay: Stay; read: Props["read"] };
function Load({ stay, read }: Context) {
  const [result, set] = useState<Result>(),
    [error, fail] = useState(""),
    [tick, refresh] = useState(0);
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let live = true;
    fail("");
    reader.current<Result>("host/listings?stayId=" + stay.id).then(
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
  }, [stay.id, tick]);
  if (error)
    return (
      <div role="alert">
        {error} <button onClick={() => refresh(tick + 1)}>تلاش مجدد</button>
      </div>
    );
  if (!result) return <div className="panel">در حال دریافت گالری…</div>;
  return <Form result={result} read={read} stay={stay} />;
}
function Form({ result, stay, read }: Context & { result: Result }) {
  const p = result.plan,
    draft = !!p && !p.submitted;
  const [base] = useState<Album>(() => {
    const photos = p?.images.slice(0, p.panorama ? -1 : undefined) ?? [];
    return {
      photos,
      captions: photos.map((_, i) => p?.fields.captions?.[i] ?? ""),
      panorama: p?.panorama ? (p.images.at(-1) ?? "") : "",
    };
  });
  const [album, set] = useState(base),
    [busy, lock] = useState(false),
    [saving, save] = useState(false),
    [ok, check] = useState(false),
    [error, fail] = useState(""),
    [tick, refresh] = useState(0);
  const changed =
    album.photos.length !== base.photos.length ||
    base.panorama !== album.panorama ||
    album.photos.some(
      (photo, i) => photo !== base.photos[i] || album.captions[i].trim() !== base.captions[i],
    );
  const stale = draft && stay.version !== p?.originalVersion;
  const blocked = stale || (!draft && !result.eligible);
  useEffect(() => {
    if (!changed || saving) return;
    function guard(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [changed, saving]);
  function change(v: Album) {
    set(v);
    check(false);
    fail("");
  }
  return (
    <form
      className="panel stack"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ok || busy || saving || blocked || !album.photos.length || !changed) return;
        save(true);
        fail("");
        try {
          const r = await read<{ revision: number; id: string }>(
            "host/listings",
            {
              id: p?.id ?? "00000000-0000-0000-0000-000000000000",
              revision: p?.revision ?? 0,
              action: "gallery",
              version: stay.version,
              stayId: stay.id,
              images: [...album.photos, ...(album.panorama ? [album.panorama] : [])],
              panorama: !!album.panorama,
              captions: album.captions,
              confirm: ok,
            },
            "PUT",
          );
          location.replace(path + stay.id + "&saved=" + r.id + "." + r.revision);
        } catch (e) {
          fail((e as Error).message);
          save(false);
        }
      }}
    >
      {p && !changed && new URLSearchParams(location.search).get("saved") === p.id + "." + p.revision && (
        <div role="status">
          {draft ? "گالری در پیش‌نویس ذخیره شد." : "تغییرات گالری برای بررسی ارسال شد."}
        </div>
      )}
      {draft && (
        <div className="og-info">
          این ملک پیش‌نویس ویرایش دارد. عکس‌ها فقط در پیش‌نویس ذخیره می‌شوند.{" "}
          <a href={"/properties/" + stay.id + "/edit?draft=" + p.id}>ادامه ویرایش و ارسال</a>
        </div>
      )}
      {blocked && (
        <div role="alert">
          {stale
            ? "آگهی از زمان ثبت پیش‌نویس تغییر کرده است. پیش‌نویس را در اقامتگاه‌های من بررسی کنید."
            : "برای ارسال گالری، حساب میزبانی باید فعال باشد."}
        </div>
      )}
      <fieldset disabled={busy || saving || blocked}>
        <GalleryEditor
          key={tick}
          value={album}
          disabled={busy || saving || blocked}
          lock={lock}
          onChange={change}
        />
      </fieldset>
      {!draft && (
        <div className="og-info">
          پس از ارسال، آگهی تا تأیید مدیر در جست‌وجو نمایش داده نمی‌شود. رزروهای قبلی محفوظ‌اند.
        </div>
      )}
      {error && (
        <div role="alert">
          {error} <a href={path + stay.id}>دریافت نسخه جاری</a>
        </div>
      )}
      <label className="og-check">
        <input
          type="checkbox"
          name="confirm"
          required
          disabled={blocked || busy || saving || !changed || !album.photos.length}
          checked={ok}
          onChange={(e) => check(e.target.checked)}
        />
        تغییرات و مجوز انتشار عکس‌های این اقامتگاه را تأیید می‌کنم.
      </label>
      <footer>
        <button
          type="submit"
          className="primary"
          disabled={!ok || !changed || !album.photos.length || busy || saving || blocked}
        >
          <Save />
          {saving ? "در حال ذخیره…" : draft ? "ذخیره در پیش‌نویس" : "ذخیره و ارسال برای بررسی"}
        </button>
        <button
          type="button"
          disabled={!changed || busy || saving}
          onClick={() => {
            change(base);
            refresh(tick + 1);
          }}
        >
          <RotateCcw />
          لغو تغییرات
        </button>
      </footer>
    </form>
  );
}
