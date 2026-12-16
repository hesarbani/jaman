import { useEffect, useState } from "react";
import { Check, GitCompareArrows, X } from "lucide-react";
import { fa, type Stay, type Workspace } from "../../../../Shared/stays";
import "./compare.css";

export const limit = 4;
export function useComparison(data: Workspace, link: URLSearchParams) {
  const key = "jaman.compare.v1." + data.me.id;
  const [ids, set] = useState<string[]>(() => {
    let initial: unknown = link.getAll("item");
    if (!link.has("item")) {
      try {
        initial = JSON.parse(sessionStorage.getItem(key) || "[]");
      } catch {
        initial = [];
      }
    }
    if (!Array.isArray(initial)) return [];
    const valid = new Set(data.stays.map((s) => s.id));
    return Array.from(
      new Set(initial.filter((id): id is string => typeof id === "string" && valid.has(id))),
    ).slice(0, limit);
  });
  const selected = ids.flatMap((id) => data.stays.find((s) => s.id === id) ?? []);
  const [notice, warn] = useState("");
  const signature = JSON.stringify(selected.map((s) => s.id));
  useEffect(() => {
    try {
      sessionStorage.setItem(key, signature);
    } catch {
      warn("ذخیره انتخاب‌ها در این مرورگر ممکن نیست.");
    }
  }, [key, signature]);
  function toggle(s: Stay) {
    const current = selected.map((x) => x.id);
    if (current.includes(s.id)) set(current.filter((id) => id !== s.id));
    else if (current.length < limit) set([...current, s.id]);
  }
  function button(s: Stay) {
    const picked = selected.some((x) => x.id === s.id),
      full = !picked && selected.length === limit;
    return (
      <button
        type="button"
        className="cmp-toggle"
        aria-pressed={picked}
        disabled={full}
        aria-label={(picked ? "حذف از مقایسه " : "افزودن به مقایسه ") + s.title}
        title={full ? "برای انتخاب مورد جدید ابتدا یک اقامتگاه را حذف کنید" : undefined}
        onClick={() => toggle(s)}
      >
        {picked ? <Check /> : <GitCompareArrows />}
        {picked ? "در مقایسه" : "مقایسه"}
      </button>
    );
  }
  return { selected, button, toggle, notice, clear: () => set([]) };
}
export type Selection = ReturnType<typeof useComparison>;
export function Tray({ selection, href }: { selection: Selection; href: string }) {
  const { selected, toggle, clear, notice } = selection;
  if (!selected.length) return null;
  return (
    <aside className="cmp-dock" aria-label="انتخاب‌های مقایسه">
      <div className="cmp-bar">
        <div>
          <strong aria-live="polite">
            {fa(selected.length)} از {fa(limit)} اقامتگاه
          </strong>
          <small>
            {notice ||
              (selected.length === 1
                ? "یک مورد دیگر انتخاب کنید"
                : selected.length === limit
                  ? "ظرفیت مقایسه تکمیل شد"
                  : "آماده مقایسه")}
          </small>
        </div>
        <div className="cmp-chips">
          {selected.map((s) => (
            <button key={s.id} aria-label={"حذف " + s.title} onClick={() => toggle(s)}>
              <span>{s.title}</span>
              <X />
            </button>
          ))}
        </div>
        <button onClick={clear}>پاک کردن</button>
        <a className="primary" href={href}>
          <GitCompareArrows />
          مقایسه
        </a>
      </div>
    </aside>
  );
}
