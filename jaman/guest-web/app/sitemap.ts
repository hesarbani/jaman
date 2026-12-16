import type { MetadataRoute } from "next";
import { mapItems, absolute, tagPath } from "./blog/public";
import { ancestors, urlOf, catUrl, tagsOf } from "../../../Web/Blog";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { rows, categories } = await mapItems();
  const items = rows.filter(
      (x) => !x.canonical?.trim() || new URL(x.canonical.trim()).href === absolute(urlOf(x)),
    ),
    paths = new Set<string>();
  for (const x of items.filter((x) => x.kind === "post")) {
    paths.add("/blog");
    for (const c of ancestors(categories, x.categoryId)) paths.add(catUrl(c));
    for (const t of tagsOf(x.tags)) paths.add(tagPath(t));
  }
  return [
    ...Array.from(paths, (url) => ({ url: absolute(url) })),
    ...items.map((r) => ({
      url: absolute(urlOf(r)),
      lastModified: new Date(r.publishUtc.replace(/Z?$/, "Z")),
    })),
  ];
}
