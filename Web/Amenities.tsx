import {
  Check,
  Wifi,
  Car,
  CookingPot,
  Trees,
  Waves,
  Tv,
  Refrigerator,
  Snowflake,
  Flame,
  WashingMachine,
  ShowerHead,
  Accessibility,
  FireExtinguisher,
  BriefcaseMedical,
  BedDouble,
  Gamepad2,
  Coffee,
  ArrowUpDown,
} from "lucide-react";
import type { Amenity } from "../Shared/stays";
import "./amenities.css";

export const groups: Record<string, string> = {
  general: "رفاهی",
  kitchen: "آشپزخانه",
  climate: "سرمایش و گرمایش",
  outdoor: "فضای باز",
  entertainment: "سرگرمی",
  safety: "ایمنی",
  access: "دسترسی",
  bath: "حمام و شست‌وشو",
};
export const symbols: Record<string, [typeof Check, string]> = {
  check: [Check, "عمومی"],
  wifi: [Wifi, "اینترنت"],
  car: [Car, "پارکینگ"],
  kitchen: [CookingPot, "آشپزی"],
  tree: [Trees, "فضای سبز"],
  pool: [Waves, "استخر"],
  tv: [Tv, "تلویزیون"],
  fridge: [Refrigerator, "یخچال"],
  snow: [Snowflake, "سرمایش"],
  heat: [Flame, "گرمایش"],
  washer: [WashingMachine, "شست‌وشو"],
  shower: [ShowerHead, "دوش"],
  access: [Accessibility, "دسترسی"],
  fire: [FireExtinguisher, "کپسول آتش نشانی"],
  medical: [BriefcaseMedical, "کمک‌های اولیه"],
  bed: [BedDouble, "تختخواب"],
  game: [Gamepad2, "بازی"],
  coffee: [Coffee, "نوشیدنی"],
  lift: [ArrowUpDown, "آسانسور"],
};
export function AmenityIcon({ icon }: { icon?: string | null }) {
  const Icon = symbols[icon || ""]?.[0] || Check;
  return <Icon aria-hidden size={18} />;
}

export function Amenities({
  items,
  selected = [],
  mode = "view",
  change,
}: {
  items?: Amenity[] | null;
  selected?: string[];
  mode?: "view" | "edit" | "filter";
  change?: (values: string[]) => void;
}) {
  const visible = (items || []).filter((x) => mode !== "view" || selected.includes(x.id));
  if (!visible.length) return mode === "view" ? <p>امکاناتی ثبت نشده است.</p> : null;
  return (
    <fieldset className="amenity-choices">
      <legend>امکانات اقامتگاه</legend>
      {mode === "filter" && (
        <small>فقط اقامتگاه‌هایی که همهٔ امکانات انتخابی را دارند نمایش داده می‌شوند.</small>
      )}
      {Object.entries(groups).map(([key, title]) => {
        const values = visible.filter((x) => x.category === key);
        return values.length ? (
          <div key={key}>
            <strong>{title}</strong>
            <div>
              {values.map((x) =>
                mode === "view" ? (
                  <span key={x.id}>
                    <AmenityIcon icon={x.icon} />
                    {x.name}
                  </span>
                ) : (
                  <label key={x.id}>
                    <input
                      type="checkbox"
                      name="amenityIds"
                      value={x.id}
                      {...(change
                        ? {
                            checked: selected.includes(x.id),
                            onChange: () =>
                              change(
                                selected.includes(x.id)
                                  ? selected.filter((v) => v !== x.id)
                                  : [...selected, x.id],
                              ),
                          }
                        : { defaultChecked: selected.includes(x.id) })}
                    />
                    <AmenityIcon icon={x.icon} />
                    {x.name}
                  </label>
                ),
              )}
            </div>
          </div>
        ) : null;
      })}
    </fieldset>
  );
}
