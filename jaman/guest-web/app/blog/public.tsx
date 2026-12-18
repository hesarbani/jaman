import GuestMenu from "../GuestMenu";
import productionOrigins from "../../../../Web/portal-origins.json";
import type { Metadata } from "next";
import { cache, type ReactNode } from "react";
import { notFound } from "next/navigation";
import {
  BlogBody,
  ancestors,
  catUrl,
  dateOf,
  snippet,
  tagsOf,
  urlOf,
  type Article,
  type Category,
  type Summary,
} from "../../../../Web/Blog";
import "./blog.css";

export const origin =
  process.env.JAMAN_PORTAL_ORIGIN ?? (process.env.NODE_ENV === "development" ? "http://localhost:3000" : productionOrigins.guest);
export const api =
  process.env.JAMAN_API_ORIGIN ??
  (process.env.NODE_ENV === "development"
    ? process.env.NEXT_PUBLIC_JAMAN_API || "http://127.0.0.1:4000"
    : productionOrigins.api);
export const absolute = (p: string) => new URL(p, origin).href;
const cover = (id: string) => "/blog/image/" + id;
export const tagPath = (t: string) => "/blog/tag/" + encodeURIComponent(t);
class BlogUnavailable extends Error {}
async function get<T>(query: string): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    let response: Response;
    try {
      response = await fetch(api + "/api/v1/blog" + query, {
        cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
      });
    } catch (error) {
      if (!attempt) continue;
      console.error("Blog API unreachable", (error as {cause?:{code?:string}}).cause?.code);
      throw new BlogUnavailable("connection");
    }
    if (response.status === 404) notFound();
    if (response.ok) {
      try { return await response.json(); }
      catch { throw new BlogUnavailable("invalid_json"); }
    }
    await response.body?.cancel();
    if (attempt || ![502,503,504].includes(response.status))
      throw new BlogUnavailable("HTTP " + response.status);
  }
  throw new BlogUnavailable("connection");
}
export const mapItems = () =>
  get<{
    rows: (Pick<Summary, "kind" | "slug" | "publishUtc" | "tags" | "categoryId"> & { canonical?: string })[];
    categories: Category[];
  }>("/map");
