"use client";
import { useState } from "react";
import { Clock, Layers, Moon, ShieldCheck, Search, X } from "lucide-react";
import { fa, type Amenity, type HouseRules } from "../../../../../Shared/stays";
import { Amenities, groups } from "../../../../../Web/Amenities";
import { keys, policies } from "../../../../../Web/HouseRules";
import "./editor.css";

const clean = (s: string) => s.replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/[\s‌]/g, "").toLowerCase();
export function AmenitiesEditor({
  items,
  selected,
  change,
}: {
  items?: Amenity[] | null;
  selected: string[];
  change: (ids: string[]) => void;
}) {
  const all = items ?? [];
  const [query, search] = useState(""),
    [category, filter] = useState(""),
    [only, toggle] = useState(false);
  const chosen = new Set(selected),
    active = all.filter((x) => chosen.has(x.id));
  const matches = all.filter(
    (x) =>
      (!category || x.category === category) &&
      (!only || chosen.has(x.id)) &&
      clean(x.name + " " + groups[x.category]).includes(clean(query)),
  );
  const unavailable = selected.length - active.length;
  return (
    <section className="he stack">
      <div className="he-row">
        <h3>
          <Layers /> انتخاب امکانات
        </h3>
        <b>
          {fa(active.length)} از {fa(all.length)} مورد
        </b>
      </div>
      <div className="he-filters">
        <label>
          <Search />
          <input
            type="search"
            aria-label="جست‌وجوی امکانات"
            placeholder="جست‌وجوی امکانات…"
            value={query}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select aria-label="گروه امکانات" value={category} onChange={(e) => filter(e.target.value)}>
          <option value="">همه گروه‌ها</option>
          {Object.entries(groups)
            .filter(([key]) => all.some((x) => x.category === key))
            .map(([key, title]) => (
              <option key={key} value={key}>
                {title}
              </option>
            ))}
        </select>
        <button type="button" aria-pressed={only} onClick={() => toggle(!only)}>
          فقط انتخاب‌شده‌ها
        </button>
      </div>
      {unavailable > 0 && (
        <div role="alert">
          {fa(unavailable)} مورد از امکانات قبلی غیرفعال است.{" "}
          <button type="button" onClick={() => change(active.map((x) => x.id))}>
            حذف موارد غیرفعال
          </button>
        </div>
      )}
      {matches.length ? (
        <Amenities items={matches} selected={selected} mode="edit" change={change} />
      ) : (
        <div className="he-empty">
          {!all.length
            ? "هنوز امکاناتی تعریف نشده است."
            : only && !active.length
              ? "هنوز امکانی انتخاب نشده است."
              : "امکانی با این مشخصات پیدا نشد."}{" "}
          {!!all.length && (
            <button
              type="button"
              onClick={() => {
                search("");
                filter("");
                toggle(false);
              }}
            >
              نمایش همه
            </button>
          )}
        </div>
      )}
      {!!active.length && (
        <div className="he-chips">
          {active.map((x) => (
            <button
              type="button"
              key={x.id}
              aria-label={"حذف " + x.name}
              onClick={() => change(selected.filter((id) => id !== x.id))}
            >
              {x.name}
              <X />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
export const defaults: HouseRules = {
  arrival: "14:00",
  departure: "11:00",
  smoking: false,
  pets: false,
  parties: false,
  visitors: null,
  shoesOff: null,
  quietStart: null,
  quietEnd: null,
  rules: "",
};
export function invalidRules(r: HouseRules) {
  if (!r.arrival || !r.departure) return "زمان ورود و خروج را کامل کنید.";
  if (
    (r.quietStart != null || r.quietEnd != null) &&
    (!r.quietStart || !r.quietEnd || r.quietStart === r.quietEnd)
  )
    return "شروع و پایان ساعت سکوت باید مشخص و متفاوت باشند.";
  return "";
}
export function RulesEditor({
  value: r,
  patch,
}: {
  value: HouseRules;
  patch: (part: Partial<HouseRules>) => void;
}) {
  const quiet = r.quietStart != null || r.quietEnd != null;
  return (
    <section className="he stack">
      <h3>
        <ShieldCheck /> قوانین اقامتگاه
      </h3>
      <div className="he-pair">
        {(["arrival", "departure"] as const).map((k, i) => (
          <label key={k}>
            <Clock /> {i ? "خروج تا ساعت" : "ورود از ساعت"}
            <input
              name={k}
              type="time"
              required
              value={r[k]}
              onChange={(e) => patch({ [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <div className="he-decisions">
        {keys.map((k) => (
          <div key={k} role="group" aria-label={policies[k]}>
            <span>{policies[k]}</span>
            <div>
              {([true, false] as const).map((v) => (
                <label key={String(v)}>
                  <input
                    type="radio"
                    name={k}
                    value={String(v)}
                    checked={r[k] === v}
                    onChange={() => patch({ [k]: v })}
                  />
                  {v ? "مجاز" : "ممنوع"}
                </label>
              ))}
              {k === "visitors" && (
                <label>
                  <input
                    type="radio"
                    name={k}
                    value="unset"
                    checked={r[k] == null}
                    onChange={() => patch({ visitors: null })}
                  />
                  تعیین نشده
                </label>
              )}
            </div>
          </div>
        ))}
      </div>
      <label className="he-check">
        <input
          type="checkbox"
          name="shoesOff"
          checked={!!r.shoesOff}
          onChange={(e) => patch({ shoesOff: e.target.checked || null })}
        />
        درآوردن کفش در فضای داخلی الزامی است.
      </label>
      <label className="he-check">
        <input
          type="checkbox"
          name="quiet"
          checked={quiet}
          onChange={(e) =>
            patch(
              e.target.checked
                ? { quietStart: "22:00", quietEnd: "08:00" }
                : { quietStart: null, quietEnd: null },
            )
          }
        />
        <Moon /> تعیین ساعت سکوت
      </label>
      {quiet && (
        <>
          <div className="he-pair">
            {(["quietStart", "quietEnd"] as const).map((k, i) => (
              <label key={k}>
                {i ? "پایان سکوت" : "شروع سکوت"}
                <input
                  type="time"
                  name={k}
                  required
                  value={r[k] ?? ""}
                  onChange={(e) => patch({ [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
          {r.quietStart && r.quietEnd && r.quietEnd < r.quietStart && (
            <small>ساعت سکوت تا روز بعد ادامه دارد.</small>
          )}
        </>
      )}
      <label>
        سایر قوانین
        <textarea
          rows={4}
          maxLength={1000}
          name="rules"
          placeholder="مثلاً استفاده از استخر فقط تا ساعت ۹ شب مجاز است."
          value={r.rules ?? ""}
          onChange={(e) => patch({ rules: e.target.value })}
        />
      </label>
      <small>
        {fa(r.rules?.length ?? 0)} از ۱٬۰۰۰ نویسه · قوانین برای مسافر نمایش داده می‌شوند. اطلاعات شخصی و
        نشانی دقیق را وارد نکنید.
      </small>
      {invalidRules(r) && <div role="alert">{invalidRules(r)}</div>}
    </section>
  );
}
