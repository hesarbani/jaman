import { useEffect, useState } from "react";
import { fa } from "../../../../../Shared/stays";
import { snippet, type TextFields } from "../../../../../Web/Blog";
import { api, editUrl, type Access, type Kind } from "./BlogPanel";
const fold = (v: string) =>
  v
    .trim()
    .toLowerCase()
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\s‌-]+/g, " ");
type Info = {
  title: string;
  kind: Kind;
  slug: string;
  excerpt: string;
  cover: string | null;
  noIndex: boolean;
};
const fields = [
  ["seoTitle", "عنوان سئو", 150],
  ["description", "توضیحات متا", 350],
  ["focus", "عبارت کلیدی کانونی", 100],
  ["canonical", "نشانی اصلی (Canonical)", 500],
  ["socialTitle", "عنوان شبکه‌های اجتماعی", 150],
  ["socialDescription", "توضیحات شبکه‌های اجتماعی", 350],
] as const;
export function Seo({
  info: r,
  text: t,
  update,
  robots,
}: {
  info: Info;
  text: TextFields;
  update: (x: Partial<TextFields>) => void;
  robots: (b: boolean) => void;
}) {
  const [mode, pick] = useState(0);
  const title = t.seoTitle?.trim() || r.title + " | جامان",
    description = snippet(t, r.excerpt);
  const key = fold(t.focus || ""),
    body = fold(t.body),
    words = body ? body.split(" ").length : 0;
  const path = (r.kind === "post" ? "/blog/" : "/pages/") + r.slug;
  const checks: [boolean, string][] = [
    [title.length >= 25 && title.length <= 65, "عنوان بین ۲۵ و ۶۵ نویسه"],
    [description.length >= 90 && description.length <= 165, "توضیحات بین ۹۰ و ۱۶۵ نویسه"],
    [!!key && fold(title).includes(key), "عبارت کلیدی در عنوان"],
    [!!key && fold(description).includes(key), "عبارت کلیدی در توضیحات"],
    [!!key && fold(r.slug).includes(key), "عبارت کلیدی در نامک"],
    [!!key && body.slice(0, 250).includes(key), "عبارت کلیدی در مقدمه"],
    [t.body.split("\n").some((s) => s.trim().startsWith("## ")), "حداقل یک تیتر سطح دو"],
    [!!r.cover && !!t.alt?.trim(), "تصویر شاخص با متن جایگزین"],
    [/\]\(\/(?!\/)/.test(t.body), "پیوند داخلی"],
    [!!t.socialTitle?.trim() && !!t.socialDescription?.trim(), "متن اختصاصی اشتراک‌گذاری"],
  ];
  const passed = checks.filter((x) => x[0]).length;
  return (
    <section className="bc-box" id="seo">
      <div className="bc-flex">
        <h2>سئوی محتوا</h2>
        <span className="bc-pill">
          {fa(passed)} از {fa(checks.length)} پیشنهاد رعایت شده
        </span>
      </div>
      <div className="bc-tools">
        {["نتیجه جست‌وجو", "شبکه‌های اجتماعی", "پیشرفته", "تحلیل متن"].map((label, i) => (
          <button key={i} aria-pressed={i === mode} onClick={() => pick(i)}>
            {label}
          </button>
        ))}
      </div>
      {mode < 2 && (
        <div className="bc-snippet">
          {mode === 1 && r.cover && <img src={"data:image/jpeg;base64," + r.cover} alt={t.alt || ""} />}
          <small>
            جامان · <bdi dir="ltr">{path}</bdi>
          </small>
          <strong>{(mode === 1 && t.socialTitle) || title}</strong>
          <p>
            {(mode === 1 && t.socialDescription) ||
              description ||
              "توضیحات از چکیده یا ابتدای متن گرفته می‌شود."}
          </p>
        </div>
      )}
      {fields.map(
        ([name, label, max], i) =>
          (i < 3 ? 0 : i === 3 ? 2 : 1) === mode && (
            <label key={name}>
              {label}
              <input
                name={name}
                dir={name === "canonical" ? "ltr" : "auto"}
                maxLength={max}
                value={t[name] || ""}
                placeholder={
                  name === "canonical"
                    ? "https://…"
                    : name === "seoTitle"
                      ? title
                      : name === "description"
                        ? "چکیده یا ابتدای نوشته"
                        : ""
                }
                onChange={(e) => update({ [name]: e.target.value })}
              />
              <small>
                {fa(t[name]?.length || 0)} از {fa(max)} نویسه
              </small>
            </label>
          ),
      )}
      {mode === 2 && (
        <>
          <small>اگر نشانی اصلی خالی بماند، نشانی همین صفحه استفاده می‌شود.</small>
          <label className="bc-check">
            <input type="checkbox" checked={r.noIndex} onChange={(e) => robots(e.target.checked)} /> جلوگیری
            از ایندکس این صفحه (noindex)
          </label>
          <label className="bc-check">
            <input
              type="checkbox"
              checked={!!t.noFollow}
              onChange={(e) => update({ noFollow: e.target.checked })}
            />{" "}
            دنبال نکردن پیوندها (nofollow)
          </label>
          <p>
            نوع داده ساختاریافته {r.kind === "post" ? "BlogPosting" : "WebPage"} و مسیر راهنما به‌صورت خودکار
            تولید می‌شود.
          </p>
        </>
      )}
      {mode === 3 && (
        <>
          <b>
            {fa(words)} واژه · {fa(key ? body.split(key).length - 1 : 0)} تکرار عبارت کلیدی
          </b>
          <div className="bc-analysis">
            {checks.map(([ok, label]) => (
              <span key={label} className={ok ? "bc-ok" : "bc-warn"}>
                {ok ? "✓ " : "○ "}
                {label}
              </span>
            ))}
          </div>
          <small>این موارد پیشنهادهای تحریریه هستند. رتبه و نحوهٔ نمایش در موتور جست‌وجو تضمین نمی‌شود.</small>
        </>
      )}
    </section>
  );
}

