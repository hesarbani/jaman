import type { Stay } from "../../../../Shared/stays";
import { normalize, type Area } from "./filters";
import { useEffect, useState } from "react";

export type Point = { lat: number; lng: number; cityOnly?: boolean };
type Centers = Map<string, Point | null>;
const key = (name: string, province?: string | null) => normalize(name) + "/" + normalize(province || "");
export function useCenters(active: boolean) {
  const [centers, set] = useState<Centers>();
  useEffect(() => {
    if (!active || centers) return;
    let alive = true;
    import("../../../host-web/app/properties/map/centers.json")
      .then(({ default: rows }) => {
        if (!alive) return;
        const index: Centers = new Map();
        for (const row of rows) {
          const point = { lat: row.lat, lng: row.lng, cityOnly: true };
          for (const n of row.names)
            for (const k of [key(n), key(n, row.province)]) {
              if (index.get(k) !== point) index.set(k, index.has(k) ? null : point);
            }
        }
        set(index);
      })
      .catch(() => {
        if (alive) set(new Map());
      });
    return () => {
      alive = false;
    };
  }, [active, centers]);
  return centers;
}
export function position(s: Stay, centers?: Centers) {
  return s.details?.mapPoint ?? centers?.get(key(s.city, s.province));
}
export function inside(p: Point | null | undefined, [south, west, north, east]: Area) {
  return !!p && p.lat >= south && p.lat <= north && p.lng >= west && p.lng <= east;
}
