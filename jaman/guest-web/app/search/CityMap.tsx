import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X, Scan, MapPin } from "lucide-react";
import { fa, money, type Stay } from "../../../../Shared/stays";
import { inside, position } from "./locations";
import { type Area, type nightlyRates } from "./filters";
import "leaflet/dist/leaflet.css";

type Pin = { lat: number; lng: number; cityOnly?: boolean; id: string; city: string; price: number };
type Props = {
  stays: Stay[];
  centers: NonNullable<Parameters<typeof position>[1]>;
  rates: ReturnType<typeof nightlyRates>;
  choose: (name: string) => void;
  visit: (s: Stay) => void;
  area?: Area;
  apply: (area?: Area) => void;
};

export default function CityMap({ stays, centers, rates, choose, visit, area, apply }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<Area>(),
    [offline, fail] = useState(false),
    [selected, select] = useState<string[]>([]),
    [index, pick] = useState(0);
  const cities = new Map<string, number>(),
    pins: Pin[] = [];
  for (const s of stays) {
    cities.set(s.city, (cities.get(s.city) || 0) + 1);
    const pt = position(s, centers);
    if (!pt) continue;
    const r = rates.get(s.id)!;
    pins.push({ ...pt, id: s.id, city: s.city, price: Math.round(r.total / (r.count || 1) / 10) * 10 });
  }
  const data = JSON.stringify(pins),
    box = area?.join(",");
  const zoom = useRef<(p: Pin) => void>(() => {});
  const reset = useRef<() => void>(() => {});
  useEffect(() => {
    let alive = true,
      resize: ResizeObserver | undefined,
      map: import("leaflet").Map | undefined;
    const rows: Pin[] = JSON.parse(data);
    const bounds = box?.split(",").map(Number) as Area | undefined;
    setView(undefined);
    fail(false);
    select([]);
    import("leaflet")
      .then((L) => {
        if (!alive || !ref.current) return;
        const m = L.map(ref.current, {
          minZoom: 4,
          maxZoom: 15,
          scrollWheelZoom: false,
          zoomAnimation: false,
          attributionControl: true,
          maxBounds: [
            [-85, -180],
            [85, 180],
          ],
        });
        map = m;
        const markers = L.layerGroup().addTo(m);
        const fit = () => {
          if (rows.length)
            m.fitBounds(
              rows.map((p) => [p.lat, p.lng] as [number, number]),
              { padding: [65, 48], maxZoom: 12, animate: false },
            );
          else m.setView([32, 53], 5);
        };
        reset.current = fit;
        zoom.current = (p) =>
          m.setView([p.lat, p.lng], Math.min(15, Math.max(11, m.getZoom() + 2)), { animate: false });
        if (bounds) {
          const [s, w, n, e] = bounds;
          const region = L.latLngBounds([s, w], [n, e]);
          m.fitBounds(region, { maxZoom: 15 });
          L.rectangle(region, {
            color: "#00765f",
            weight: 2,
            dashArray: "6 5",
            fillOpacity: 0.07,
            interactive: false,
          }).addTo(m);
        } else fit();
        function draw() {
          markers.clearLayers();
          const clusters: { xy: import("leaflet").Point; items: Pin[] }[] = [];
          for (const pin of rows) {
            const xy = m.latLngToContainerPoint(pin);
            const size = m.getSize();
            if (xy.x < 0 || xy.x > size.x || xy.y < 0 || xy.y > size.y) continue;
            const near = clusters.find(
              (c) => Math.abs(c.xy.x - xy.x) < 110 && Math.abs(c.xy.y - xy.y) < 42,
            );
            if (near) near.items.push(pin);
            else clusters.push({ xy, items: [pin] });
          }
          for (const { items } of clusters) {
            const first = items[0],
              label = document.createElement("span");
            const fallback = items.every((p) => p.cityOnly && p.city === first.city);
            const name = items.length > 1 ? fa(items.length) + " اقامتگاه" : fa(first.price / 10);
            label.textContent = fallback ? first.city + " · " + fa(items.length) : name;
            const marker = L.marker(first, {
              title: fallback
                ? "مرکز شهر " + first.city + "، " + name
                : name + (items.length === 1 ? " تومان" : ""),
              icon: L.divIcon({
                html: label,
                className: "as-pin" + (fallback ? " as-center" : ""),
                iconSize: [106, 34],
              }),
              opacity: bounds && !items.some((p) => inside(p, bounds)) ? 0.59 : 1,
            }).addTo(markers);
            marker.on("click", () => {
              select(items.map((x) => x.id));
              pick(0);
              markers.eachLayer((other) => {
                if (other instanceof L.Marker)
                  other.getElement()?.classList.toggle("as-active", other === marker);
              });
            });
          }
          const b = m.getBounds();
          setView(
            [
              Math.max(-90, b.getSouth()),
              Math.max(-180, b.getWest()),
              Math.min(90, b.getNorth()),
              Math.min(180, b.getEast()),
            ].map((x) => +x.toFixed(6)) as Area,
          );
        }
        m.on("moveend", draw);
        m.on("movestart click", () => {
          select([]);
          ref.current?.querySelector(".as-active")?.classList.remove("as-active");
        });
        draw();
        let loaded = false;
        L.tileLayer(process.env.NEXT_PUBLIC_MAP_TILES || "https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          noWrap: true,
          referrerPolicy: "origin",
          attribution:
            '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
        })
          .on("tileerror", () => {
            if (alive && !loaded) fail(true);
          })
          .on("tileload", () => {
            loaded = true;
            if (alive) fail(false);
          })
          .addTo(m);
        resize = new ResizeObserver(() => m.invalidateSize());
        resize.observe(ref.current);
      })
      .catch(() => {
        if (alive) fail(true);
      });
    return () => {
      alive = false;
      resize?.disconnect();
      map?.remove();
      reset.current = () => {};
      zoom.current = () => {};
    };
  }, [data, box]);
  const current = stays.find((s) => s.id === selected[index]),
    pin = pins.find((p) => p.id === current?.id);
  const count = view ? pins.filter((p) => inside(p, view)).length : 0;
  return (
    <section className="as-map panel" aria-label="جست‌وجو روی نقشه">
      <div className="as-line">
        <h3>جست‌وجو روی نقشه</h3>
        <button title="نمایش همه نشانگرها" aria-label="نمایش همه نشانگرها" onClick={() => reset.current()}>
          <Scan size={18} />
        </button>
      </div>
      <small>نقشه را جابه‌جا کنید یا بزرگ‌نمایی کنید. قیمت هر شب به تومان است.</small>
      <div ref={ref} dir="ltr" className="as-tiles" aria-label="نقشه اقامتگاه‌ها" />
      {current && pin && (
        <div className="as-preview" aria-live="polite">
          <div className="as-line">
            <strong>{current.title}</strong>
            <button
              aria-label="بستن پیش‌نمایش"
              onClick={() => {
                select([]);
                ref.current?.querySelector(".as-active")?.classList.remove("as-active");
              }}
            >
              <X size={15} />
            </button>
          </div>
          <small>
            <MapPin size={14} /> {current.city} · {pin.cityOnly ? "مرکز شهر" : "موقعیت تقریبی"} ·{" "}
            {fa(current.capacity)} مهمان
          </small>
          <div className="as-line">
            <b>{money(pin.price)}</b>
            <button onClick={() => zoom.current(pin)}>بزرگ‌نمایی</button>
            <button onClick={() => visit(current)}>مشاهده اقامتگاه</button>
          </div>
          {selected.length > 1 && (
            <div className="as-nav">
              <button
                aria-label="اقامتگاه قبلی"
                onClick={() => pick((index + selected.length - 1) % selected.length)}
              >
                <ChevronRight />
              </button>
              {fa(index + 1)} از {fa(selected.length)}
              <button aria-label="اقامتگاه بعدی" onClick={() => pick((index + 1) % selected.length)}>
                <ChevronLeft />
              </button>
            </div>
          )}
        </div>
      )}
      <button className="primary as-apply" disabled={!view} onClick={() => apply(view)}>
        جست‌وجو در این محدوده {view && "(" + fa(count) + ")"}
      </button>
      {area && (
        <button className="as-reset" onClick={() => apply()}>
          پاک کردن محدوده جغرافیایی
        </button>
      )}
      <small>موقعیت‌ها تقریبی‌اند. نشانگر نام شهر فقط مرکز شهر را نشان می‌دهد.</small>
      {offline && <small role="status">تصاویر نقشه بارگذاری نشد. از فهرست شهرها استفاده کنید.</small>}
      {stays.length > pins.length && (
        <small>
          {fa(stays.length - pins.length)} اقامتگاه بدون موقعیت در جست‌وجوی محدوده نمایش داده نمی‌شود.
        </small>
      )}
      <div className="as-cities">
        {Array.from(cities, ([name, total]) => (
          <button key={name} onClick={() => choose(name)}>
            {name} · {fa(total)}
          </button>
        ))}
      </div>
      <small>GeoNames · CC BY 4.0 {process.env.NEXT_PUBLIC_MAP_CREDIT}</small>
    </section>
  );
}
