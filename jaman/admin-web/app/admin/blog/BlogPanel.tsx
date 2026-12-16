"use client";
import {ListSearch} from "../../../../../Web/ListFilters";
import {matchesList} from "../../../../../Shared/stays";
import { useEffect, useState } from "react";
import { BookOpen, Files, FolderTree, Search, Plus, ChevronLeft } from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { ancestors, dateOf, type Category, type Summary, type TextFields } from "../../../../../Web/Blog";
import { fa } from "../../../../../Shared/stays";
import Editor from "./Editor";
import { Audit } from "./Seo";
import "./blog.css";

export type Row = Omit<Summary, "hasCover" | "tags" | "excerpt"> & {
  actorId: string;
  action: string;
  atUtc: string;
  revision: number;
  reason: string;
  locked: boolean;
  isLive: boolean;
  hasLive: boolean;
};
export type Data = {
  categories: Category[];
  rows: Row[];
  now: string;
  selected?: { content: TextFields; tags: string; excerpt: string; cover: string | null };
};
export type Kind = "post" | "page";
export const base = (kind: Kind) => (kind === "post" ? "/admin/blog" : "/admin/pages");
export const editUrl = (kind: Kind, id?: string) => base(kind) + "/editor" + (id ? "?id=" + id : "");
export const slugify = (v: string) =>
  v
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9آ-غف-يپچژکگی۰-۹]+/g, "-")
    .slice(0, 120)
    .replace(/^-|-$/g, "");
export const branch = (cats: Category[], id: string | null) =>
  ancestors(cats, id)
    .map((c) => c.name)
    .join(" / ");
export const ordered = (cats: Category[]) =>
  [...cats].sort((a, b) => branch(cats, a.id).localeCompare(branch(cats, b.id), "fa"));
export const state = (r: Row, now: string) =>
  r.action === "trash"
    ? "زباله‌دان"
    : r.isLive
      ? "منتشر شده"
      : r.action === "publish" && r.publishUtc > now
        ? "زمان‌بندی شده"
        : "پیش‌نویس";
export const api = "admin/blog";
export type Access = { manage: boolean; publish: boolean; read: Props["read"] };