export const catalog = cache(() => get<{ rows: Summary[]; categories: Category[] }>(""));
function segment(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
const detail = cache((kind: string, slug: string) =>
  get<Article>("?kind=" + kind + "&slug=" + encodeURIComponent(segment(slug))),
);
const json = (value: object) => (
  <script
    type="application/ld+json"
    dangerouslySetInnerHTML={{ __html: JSON.stringify(value).replace(/</g, "\\u003c") }}
  />
);
const stamp = (s: string) => new Date(s.replace(/Z?$/, "Z")).toISOString();
export async function storyMeta(kind: string, slug: string): Promise<Metadata> {
  const r = await detail(kind, slug),
    t = r.content;
  const title = t.seoTitle?.trim() || r.title + " | جامان",
    description = snippet(t, r.excerpt);
  const url = absolute(urlOf(r)),
    social = {
      title: t.socialTitle?.trim() || title,
      description: t.socialDescription?.trim() || description,
      images: r.hasCover ? [{ url: absolute(cover(r.id)), alt: t.alt || r.title }] : [],
    };
  return {
    title,
    description,
    alternates: { canonical: t.canonical?.trim() || url },
    robots: { index: !r.noIndex, follow: !t.noFollow },
    keywords: tagsOf(r.tags),
    authors: r.author ? [{ name: r.author }] : undefined,
    openGraph: {
      ...social,
      locale: "fa_IR",
      siteName: "جامان",
      url,
      ...(kind === "post"
        ? {
            type: "article" as const,
            publishedTime: stamp(r.publishUtc),
            authors: r.author ? [r.author] : [],
            tags: tagsOf(r.tags),
          }
        : { type: "website" as const }),
    },
    twitter: { ...social, card: r.hasCover ? "summary_large_image" : "summary" },
  };
}
function Frame({ children, rows }: { children: ReactNode; rows: Summary[] }) {
  return (
    <main className="journal">
      <nav>
        <a href="/">جامان</a>
        <GuestMenu current="/blog"/>
        <a href="/blog">مجله سفر</a>
        <a href="/search">اقامتگاه‌ها</a>
        <a href="/support">پشتیبانی</a>
      </nav>
      {children}
      {rows.some(x=>x.kind==="page") && <div className="jb-pages" role="navigation" aria-label="صفحات جامان">
        {rows
          .filter((x) => x.kind === "page")
          .map((r) => (
            <a key={r.id} href={urlOf(r)}>
              {r.title}
            </a>
          ))}
      </div>}
    </main>
  );
}
function Cards({ rows }: { rows: Summary[] }) {
  return (
    <div className="jb-grid">
      {rows.map((x) => (
        <a className="jb-card" href={urlOf(x)} key={x.id}>
          {x.hasCover ? (
            <img loading="lazy" src={cover(x.id)} alt={x.title} />
          ) : (
            <div className="jb-plain">مجله سفر جامان</div>
          )}
          <div>
            <small>
              {dateOf(x.publishUtc)} · {x.author || "جامان"}
            </small>
            <h2>{x.title}</h2>
            <p>{x.excerpt}</p>
            <strong>خواندن مقاله ←</strong>
          </div>
        </a>
      ))}
    </div>
  );
}
export async function Story({ kind, slug }: { kind: string; slug: string }) {
  const [r, { rows, categories }] = await Promise.all([detail(kind, slug), catalog()]);
  const post = kind === "post",
    url = absolute(urlOf(r)),
    t = r.content;
  const trail = [
    { name: "جامان", link: "/" },
    ...(post ? [{ name: "مجله سفر", link: "/blog" }] : []),
    ...ancestors(categories, r.categoryId).map((c) => ({ name: c.name, link: catUrl(c) })),
    { name: r.title, link: urlOf(r) },
  ];
  const related = rows
    .filter((x) => post && x.kind === "post" && x.id !== r.id && x.categoryId === r.categoryId)
    .slice(0, 3);
  const headings = t.body
    .split("\n")
    .map((s, i) => ({ text: s.trim(), i }))
    .filter((x) => x.text.startsWith("## "));
  return (
    <Frame rows={rows}>
      {json({
        "@context": "https://schema.org",
        "@type": post ? "BlogPosting" : "WebPage",
        url,
        mainEntityOfPage: url,
        headline: r.title,
        name: r.title,
        description: snippet(t, r.excerpt),
        inLanguage: "fa-IR",
        datePublished: stamp(r.publishUtc),
        image: r.hasCover ? [absolute(cover(r.id))] : undefined,
        author: { "@type": r.author ? "Person" : "Organization", name: r.author || "جامان" },
        publisher: { "@type": "Organization", name: "جامان", url: origin },
        keywords: tagsOf(r.tags),
      })}
      {json({
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: trail.map((x, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: x.name,
          item: absolute(x.link),
        })),
      })}
      <article>
        <div className="jb-links">
          {trail.map((x) => (
            <a href={x.link} key={x.link}>
              {x.name}
            </a>
          ))}
        </div>
        <h1>{r.title}</h1>
        {post && (
          <small>
            {r.author || "جامان"} · {dateOf(r.publishUtc)} ·{" "}
            {Math.ceil(t.body.trim().split(/\s+/).length / 200).toLocaleString("fa-IR")} دقیقه مطالعه
          </small>
        )}
        {r.excerpt && <p className="jb-intro">{r.excerpt}</p>}
        {r.hasCover && <img src={cover(r.id)} alt={t.alt} />}
        {headings.length > 1 && (
          <details open>
            <summary>در این مطلب</summary>
            {headings.map((x) => (
              <a key={x.i} href={"#section-" + x.i}>
                {x.text.slice(3)}
              </a>
            ))}
          </details>
        )}
        <BlogBody body={t.body} />
        {post && (
          <div className="jb-links">
            {tagsOf(r.tags).map((tag) => (
              <a key={tag} href={tagPath(tag)}>
                #{tag}
              </a>
            ))}
          </div>
        )}
      </article>
      {!!related.length && (
        <>
          <h2>مطالب مرتبط</h2>
          <Cards rows={related} />
        </>
      )}
    </Frame>
  );
}
export type Search = Promise<{ q?: string; page?: string }>;
export async function archive(type: string, slug: string, search: Search) {
  const data = await catalog().catch(error => {
    if (!(error instanceof BlogUnavailable)) throw error;
    return error;
  });
  if (data instanceof BlogUnavailable || !Array.isArray(data?.rows) || !Array.isArray(data?.categories)) {
    const reason = data instanceof BlogUnavailable ? data.message : "invalid_response";
    return {
      meta: { title: "مجله سفر جامان", robots: { index: false, follow: false } },
      view: <Frame rows={[]}><header role="alert">
        <h1>مجله سفر جامان</h1>
        <p>دریافت مطالب فعلاً ممکن نیست. کمی بعد دوباره تلاش کنید.</p>
        <a href="/blog">تلاش دوباره</a> · <small dir="ltr">{reason}</small>
      </header></Frame>,
    };
  }
  const { rows, categories } = data,
    params = await search;
  slug = segment(slug);
  const cat = categories.find((c) => c.slug === slug),
    tag = type === "tag" ? slug : "";
  if (type === "category" && !cat) notFound();
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const page = Number(params.page ?? 1);
  const results = rows.filter(
    (r) =>
      r.kind === "post" &&
      (!cat || ancestors(categories, r.categoryId).includes(cat)) &&
      (!tag || tagsOf(r.tags).includes(tag)) &&
      (!q || [r.title, r.excerpt, r.tags, r.author].join(" ").toLowerCase().includes(q.toLowerCase())),
  );
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > Math.max(1, Math.ceil(results.length / 9)) ||
    (tag && !results.length)
  )
    notFound();
  const path = cat ? catUrl(cat) : tag ? tagPath(tag) : "/blog";
  const link = (p: number) =>
    path +
    (p === 1 && !q
      ? ""
      : "?" + new URLSearchParams({ ...(q ? { q } : {}), ...(p === 1 ? {} : { page: String(p) }) }));
  const title =
    (cat?.name || tag || "مجله سفر جامان") + (page > 1 ? " | صفحه " + page.toLocaleString("fa-IR") : "");
  const description = cat?.description || "راهنمای مقصدها، تجربه‌های سفر و نکته‌های انتخاب اقامتگاه در جامان";
  const canonical = absolute(link(page));
  const meta: Metadata = {
    title,
    description,
    alternates: { canonical },
    robots: { index: !q && results.some((x) => !x.noIndex), follow: true },
    openGraph: { title, description, url: canonical, type: "website", locale: "fa_IR" },
  };
  const items = results.slice((page - 1) * 9, page * 9);
  return {
    meta,
    view: (
      <Frame rows={rows}>
        {json({
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: title,
          url: canonical,
          hasPart: items.map((x) => ({ "@type": "BlogPosting", headline: x.title, url: absolute(urlOf(x)) })),
        })}
        <header>
          <span>جامان / راهنمای سفر</span>
          <h1>{title}</h1>
          <p>{description}</p>
          <form action={path}>
            <input
              name="q"
              defaultValue={q}
              aria-label="جست‌وجو در مجله"
              placeholder="نام مقصد، عنوان یا برچسب…"
            />
            <button>جست‌وجو</button>
          </form>
        </header>
        <div className="jb-links">
          <a href="/blog">همه مطالب</a>
          {categories.map((c) => (
            <a aria-current={c === cat ? "page" : undefined} key={c.id} href={catUrl(c)}>
              {ancestors(categories, c.id)
                .map((a) => a.name)
                .join(" / ")}
            </a>
          ))}
        </div>
        {!items.length && (
          <p>{q ? "نتیجه‌ای برای این جست‌وجو پیدا نشد." : "هنوز مقاله‌ای منتشر نشده است."}</p>
        )}
        <Cards rows={items} />
        <div className="jb-links">
          {page > 1 && <a href={link(page - 1)}>صفحه قبل</a>}
          {page * 9 < results.length && <a href={link(page + 1)}>صفحه بعد</a>}
        </div>
      </Frame>
    ),
  };
}
