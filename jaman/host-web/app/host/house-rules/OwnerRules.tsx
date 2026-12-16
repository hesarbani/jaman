"use client";
import { useEffect, useRef, useState } from "react";
import { House, Eye, Save, RotateCcw } from "lucide-react";
import { Badge, type Props } from "../../../../../Web/ui";
import { AmenityIcon } from "../../../../../Web/Amenities";
import { RulesPreview } from "../../../../../Web/HouseRules";
import { fa, type HouseRules, type Stay } from "../../../../../Shared/stays";
import { AmenitiesEditor, RulesEditor, defaults, invalidRules } from "./Editors";
const api = "host/house-rules",
  path = "/host/house-rules?stayId=";
type Panel = Pick<Props, "data" | "read">;
type Selection = {
  stayId: string;
  version: string;
  planId?: string;
  revision: number;
  draft: boolean;
  eligible: boolean;
  amenityIds: string[];
  rules?: HouseRules | null;
};
export default function OwnerRules({ data, read }: Panel) {
  const id = new URLSearchParams(location.search).get("stayId");
  const stay = id ? data.stays.find((s) => s.id === id) : data.stays[0];
  if (!stay)
    return (
      <section className="panel stack">
        <p>
          {id
            ? "این اقامتگاه در فهرست شما نیست."
            : "برای انتخاب امکانات و قوانین، ابتدا اقامتگاه خود را ثبت کنید."}
        </p>
        <a className="link" href={id ? "/properties" : "/properties/new"}>
          {id ? "اقامتگاه‌های من" : "ثبت اقامتگاه جدید"}
        </a>
      </section>
    );
  return (
    <div dir="rtl" className="hr stack">
      <section className="panel hr-bar">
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
        <a href={"/properties/" + stay.id + "/edit"}>ویرایش کامل اقامتگاه</a>
      </section>
      {stay.status === "rejected" && stay.reason && <p role="alert">دلیل رد آگهی ‌ {stay.reason}</p>}
      <Load key={stay.id} data={data} read={read} stay={stay} />
    </div>
  );
}
function Load({ data, stay, read }: Panel & { stay: Stay }) {
  const reader = useRef(read);
  const [s, set] = useState<Selection>(),
    [error, fail] = useState(""),
    [tick, refresh] = useState(0);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let live = true;
    fail("");
    reader.current<Selection>(api + "?stayId=" + stay.id).then(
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
  }, [stay.id, tick]);
  if (error)
    return (
      <div role="alert">
        {error}{" "}
        <button type="button" onClick={() => refresh(tick + 1)}>
          تلاش مجدد
        </button>{" "}
        <a href="/properties">اقامتگاه‌های من</a>
      </div>
    );
  if (!s) return <div className="panel">در حال دریافت اطلاعات…</div>;
  return <Editor data={data} read={read} s={s} />;
}
function Editor({ s, data, read }: Panel & { s: Selection }) {
  const initial = { ...defaults, ...s.rules, rules: s.rules?.rules ?? "" };
  const [ids, select] = useState(s.amenityIds),
    [rules, set] = useState(initial),
    [ok, confirm] = useState(false),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  const changed =
    ids.length !== s.amenityIds.length ||
    ids.some((x) => !s.amenityIds.includes(x)) ||
    JSON.stringify(rules) !== JSON.stringify(initial);
  const items = (data.amenities ?? []).filter((x) => ids.includes(x.id));
  const invalid = !!invalidRules(rules) || items.length !== ids.length;
  const disabled = busy || (!s.draft && !s.eligible);
  const saved = new URLSearchParams(location.search).get("saved") === s.version + "." + s.revision;
  useEffect(() => {
    if (!changed || busy) return;
    function guard(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [changed, busy]);
  function reset() {
    fail("");
    confirm(false);
  }
  return (
    <form
      className="hr-grid"
      onSubmit={async (e) => {
        e.preventDefault();
        if (disabled || invalid || !ok || (!changed && s.rules)) return;
        lock(true);
        fail("");
        try {
          const result = await read<{ version: string; revision: number }>(
            api,
            {
              stayId: s.stayId,
              version: s.version,
              revision: s.revision,
              planId: s.planId,
              amenityIds: ids,
              rules,
              confirm: ok,
            },
            "PUT",
          );
          location.replace(path + s.stayId + "&saved=" + result.version + "." + result.revision);
        } catch (e) {
          fail((e as Error).message);
          lock(false);
        }
      }}
    >
      <fieldset className="stack hr-edit" disabled={disabled}>
        {saved && !changed && (
          <div role="status">
            {s.draft
              ? "امکانات و قوانین در پیش‌نویس ذخیره شدند."
              : "امکانات و قوانین برای بررسی ارسال شدند."}
          </div>
        )}
        {s.draft && (
          <div className="hr-note">
            این اقامتگاه پیش‌نویس دارد. تغییرات در همان پیش‌نویس ذخیره می‌شوند.{" "}
            <a href={"/properties/" + s.stayId + "/edit?draft=" + s.planId}>ادامه ویرایش و ارسال</a>
          </div>
        )}
        {!s.draft && !s.eligible && (
          <div role="alert">
            ابتدا وضعیت حساب میزبانی را بررسی کنید. <a href="/host/verification">احراز هویت</a>
          </div>
        )}
        <div className="panel">
          <AmenitiesEditor
            items={data.amenities}
            selected={ids}
            change={(list) => {
              reset();
              select(list);
            }}
          />
        </div>
        <div className="panel">
          <RulesEditor
            value={rules}
            patch={(p) => {
              reset();
              set({ ...rules, ...p });
            }}
          />
        </div>
      </fieldset>
      <div className="stack">
        <section className="panel stack hr-preview">
          <h3>
            <Eye /> پیش‌نمایش مسافر
          </h3>
          <b>امکانات انتخابی ‌ ({fa(items.length)})</b>
          <div className="he-chips">
            {items.length ? (
              items.map((x) => (
                <span key={x.id}>
                  <AmenityIcon icon={x.icon} />
                  {x.name}
                </span>
              ))
            ) : (
              <small>امکانی انتخاب نشده است.</small>
            )}
          </div>
          <RulesPreview rules={rules} />
        </section>
        <section className="panel stack">
          {!s.draft && (
            <small>با ارسال، نمایش عمومی آگهی تا تأیید مدیر متوقف می‌شود. رزروهای قبلی محفوظ‌اند.</small>
          )}
          <label className="he-check">
            <input
              name="confirm"
              type="checkbox"
              required
              disabled={disabled || invalid || (!changed && !!s.rules)}
              checked={ok}
              onChange={(e) => confirm(e.target.checked)}
            />
            امکانات و قوانین این اقامتگاه را تأیید می‌کنم.
          </label>
          {error && (
            <div role="alert">
              {error} <a href={path + s.stayId}>دریافت نسخه جاری</a>
            </div>
          )}
          <button type="submit" className="primary" disabled={!ok || disabled || invalid}>
            <Save />
            {busy ? "در حال ذخیره…" : s.draft ? "ذخیره در پیش‌نویس" : "ذخیره و ارسال برای بررسی"}
          </button>
          <button
            type="button"
            disabled={!changed || busy}
            onClick={() => {
              reset();
              set(initial);
              select(s.amenityIds);
            }}
          >
            <RotateCcw />
            لغو تغییرات
          </button>
        </section>
      </div>
    </form>
  );
}
