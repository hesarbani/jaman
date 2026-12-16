"use client";
import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, Marker } from "leaflet";
import { MapPinned, LocateFixed, MapPin, Trash2, X, Check, Navigation, Target, Undo2 } from "lucide-react";
import { fa } from "../../../../../Shared/stays";
import "leaflet/dist/leaflet.css";
import "./picker.css";

type Location = { latitude: number | null; longitude: number | null };
type Point = [number, number];
type Props = Location & { city: string; province?: string; onChange: (coords: Location) => void };
const normalize = (value: string) => value.replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/[\s‌]/g, "");
const coords = ([lat, lng]: Point) => lat.toFixed(6) + ", " + lng.toFixed(6);
const round = (lat: number, lng: number): Point => [+lat.toFixed(6), +lng.toFixed(6)];
const defaultTiles = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const tiles = process.env.NEXT_PUBLIC_MAP_TILES || defaultTiles;
const credit = process.env.NEXT_PUBLIC_MAP_CREDIT;
const country: Point = [32.4, 53.7];

export default function LocationPicker({ latitude, longitude, city, province, onChange }: Props) {
  const [open, show] = useState(false);
  const saved: Point | null =
    latitude != null && longitude != null && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
      ? [latitude, longitude]
      : null;
  return (
    <section className="lw-span mp">
      <div className="mp-banner">
        <span>
          <MapPinned />
        </span>
        <div>
          <h3>موقعیت دقیق اقامتگاه</h3>
          {saved ? <bdi dir="ltr">{coords(saved)}</bdi> : <p>نقطه ورودی اقامتگاه را روی نقشه مشخص کنید.</p>}
        </div>
        <button type="button" className="primary" onClick={() => show(true)}>
          <MapPin />
          {saved ? "ویرایش روی نقشه" : "انتخاب روی نقشه"}
        </button>
      </div>
      <small>
        نشانی دقیق و مختصات در صفحه عمومی نمایش داده نمی‌شوند. با باز کردن نقشه، تصاویر محدوده از{" "}
        {credit || "OpenStreetMap"} دریافت می‌شوند.
      </small>
      <details>
        <summary>ورود دستی مختصات</summary>
        <div className="mp-pair">
          {(["latitude", "longitude"] as const).map((key, i) => (
            <label key={key}>
              {i ? "طول" : "عرض"} جغرافیایی
              <input
                name={key}
                type="number"
                dir="ltr"
                step="any"
                min={i ? -180 : -90}
                max={i ? 180 : 90}
                value={(i ? longitude : latitude) ?? ""}
                onChange={(e) =>
                  onChange({ latitude, longitude, [key]: e.target.value ? Number(e.target.value) : null })
                }
              />
            </label>
          ))}
        </div>
      </details>
      {(latitude != null || longitude != null) && (
        <button
          type="button"
          className="mp-clear"
          onClick={() => onChange({ latitude: null, longitude: null })}
        >
          <Trash2 />
          حذف موقعیت
        </button>
      )}
      {open && (
        <Picker
          initial={saved}
          city={city}
          province={province}
          close={() => show(false)}
          commit={(point) => {
            onChange({ latitude: point[0], longitude: point[1] });
            show(false);
          }}
        />
      )}
    </section>
  );
}
function Picker({
  initial,
  city,
  province,
  close,
  commit,
}: {
  initial: Point | null;
  city: string;
  province?: string;
  close: () => void;
  commit: (point: Point) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    node = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null),
    pin = useRef<Marker | null>(null),
    start = useRef(initial);
  const [point, set] = useState<Point | null>(initial),
    [ready, enable] = useState(false),
    [loading, locating] = useState(false);
  const [error, fail] = useState(""),
    [tileError, offline] = useState(false),
    [retry, reload] = useState(0),
    [accuracy, measure] = useState<number>();
  const [center, focus] = useState<Point>(),
    [failed, unavailable] = useState(false);
  const request = useRef(0);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => {
      request.current++;
      el.close();
    };
  }, []);
  function choose(next: Point | null) {
    request.current++;
    locating(false);
    measure(undefined);
    fail("");
    set(next);
  }
  useEffect(() => {
    let alive = true,
      resize: ResizeObserver | undefined,
      timer: number | undefined;
    enable(false);
    offline(false);
    unavailable(false);
    Promise.all([import("leaflet"), import("./centers.json")])
      .then(([L, places]) => {
        if (!alive || !node.current) return;
        const name = normalize(city),
          region = normalize(province || "");
        const hits = places.default.filter(
          (c) =>
            (!region || normalize(c.province) === region) && c.names.some((n) => normalize(n) === name),
        );
        const home: Point | undefined = hits.length === 1 ? [hits[0].lat, hits[0].lng] : undefined;
        focus(home);
        const m = L.map(node.current, {
          minZoom: 4,
          maxZoom: 19,
          zoomControl: false,
          worldCopyJump: true,
          scrollWheelZoom: true,
          doubleClickZoom: false,
          attributionControl: false,
        });
        map.current = m;
        const original = start.current;
        m.setView(original || home || country, original ? 16 : home ? 13 : 5);
        L.control
          .zoom({ position: "topright", zoomInTitle: "بزرگ‌نمایی", zoomOutTitle: "کوچک‌نمایی" })
          .addTo(m);
        L.control.attribution({ prefix: false, position: "bottomleft" }).addTo(m);
        const layer = L.tileLayer(tiles, {
          maxZoom: 19,
          referrerPolicy: "origin",
          updateWhenIdle: true,
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>',
        });
        let ok = 0,
          bad = 0;
        layer.on("loading", () => {
          ok = 0;
          bad = 0;
          window.clearTimeout(timer);
          timer = window.setTimeout(() => {
            if (alive && !ok) offline(true);
          }, 10000);
        });
        layer.on("tileload", () => {
          ok++;
          offline(false);
        });
        layer.on("tileerror", () => {
          bad++;
        });
        layer.on("load", () => {
          window.clearTimeout(timer);
          offline(!ok && bad > 0);
        });
        layer.addTo(m);
        const marker = L.marker([0, 0], {
          draggable: true,
          keyboard: true,
          title: "موقعیت اقامتگاه",
          icon: L.divIcon({
            className: "mp-marker",
            iconSize: [34, 44],
            iconAnchor: [17, 44],
            html: "<span></span>",
          }),
        });
        pin.current = marker;
        const position = (p: import("leaflet").LatLng) => {
          const a = p.wrap();
          choose(round(a.lat, a.lng));
        };
        m.on("click", (e) => position(e.latlng));
        marker.on("dragend", () => position(marker.getLatLng()));
        resize = new ResizeObserver(() => m.invalidateSize({ pan: false }));
        resize.observe(node.current);
        enable(true);
      })
      .catch(() => {
        if (alive) unavailable(true);
      });
    return () => {
      alive = false;
      window.clearTimeout(timer);
      resize?.disconnect();
      map.current?.remove();
      map.current = null;
      pin.current = null;
    };
  }, [city, province, retry]);
  useEffect(() => {
    const m = map.current,
      marker = pin.current;
    if (!ready || !m || !marker) return;
    if (point) {
      marker.setLatLng(point).addTo(m);
      if (!m.getBounds().contains(point)) m.panTo(point, { animate: false });
    } else marker.remove();
  }, [point, ready]);
  function locate() {
    if (!navigator.geolocation || !window.isSecureContext) {
      fail("مکان‌یابی دستگاه روی این اتصال در دسترس نیست. روی نقشه انتخاب کنید.");
      return;
    }
    const current = ++request.current;
    locating(true);
    fail("");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (request.current !== current) return;
        const pos = round(p.coords.latitude, p.coords.longitude);
        choose(pos);
        measure(Math.ceil(p.coords.accuracy));
        map.current?.setView(pos, 17);
      },
      (err) => {
        if (request.current !== current) return;
        locating(false);
        fail(
          err.code === 1
            ? "اجازه دسترسی به موقعیت داده نشد. نقطه را روی نقشه مشخص کنید."
            : "موقعیت دستگاه دریافت نشد. دوباره تلاش کنید یا روی نقشه بزنید.",
        );
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 },
    );
  }
  return (
    <dialog
      className="mp-dialog"
      ref={dialog}
      aria-labelledby="mp-heading"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="mp-top">
        <div>
          <h2 id="mp-heading">
            <MapPinned /> تعیین موقعیت اقامتگاه
          </h2>
          <p>{[province, city].filter(Boolean).join("، ") || "ایران"}</p>
        </div>
        <button type="button" aria-label="بستن نقشه" onClick={close}>
          <X />
        </button>
      </div>
      <p>
        روی ورودی ملک بزنید یا نشانگر را بکشید. برای انتخاب با صفحه‌کلید، نقشه را با کلیدهای جهت جابه‌جا
        کنید و «انتخاب مرکز نقشه» را بزنید.
      </p>
      <div className="mp-tools">
        <button type="button" disabled={!ready || loading} onClick={locate}>
          <LocateFixed />
          {loading ? "در حال مکان‌یابی…" : "موقعیت فعلی من"}
        </button>
        {center && (
          <button type="button" onClick={() => map.current?.setView(center, 13)}>
            <Navigation />
            نمای شهر
          </button>
        )}
        <button
          type="button"
          disabled={!ready || tileError}
          onClick={() => {
            const p = map.current!.getCenter().wrap();
            choose(round(p.lat, p.lng));
          }}
        >
          <Target />
          انتخاب مرکز نقشه
        </button>
      </div>
      <div className="mp-frame" dir="ltr">
        <div ref={node} className="mp-map" role="region" aria-label="نقشه انتخاب موقعیت" />
        <span className="mp-cross" aria-hidden="true" />
        {(!ready || tileError) && (
          <div className="mp-message" dir="rtl">
            {failed || tileError ? (
              <>
                <p>نقشه بارگیری نشد. اتصال را بررسی کنید یا مختصات را دستی وارد کنید.</p>
                <button
                  type="button"
                  onClick={() => {
                    start.current = point;
                    reload((x) => x + 1);
                  }}
                >
                  تلاش مجدد
                </button>
              </>
            ) : (
              "در حال دریافت نقشه…"
            )}
          </div>
        )}
      </div>
      <small className="mp-source">
        مرکز تقریبی شهر از{" "}
        <a target="_blank" rel="noreferrer" href="https://www.geonames.org/">
          GeoNames
        </a>{" "}
        ·{" "}
        <a target="_blank" rel="noreferrer" href="https://creativecommons.org/licenses/by/4.0/">
          CC BY 4.0
        </a>
        {credit && " · " + credit}
      </small>
      {error && <p role="alert">{error}</p>}
      <div className="mp-location" aria-live="polite">
        {point ? (
          <>
            <MapPin />
            <bdi dir="ltr">{coords(point)}</bdi>
            {accuracy != null && <span>دقت تقریبی {fa(accuracy)} متر</span>}
            <button
              type="button"
              onClick={() => {
                choose(initial);
                if (initial) map.current?.setView(initial, 16);
              }}
            >
              <Undo2 />
              بازنشانی
            </button>
          </>
        ) : (
          "هنوز نقطه‌ای انتخاب نشده است."
        )}
      </div>
      <div className="mp-bottom">
        <button
          type="button"
          className="primary"
          disabled={!point || loading}
          onClick={() => point && commit(point)}
        >
          <Check />
          تأیید موقعیت
        </button>
        <button type="button" onClick={close}>
          انصراف
        </button>
      </div>
    </dialog>
  );
}