type Check = Omit<TextFields, "body"> & {
  title: string;
  id: string;
  slug: string;
  kind: Kind;
  revision: number;
  noIndex: boolean;
  hasCover: boolean;
  hasHeading: boolean;
  hasExcerpt: boolean;
  links: string[];
};
export function Audit({ read }: Pick<Access, "read">) {
  const [list, set] = useState<Check[]>(),
    [error, fail] = useState(""),
    [filter, pick] = useState(""),
    [q, search] = useState("");
  useEffect(() => {
    let live = true;
    read<Check[]>(api + "?audit=true").then(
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
  }, []);
  if (!list) return <p>{error || "در حال بررسی نسخه‌های منتشرشده…"}</p>;
  function counts(values: string[]) {
    const result = new Map<string, number>();
    for (const v of values) if (v) result.set(v, (result.get(v) || 0) + 1);
    return result;
  }
  const titles = counts(list.map((x) => fold(x.seoTitle || x.title))),
    descs = counts(list.map((x) => fold(x.description || ""))),
    canon = counts(list.map((x) => x.canonical?.trim() || ""));
  const paths = new Set(list.map((x) => (x.kind === "post" ? "/blog/" : "/pages/") + x.slug));
  const broken = (x: Check) =>
    x.links.filter((path) => {
      try {
        return !paths.has(decodeURIComponent(path));
      } catch {
        return true;
      }
    });
  const rows = list.map((x) => ({
    x,
    broken: broken(x),
    issues: [
      broken(x).length > 0 && "پیوند داخلی نامعتبر",
      (titles.get(fold(x.seoTitle || x.title)) || 0) > 1 && "عنوان تکراری",
      !x.description?.trim()
        ? "بدون توضیحات اختصاصی"
        : (descs.get(fold(x.description)) || 0) > 1 && "توضیحات تکراری",
      (canon.get(x.canonical?.trim() || "") || 0) > 1 && "نشانی اصلی مشترک",
      !x.hasCover ? "فاقد تصویر شاخص" : !x.alt && "فاقد متن جایگزین",
      !x.hasHeading && "بدون تیتر میانی",
      !x.focus && "عبارت کلیدی تعیین نشده",
      !x.socialTitle && "عنوان اجتماعی خودکار",
      x.noFollow && "nofollow",
      x.noIndex && "noindex",
    ].filter(Boolean),
  }));
  const shown = rows.filter(
    ({ x, issues }) => (!filter || issues.includes(filter)) && fold(x.title + " " + x.slug).includes(fold(q)),
  );
  return (
    <>
      <div className="bc-status">
        {[
          ["منتشر شده", list.length],
          ["مجاز به ایندکس", list.filter((x) => !x.noIndex).length],
          ["نیازمند بررسی", rows.filter((x) => x.issues.length).length],
        ].map(([k, v]) => (
          <span key={k}>
            {k} <b>{fa(Number(v))}</b>
          </span>
        ))}
      </div>
      <div className="bc-box">
        <h2>بررسی نسخه‌های عمومی نوشته‌ها و برگه‌ها</h2>
        <small>
          این گزارش وضعیت تنظیمات جامان را بررسی می‌کند. وضعیت واقعی ایندکس در گوگل از این داده‌ها مشخص
          نمی‌شود.
        </small>
        <div className="bc-flex">
          <input
            type="search"
            placeholder="جست‌وجوی عنوان یا نامک"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          <select aria-label="فیلتر سئو" value={filter} onChange={(e) => pick(e.target.value)}>
            <option value="">همه موارد</option>
            {Array.from(new Set(rows.flatMap((r) => r.issues))).map((s) => (
              <option key={String(s)}>{s}</option>
            ))}
          </select>
        </div>
        {shown.map(({ x, issues, broken }) => (
          <a className="bc-item" key={x.id} href={editUrl(x.kind, x.id) + "#seo"}>
            <div>
              <b>{x.title}</b>
              <small>
                نسخه عمومی {fa(x.revision)} · {x.kind === "post" ? "مقاله" : "برگه"}
              </small>
            </div>
            <div>
              {issues.length ? issues.join("، ") : "بدون هشدار"}
              {broken.map((p) => (
                <small dir="ltr" key={p}>
                  {p}
                </small>
              ))}
            </div>
            <span>ویرایش سئو ←</span>
          </a>
        ))}
        {!shown.length && <p>مطلبی با این مشخصات پیدا نشد.</p>}
      </div>
    </>
  );
}
