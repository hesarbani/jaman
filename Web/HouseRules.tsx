import type { HouseRules } from "../Shared/stays";
import { Clock, ShieldCheck, Moon } from "lucide-react";
import "./house-rules.css";

export const policies = {
  pets: "ورود حیوان خانگی",
  smoking: "استعمال دخانیات",
  parties: "برگزاری مهمانی",
  visitors: "پذیرش مهمان روزانه",
} as const;
export type PermissionKey = keyof typeof policies;
export const keys = Object.keys(policies) as PermissionKey[];
export function describeRules(r: HouseRules) {
  return [
    "ورود " + r.arrival,
    "خروج " + r.departure,
    ...keys.filter((k) => r[k] != null).map((k) => policies[k] + (r[k] ? " مجاز" : " ممنوع")),
    r.shoesOff ? "درآوردن کفش الزامی است" : "",
    r.quietStart ? "سکوت از " + r.quietStart + " تا " + r.quietEnd : "",
    r.rules,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function RulesPreview({ rules: r }: { rules?: HouseRules | null }) {
  if (!r) return null;
  return (
    <section className="house-view" dir="rtl">
      <h3>
        <ShieldCheck size={18} /> قوانین اقامتگاه
      </h3>
      <div>
        <Clock size={16} /> ورود از <bdi>{r.arrival}</bdi> · خروج تا <bdi>{r.departure}</bdi>
      </div>
      {r.quietStart && r.quietEnd && (
        <div>
          <Moon size={16} /> ساعت سکوت از <bdi>{r.quietStart}</bdi> تا <bdi>{r.quietEnd}</bdi>
          {r.quietEnd < r.quietStart ? " روز بعد" : ""}
        </div>
      )}
      <ul>
        {keys.map(
          (k) =>
            r[k] != null && (
              <li key={k}>
                {policies[k]}
                <b className={r[k] ? "allow" : "deny"}>{r[k] ? "مجاز" : "ممنوع"}</b>
              </li>
            ),
        )}
        {r.shoesOff!=null && <li>درآوردن کفش در فضای داخلی<b>{r.shoesOff?"الزامی":"اختیاری"}</b></li>}
      </ul>
      {r.rules && <p>{r.rules}</p>}
    </section>
  );
}
