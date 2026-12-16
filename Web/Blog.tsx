import type { ReactNode } from "react";
export type Category = {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  description: string;
  revision: number;
};
export type TextFields = {
  body: string;
  seoTitle?: string;
  description?: string;
  focus?: string;
  alt?: string;
  canonical?: string;
  socialTitle?: string;
  socialDescription?: string;
  noFollow?: boolean;
};
export type Summary = {
  id: string;
  kind: "post" | "page";
  slug: string;
  title: string;
  excerpt: string;
  author: string;
  categoryId: string | null;
  tags: string;
  publishUtc: string;
  noIndex: boolean;
  hasCover: boolean;
};
export type Article = Summary & { content: TextFields };
export const urlOf = (item: Pick<Summary, "kind" | "slug">) =>
  (item.kind === "post" ? "/blog/" : "/pages/") + encodeURIComponent(item.slug);
export const catUrl = (c: Category) => "/blog/category/" + encodeURIComponent(c.slug);
export const tagsOf = (s: string) =>
  Array.from(
    new Set(
      s
        .split(/[,،]/)
        .map((t) => t.trim())
        .filter(Boolean),
    ),
  );
export const dateOf = (s: string) =>
  new Date(s.replace(/Z?$/, "Z")).toLocaleDateString("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "long" });
export function ancestors(cats: Category[], id: string | null) {
  const result: Category[] = [];
  while (id) {
    const c = cats.find((x) => x.id === id);
    if (!c || result.includes(c)) break;
    result.unshift(c);
    id = c.parentId;
  }
  return result;
}
export function snippet(t: TextFields, excerpt: string) {
  return (
    t.description?.trim() ||
    excerpt?.trim() ||
    t.body
      .replace(/[#*_>\[\]]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 160)
  );
}
function inline(s: string): ReactNode {
  return s
    .split(/(\*\*[^*]+\*\*|_[^_]+_|\[[^\]]+\]\((?:https?:\/\/|\/(?!\/))[^\s)\\]+\))/g)
    .map((token, i) => {
      if (i % 2 === 0) return token;
      if (token.startsWith("**")) return <strong key={i}>{token.slice(2, -2)}</strong>;
      if (token.startsWith("_")) return <em key={i}>{token.slice(1, -1)}</em>;
      const part = token.indexOf("](");
      return (
        <a key={i} href={token.slice(part + 2, -1)}>
          {token.slice(1, part)}
        </a>
      );
    });
}
export function BlogBody({ body }: { body: string }) {
  const lines = body.split(/\r?\n/),
    out: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (line.startsWith("## "))
      out.push(
        <h2 id={"section-" + i} key={i}>
          {inline(line.slice(3))}
        </h2>,
      );
    else if (line.startsWith("### ")) out.push(<h3 key={i}>{inline(line.slice(4))}</h3>);
    else if (line.startsWith("> ")) out.push(<blockquote key={i}>{inline(line.slice(2))}</blockquote>);
    else if (line.startsWith("- ") || /^\d+\. /.test(line)) {
      const List = line.startsWith("- ") ? "ul" : "ol",
        re = List === "ul" ? /^- / : /^\d+\. /;
      const items: ReactNode[] = [];
      while (i < lines.length && re.test(lines[i].trim())) {
        items.push(<li key={i}>{inline(lines[i].trim().replace(re, ""))}</li>);
        i++;
      }
      out.push(<List key={--i}>{items}</List>);
    } else if (line === "---") out.push(<hr key={i} />);
    else out.push(<p key={i}>{inline(line)}</p>);
  }
  return <div className="story-body">{out}</div>;
}
