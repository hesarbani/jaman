import { digits, nights, shift, type Stay, type Workspace } from "../../../../Shared/stays";
export const sorts = {
  match: "بیشترین تطابق",
  cheap: "ارزان‌ترین",
  expensive: "گران‌ترین",
  rating: "بالاترین امتیاز",
  facilities: "بیشترین امکانات",
};
export type Area = [number, number, number, number];
export function parseArea(raw: string | null): Area | undefined {
  if (!raw || !/^-?\d+(?:\.\d+)?(,-?\d+(?:\.\d+)?){3}$/.test(raw)) return;
  const [s, w, n, e] = raw.split(",").map(Number);
  if (s >= -90 && n <= 90 && w >= -180 && e <= 180 && s < n && w < e) return [s, w, n, e];
}
export type Filters = {
  ids: string[];
  any: boolean;
  min: string;
  limit: string;
  sort: keyof typeof sorts;
  page: number;
  map: boolean;
  area?: Area;
};
export const normalize = (text: string) =>
  digits(text)
    .toLowerCase()
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[أإآ]/g, "ا")
    .replace(/[\s‌\-ـ\u064b-\u065f]/g, "");
export const amount = (text: string) =>
  digits(text)
    .replace(/[^0-9]/g, "")
    .slice(0, 11);
export function initialFilters(q: URLSearchParams, data: Workspace): Filters {
  const sort = q.get("sort") || "match";
  const valid = new Map(data.amenities?.map((a) => [a.id.toLowerCase(), a.id]));
  return {
    ids: Array.from(new Set(q.getAll("amenity").flatMap((id) => valid.get(id.toLowerCase()) ?? []))),
    any: q.get("match") === "any",
    min: amount(q.get("min") || ""),
    limit: amount(q.get("limit") || ""),
    sort: Object.hasOwn(sorts, sort) ? (sort as keyof typeof sorts) : "match",
    page: Math.max(1, Math.min(100000, Math.floor(Number(q.get("page"))) || 1)),
    map: q.get("map") === "1",
    area: parseArea(q.get("area")),
  };
}
export function addFilters(q: URLSearchParams, f: Filters) {
  for (const id of f.ids) q.append("amenity", id);
  if (f.any) q.set("match", "any");
  if (f.limit) q.set("limit", f.limit);
  if (f.min) q.set("min", f.min);
  if (f.sort !== "match") q.set("sort", f.sort);
  if (f.page > 1) q.set("page", String(f.page));
  if (f.area) q.set("area", f.area.join(","));
  if (f.map) q.set("map", "1");
}
export function nightlyRates(data: Workspace, arrival: string, departure: string) {
  const count = nights(arrival, departure);
  const dates = count > 0 && count <= 90 ? Array.from({ length: count }, (_, i) => shift(arrival, i)) : [];
  const daily = new Map(data.dailyRates.map((x) => [x.stayId + x.night, x.rateIrr]));
  const seasonal = new Map<string, Workspace["seasonRates"]>();
  for (const rate of data.seasonRates) {
    const rows = seasonal.get(rate.stayId) ?? [];
    rows.push(rate);
    seasonal.set(rate.stayId, rows);
  }
  return new Map(
    data.stays.map((s) => {
      const prices = dates.length
        ? dates.map(
            (day) =>
              daily.get(s.id + day) ??
              seasonal.get(s.id)?.find((r) => r.startsOn <= day && r.endsOn > day)?.rateIrr ??
              s.rateIrr,
          )
        : [s.rateIrr];
      return [
        s.id,
        {
          min: Math.min(...prices),
          max: Math.max(...prices),
          total: prices.reduce((a, b) => a + b, 0),
          count: dates.length,
        },
      ];
    }),
  );
}
export function matches(stay: Stay, ids: string[], any: boolean) {
  if (!ids.length) return true;
  const has = (id: string) => !!stay.amenityIds?.includes(id);
  return any ? ids.some(has) : ids.every(has);
}
export function rank(
  stays: Stay[],
  filters: Filters,
  rates: ReturnType<typeof nightlyRates>,
  category: number,
) {
  const min = Number(filters.min) * 10,
    max = filters.limit ? Number(filters.limit) * 10 : Infinity;
  const eligible = stays.filter((s) => {
    const r = rates.get(s.id)!;
    return r.min >= min && r.max <= max;
  });
  const selected = new Set(filters.ids);
  const hits = new Map(
    eligible.map((s) => [s.id, s.amenityIds?.filter((id) => selected.has(id)).length ?? 0]),
  );
  const list = eligible.filter((s) => matches(s, filters.ids, filters.any));
  list.sort((a, b) => {
    const price = rates.get(a.id)!.total - rates.get(b.id)!.total;
    switch (filters.sort) {
      case "cheap":
        return price;
      case "expensive":
        return -price;
      case "rating":
        return (b.rating ?? 0) - (a.rating ?? 0) || (b.reviewCount ?? 0) - (a.reviewCount ?? 0);
      case "facilities":
        return (b.amenityIds?.length ?? 0) - (a.amenityIds?.length ?? 0);
      default:
        return hits.get(b.id)! - hits.get(a.id)! || (category === 0 ? price : category === 7 ? -price : 0);
    }
  });
  return { list, eligible, hits };
}