export default function BlogPanel({
  data,
  read,
  kind,
  view,
}: Pick<Props, "data" | "read"> & { kind: Kind; view: string }) {
  const params = new URLSearchParams(location.search),
    id = view === "editor" ? params.get("id") : null,
    version = id ? Number(params.get("version")) : 0;
  const [result, set] = useState<Data>(),
    [error, fail] = useState(""),
    [tick, refresh] = useState(0);
  const access = {
    read,
    manage: !!data.me.permissions?.includes("content.manage"),
    publish: !!data.me.permissions?.includes("content.publish"),
  };
  const title =
    view === "seo"
      ? "گزارش سئوی سایت"
      : view === "categories"
        ? "دسته‌بندی نوشته‌ها"
        : kind === "page"
          ? "برگه‌های سایت"
          : "نوشته‌های وبلاگ";
  const tab = view === "seo" ? 3 : view === "categories" ? 1 : kind === "post" ? 0 : 2;
  useEffect(() => {
    if (view === "seo") return;
    let live = true;
    read<Data>(
      api + (id ? "?id=" + encodeURIComponent(id) + (version ? "&version=" + version : "") : ""),
    ).then(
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
  }, [tick, id, version, view]);
  const links = [
    ["/admin/blog", "نوشته‌ها", BookOpen],
    ["/admin/blog/categories", "دسته‌ها", FolderTree],
    ["/admin/pages", "برگه‌ها", Files],
    ["/admin/blog/seo", "ابزارهای سئو", Search],
  ] as const;
  return (
    <div className="bc">
      <nav>
        {links.map(([href, t, I], i) => (
          <a key={href} href={href} aria-current={tab === i ? "page" : undefined}>
            <I />
            {t}
          </a>
        ))}
      </nav>
      <div className="bc-flex">
        <div>
          <small>مدیریت محتوای سایت / {title}</small>
          <h1>
            {view === "editor" ? (id ? "ویرایش " : "افزودن ") + (kind === "page" ? "برگه" : "نوشته") : title}
          </h1>
        </div>
        {view === "list" && access.manage && (
          <a className="bc-primary" href={editUrl(kind)}>
            <Plus /> افزودن {kind === "post" ? "نوشته" : "برگه"}
          </a>
        )}
      </div>
      {view === "seo" ? (
        <Audit read={read} />
      ) : error ? (
        <div className="bc-error" role="alert">
          {error}
          <button
            onClick={() => {
              fail("");
              refresh(tick + 1);
            }}
          >
            تلاش دوباره
          </button>
        </div>
      ) : !result ? (
        <p>در حال دریافت محتوا…</p>
      ) : view === "categories" ? (
        <Categories cats={result.categories} access={access} />
      ) : view === "editor" ? (
        id && result.rows[0]?.kind !== kind ? (
          <p>نوع محتوا معتبر نیست.</p>
        ) : (
          <Editor {...access} data={result} kind={kind} id={id} version={version} />
        )
      ) : (
        <Library kind={kind} data={result} />
      )}
    </div>
  );
}
function Library({ kind, data }: { kind: Kind; data: Data }) {
  const [q, query] = useState(""),
    [filter, pick] = useState(""),
    [cat, choose] = useState(""),
    [limit, more] = useState(20);
  const all = data.rows.filter((r) => r.kind === kind);
  const rows = all.filter(
    (r) =>
      (!filter || state(r, data.now) === filter) &&
      (!cat || ancestors(data.categories, r.categoryId).some((x) => x.id === cat)) &&
      matchesList(q,r.title,r.slug,r.author,branch(data.categories,r.categoryId)),
  );
  return (
    <>
      <div className="bc-status">
        {["", "منتشر شده", "پیش‌نویس", "زمان‌بندی شده", "زباله‌دان"].map((s) => (
          <button key={s} aria-pressed={s === filter} onClick={() => pick(s)}>
            {s || "همه"} <b>{fa(all.filter((r) => !s || state(r, data.now) === s).length)}</b>
          </button>
        ))}
      </div>
      <div className="bc-box">
        <div className="bc-flex">
          <input
            type="search"
            aria-label="جست‌وجو"
            placeholder="جست‌وجوی عنوان، نامک یا نویسنده…"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
          {kind === "post" && (
            <select aria-label="دسته" value={cat} onChange={(e) => choose(e.target.value)}>
              <option value="">همه دسته‌ها</option>
              {ordered(data.categories).map((c) => (
                <option key={c.id} value={c.id}>
                  {branch(data.categories, c.id)}
                </option>
              ))}
            </select>
          )}
        </div>
        {rows.slice(0, limit).map((r) => (
          <a className="bc-item" key={r.id} href={editUrl(kind, r.id)}>
            <div>
              <strong>{r.title}</strong>
              <small>
                {r.author || "جامان"} · {branch(data.categories, r.categoryId) || "بدون دسته"} · نسخه{" "}
                {fa(r.revision)}
              </small>
            </div>
            <span>
              {state(r, data.now)}
              {r.hasLive && !r.isLive ? " • نسخه قبلی روی سایت" : ""}
            </span>
            <small>{dateOf(r.publishUtc || r.atUtc)}</small>
            <ChevronLeft />
          </a>
        ))}
        {!rows.length && <p>موردی برای نمایش وجود ندارد.</p>}
        {rows.length > limit && <button onClick={() => more(limit + 20)}>نمایش بیشتر</button>}
      </div>
    </>
  );
}
function Categories({ cats, access }: { cats: Category[]; access: Access }) {
  const [id, select] = useState(""),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const [categoryQ,searchCat]=useState("");
  const cat = cats.find((c) => c.id === id),
    allowed = access.manage && access.publish;
  async function save(form: HTMLFormElement, action: string) {
    const f = new FormData(form);
    const title = String(f.get("title") || "");
    if (!window.confirm(action === "remove" ? "دسته حذف شود؟" : "تغییر دسته روی سایت اعمال شود؟")) return;
    lock(true);
    fail("");
    try {
      await access.read(
        api,
        {
          action,
          id: id || crypto.randomUUID(),
          revision: cat?.revision || 0,
          title,
          slug: f.get("slug") || slugify(title),
          reason: f.get("reason"),
          parentId: f.get("parent") || null,
          excerpt: f.get("description"),
        },
        "PUT",
      );
      location.reload();
    } catch (e) {
      fail((e as Error).message);
      lock(false);
    }
  }
  return (
    <div className="bc-split">
      <div className="bc-box">
        <h2>ساختار دسته‌ها</h2>
        <ListSearch value={categoryQ} onChange={searchCat} label="نام دسته، والد یا نامک"/>
        {ordered(cats).filter(c=>matchesList(categoryQ,branch(cats,c.id),c.slug)).map((c) => (
          <button
            className="bc-item"
            key={c.id}
            aria-pressed={id === c.id}
            onClick={() => {
              select(c.id);
              fail("");
            }}
          >
            <span>{branch(cats, c.id)}</span>
            <small>{c.slug}</small>
          </button>
        ))}
        {!cats.length && <p>اولین دسته را بسازید و برای آن زیردسته اضافه کنید.</p>}
      </div>
      <form
        key={id}
        className="bc-box"
        onSubmit={(e) => {
          e.preventDefault();
          void save(e.currentTarget, "category");
        }}
      >
        <h2>{cat ? "ویرایش دسته" : "افزودن دسته"}</h2>
        <label>
          نام دسته
          <input name="title" defaultValue={cat?.name} required maxLength={100} />
        </label>
        <label>
          نامک
          <input name="slug" placeholder="خودکار از نام دسته" defaultValue={cat?.slug} maxLength={120} />
        </label>
        <label>
          دسته مادر
          <select name="parent" defaultValue={cat?.parentId || ""}>
            <option value="">بدون مادر</option>
            {ordered(cats)
              .filter((c) => !ancestors(cats, c.id).some((a) => a.id === id))
              .map((c) => (
                <option value={c.id} key={c.id}>
                  {branch(cats, c.id)}
                </option>
              ))}
          </select>
        </label>
        <label>
          توضیحات بایگانی و سئو
          <textarea name="description" defaultValue={cat?.description} maxLength={500} />
        </label>
        <label>
          دلیل تغییر
          <input name="reason" minLength={3} maxLength={500} required />
        </label>
        {error && (
          <p className="bc-error" role="alert">
            {error}
          </p>
        )}
        <div className="bc-flex">
          {allowed && (
            <button className="bc-primary" disabled={busy}>
              ذخیره دسته
            </button>
          )}
          {cat && (
            <>
              <button type="button" onClick={() => select("")}>
                دسته جدید
              </button>
              {allowed && (
                <button
                  className="bc-danger"
                  type="button"
                  disabled={busy}
                  onClick={(e) => {
                    if (e.currentTarget.form!.reportValidity()) void save(e.currentTarget.form!, "remove");
                  }}
                >
                  حذف
                </button>
              )}
            </>
          )}
        </div>
      </form>
    </div>
  );
}
