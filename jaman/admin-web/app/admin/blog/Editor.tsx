import { useEffect, useRef, useState } from "react";
import { Eye, Save, History, Send, ImagePlus } from "lucide-react";
import { BlogBody, dateOf, type TextFields } from "../../../../../Web/Blog";
import { jpeg } from "../../../../../Web/SupportImage";
import { fa } from "../../../../../Shared/stays";
import {
  api,
  branch,
  editUrl,
  ordered,
  slugify,
  state,
  type Access,
  type Data,
  type Kind,
} from "./BlogPanel";
import { Seo } from "./Seo";

const tools = [
  ["تیتر ۲", "## ", ""],
  ["تیتر ۳", "### ", ""],
  ["پررنگ", "**", "**"],
  ["تأکید", "_", "_"],
  ["فهرست", "- ", ""],
  ["شماره‌دار", "1. ", ""],
  ["نقل قول", "> ", ""],
  ["پیوند", "[", "](/search)"],
  ["جداکننده", "---", ""],
];
export default function Editor({
  data,
  kind,
  id,
  version,
  manage,
  publish,
  read,
}: Access & { data: Data; kind: Kind; id: string | null; version: number }) {
  const head = id ? data.rows[0] : undefined,
    row = version ? data.rows.find((x) => x.revision === version) : head;
  const original = data.selected,
    old = !!head && head.revision !== row?.revision;
  const [info, set] = useState({
    title: row?.title || "",
    slug: row?.slug || "",
    categoryId: row?.categoryId || "",
    author: row?.author || "",
    kind,
    excerpt: original?.excerpt || "",
    tags: original?.tags || "",
    cover: original?.cover || null,
    noIndex: row?.noIndex || false,
  });
  const [text, update] = useState<TextFields>(original?.content || { body: "" });
  const [schedule, time] = useState(""),
    [preview, show] = useState(false),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [reason, explain] = useState("");
  const changed = useRef(false),
    body = useRef<HTMLTextAreaElement>(null),
    [key] = useState(() => id || crypto.randomUUID());
  const slug = info.slug || slugify(info.title),
    editing = manage && !old;
  const patch = (v: Partial<typeof info>) => {
    changed.current = true;
    set((prev) => ({ ...prev, ...v }));
  };
  const write = (v: Partial<TextFields>) => {
    changed.current = true;
    update((prev) => ({ ...prev, ...v }));
  };
  useEffect(() => {
    function guard(e: BeforeUnloadEvent) {
      if (changed.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    if (location.hash === "#seo") document.getElementById("seo")?.scrollIntoView();
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, []);
  function format(pre: string, post: string) {
    const el = body.current;
    if (!el) return;
    const start = el.selectionStart,
      end = el.selectionEnd;
    const prefix = !post && start && text.body[start - 1] !== "\n" ? "\n" + pre : pre;
    const sample = text.body.slice(start, end) || (pre === "---" ? "" : "متن");
    write({ body: text.body.slice(0, start) + prefix + sample + post + text.body.slice(end) });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length + sample.length);
    });
  }
  async function image(file?: File) {
    if (!file) return;
    lock(true);
    fail("");
    try {
      patch({ cover: await jpeg(file) });
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  async function save(action: string) {
    fail("");
    if (reason.trim().length < 3) return fail("دلیل تغییر را با حداقل سه نویسه وارد کنید.");
    const saving = action === "draft" || (action === "publish" && manage);
    if (saving && (!info.title.trim() || !slug)) return fail("عنوان و نامک را وارد کنید.");
    if (saving && info.cover && !text.alt?.trim()) return fail("متن جایگزین تصویر شاخص را بنویسید.");
    if (action === "publish" && (!text.body.trim() || (kind === "post" && !info.categoryId)))
      return fail("متن و دستهٔ مقاله را کامل کنید.");
    if (action === "publish" && schedule && !(Date.parse(schedule + ":00+03:30") > Date.now()))
      return fail("زمان انتشار باید در آینده باشد.");
    const msg =
      action === "publish"
        ? schedule
          ? "انتشار زمان‌بندی شود؟"
          : "این نسخه روی سایت منتشر شود؟"
        : action === "trash"
          ? "محتوا از سایت خارج و به زباله‌دان منتقل شود؟"
          : action === "restore"
            ? "این نسخه به شکل پیش‌نویس تازه بازیابی شود؟"
            : "پیش‌نویس ذخیره شود؟";
    if (!window.confirm(msg)) return;
    lock(true);
    try {
      await read(
        api,
        {
          ...(saving ? { ...info, slug, categoryId: info.categoryId || null, content: text } : {}),
          action,
          id: key,
          revision: head?.revision || 0,
          reason,
          source: row?.revision,
          publishUtc:
            action === "publish" && schedule ? new Date(schedule + ":00+03:30").toISOString() : null,
        },
        "PUT",
      );
      changed.current = false;
      location.assign(editUrl(kind, key));
    } catch (e) {
      fail((e as Error).message);
      lock(false);
    }
  }
  return (
    <div className="bc-editor">
      <div className="bc-stack">
        <section className="bc-box">
          <div className="bc-flex">
            <button aria-pressed={!preview} onClick={() => show(false)}>
              ویرایشگر
            </button>
            <button aria-pressed={preview} onClick={() => show(true)}>
              <Eye /> پیش‌نمایش
            </button>
          </div>
          {preview ? (
            <article>
              <h1>{info.title}</h1>
              <p>{info.excerpt}</p>
              {info.cover && <img src={"data:image/jpeg;base64," + info.cover} alt={text.alt || ""} />}
              <BlogBody body={text.body} />
            </article>
          ) : (
            <fieldset disabled={!editing || busy}>
              <input
                name="title"
                className="bc-title"
                maxLength={180}
                placeholder="عنوان را وارد کنید"
                aria-label="عنوان"
                value={info.title}
                onChange={(e) => patch({ title: e.target.value })}
              />
              <label>
                نامک
                <input
                  name="slug"
                  disabled={head?.locked}
                  maxLength={120}
                  value={info.slug}
                  placeholder={slugify(info.title)}
                  onChange={(e) => patch({ slug: e.target.value.toLowerCase() })}
                />
              </label>
              <small dir="ltr">
                {kind === "post" ? "/blog/" : "/pages/"}
                {slug}
              </small>
              <div className="bc-tools">
                {tools.map(([label, pre, post]) => (
                  <button key={label} onClick={() => format(pre, post)}>
                    {label}
                  </button>
                ))}
              </div>
              <textarea
                name="body"
                ref={body}
                rows={13}
                maxLength={60000}
                aria-label="متن محتوا"
                placeholder="نوشتن را شروع کنید…"
                value={text.body}
                onChange={(e) => write({ body: e.target.value })}
              />
              <small>
                {fa(text.body.trim() ? text.body.trim().split(/\s+/).length : 0)} واژه · هر سطر یک بند است.
                مقصد پیوند را در پرانتز بنویسید.
              </small>
              <label>
                چکیده
                <textarea
                  name="excerpt"
                  value={info.excerpt}
                  rows={3}
                  maxLength={500}
                  onChange={(e) => patch({ excerpt: e.target.value })}
                />
              </label>
            </fieldset>
          )}
        </section>
        <fieldset disabled={!editing || busy}>
          <Seo info={{ ...info, slug }} text={text} update={write} robots={(noIndex) => patch({ noIndex })} />
        </fieldset>
      </div>
      <div className="bc-stack">
        <section className="bc-box">
          <h2>
            <Send /> انتشار
          </h2>
          <span className="bc-pill">{row ? state(row, data.now) : "ذخیره نشده"}</span>
          {head && (
            <small>
              نسخه {fa(row!.revision)} · {dateOf(row!.atUtc)} {head.hasLive && " · دارای نسخه روی سایت"}
            </small>
          )}
          {head && <small dir="ltr">{head.id}</small>}
          {old && <a href={editUrl(kind, id!)}>بازگشت به آخرین نسخه</a>}
          {publish && !old && (
            <label>
              زمان انتشار به وقت تهران
              <input type="datetime-local" value={schedule} onChange={(e) => time(e.target.value)} />
              <small>خالی بگذارید تا فوراً منتشر شود.</small>
            </label>
          )}
          <label>
            دلیل تغییر
            <input name="reason" maxLength={500} value={reason} onChange={(e) => explain(e.target.value)} />
          </label>
          {error && (
            <p className="bc-error" role="alert">
              {error}
            </p>
          )}
          {editing && (
            <button disabled={busy} onClick={() => save("draft")}>
              <Save /> ذخیره پیش‌نویس
            </button>
          )}
          {publish && !old && (manage || (head && head.action !== "trash")) && (
            <button disabled={busy} className="bc-primary" onClick={() => save("publish")}>
              {schedule ? "زمان‌بندی انتشار" : "انتشار"}
            </button>
          )}
          {manage && head && (old || row?.action === "trash") && (
            <button disabled={busy} onClick={() => save("restore")}>
              بازیابی به پیش‌نویس
            </button>
          )}
          {publish && head && !old && head.action !== "trash" && (
            <button disabled={busy} className="bc-danger" onClick={() => save("trash")}>
              انتقال به زباله‌دان
            </button>
          )}
        </section>
        <fieldset disabled={!editing || busy} className="bc-box">
          <h2>مشخصات {kind === "post" ? "مقاله" : "برگه"}</h2>
          <label>
            نام نمایشی نویسنده
            <input
              name="author"
              maxLength={100}
              value={info.author}
              onChange={(e) => patch({ author: e.target.value })}
            />
          </label>
          {kind === "post" && (
            <>
              <label>
                دسته‌بندی
                <select
                  name="category"
                  value={info.categoryId}
                  onChange={(e) => patch({ categoryId: e.target.value })}
                >
                  <option value="">انتخاب دسته</option>
                  {ordered(data.categories).map((c) => (
                    <option key={c.id} value={c.id}>
                      {branch(data.categories, c.id)}
                    </option>
                  ))}
                </select>
              </label>
              <a href="/admin/blog/categories" target="_blank" rel="noopener">
                مدیریت دسته‌ها ↗
              </a>
            </>
          )}
          <label>
            برچسب‌ها
            <input
              name="tags"
              maxLength={500}
              placeholder="جداشده با ویرگول"
              value={info.tags}
              onChange={(e) => patch({ tags: e.target.value })}
            />
          </label>
        </fieldset>
        <fieldset disabled={!editing || busy} className="bc-box">
          <h2>
            <ImagePlus /> تصویر شاخص
          </h2>
          <input
            aria-label="انتخاب تصویر شاخص"
            type="file"
            accept="image/jpeg,image/png"
            onChange={(e) => image(e.target.files?.[0])}
          />
          {info.cover && (
            <>
              <img src={"data:image/jpeg;base64," + info.cover} alt={text.alt || ""} />
              <label>
                متن جایگزین
                <input
                  name="alt"
                  value={text.alt || ""}
                  maxLength={200}
                  onChange={(e) => write({ alt: e.target.value })}
                />
              </label>
              <button onClick={() => patch({ cover: null })}>حذف تصویر</button>
            </>
          )}
        </fieldset>
        {id && (
          <section className="bc-box">
            <h2>
              <History /> بازبینی‌ها
            </h2>
            {data.rows.map((r) => (
              <a key={r.revision} className="bc-version" href={editUrl(kind, id) + "&version=" + r.revision}>
                نسخه {fa(r.revision)} · {dateOf(r.atUtc)}
                <small>
                  {r.actorId} · {r.reason}
                </small>
              </a>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
