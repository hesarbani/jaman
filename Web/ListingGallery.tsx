"use client";
import { useEffect, useRef, useState } from "react";
import { Photo, type Props } from "./ui";
import { fa, type Stay } from "../Shared/stays";
import "./listing-gallery.css";

export function Pixels({ pixels, panorama = false }: { pixels: string; panorama?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext("2d")!,
      frame = ctx.createImageData(canvas.width, canvas.height),
      raw = atob(pixels);
    for (let i = 0, k = 0; i < raw.length; i += 3) {
      frame.data[k++] = raw.charCodeAt(i);
      frame.data[k++] = raw.charCodeAt(i + 1);
      frame.data[k++] = raw.charCodeAt(i + 2);
      frame.data[k++] = 255;
    }
    ctx.putImageData(frame, 0, 0);
    if (!panorama) return;
    let offset = 0;
    function draw(x: number) {
      offset = ((x % 720) + 720) % 720;
      ctx.putImageData(frame, offset, 0);
      ctx.putImageData(frame, offset - 720, 0);
    }
    let last = 0;
    canvas.onpointerdown = (e) => {
      last = e.clientX;
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      if (canvas.hasPointerCapture(e.pointerId)) {
        draw(offset + ((e.clientX - last) * 720) / canvas.clientWidth);
        last = e.clientX;
      }
    };
    canvas.onkeydown = (e) => {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        draw(offset + (e.key === "ArrowLeft" ? -30 : 30));
      }
    };
  }, [pixels, panorama]);
  return (
    <canvas
      key={String(panorama)}
      ref={ref}
      className={panorama ? "listing-pixels wide" : "listing-pixels"}
      width={panorama ? 720 : 480}
      height={panorama ? 360 : 320}
      tabIndex={panorama ? 0 : undefined}
      aria-label={panorama ? "پانوراما، برای چرخش بکشید یا از کلیدهای جهت استفاده کنید" : "تصویر اقامتگاه"}
    />
  );
}
export function Gallery({ stay, read, full = false }: { stay: Stay; read: Props["read"]; full?: boolean }) {
  const d = stay.details;
  const [index, choose] = useState(0),
    [photo, set] = useState(""),
    [error, fail] = useState(false),
    [retry, refresh] = useState(0);
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    if (!d) return;
    let active = true;
    set("");
    fail(false);
    reader.current<{ pixels: string }>("listing-photo?stayId=" + stay.id + "&index=" + index).then(
      (x) => {
        if (active) set(x.pixels);
      },
      () => {
        if (active) fail(true);
      },
    );
    return () => {
      active = false;
    };
  }, [index, stay.id, stay.version, retry, !!d]);
  if (!d) return <Photo i={stay.picture} />;
  const wide = index === d.photoCount;
  return (
    <div className={full ? "listing-gallery" : "photo listing-cover"}>
      {photo ? (
        <Pixels pixels={photo} panorama={wide} />
      ) : error ? (
        full ? (
          <button type="button" onClick={() => refresh(retry + 1)}>
            دریافت دوباره عکس
          </button>
        ) : (
          <span>تصویر در دسترس نیست</span>
        )
      ) : (
        <span>دریافت عکس…</span>
      )}
      {full && (
        <>
          {d.captions?.[index] && <p aria-live="polite">{d.captions[index]}</p>}
          <div className="listing-pages">
            {Array.from({ length: d.photoCount + Number(d.panorama) }, (_, i) => (
              <button type="button" key={i} aria-pressed={i === index} onClick={() => choose(i)}>
                {i === d.photoCount ? "پانوراما" : fa(i + 1)}
              </button>
            ))}
          </div>
          {wide && <small>برای چرخاندن نما تصویر را به طرفین بکشید.</small>}
          {d.baseCapacity > 0 && (
            <>
              <p>
                {d.subtype && d.subtype + " · "}
                {d.stars > 0 && fa(d.stars) + " ستاره به انتخاب میزبان · "}ظرفیت پایه {fa(d.baseCapacity)}{" "}
                نفر · {fa(d.bedrooms)} اتاق · {fa(d.beds)} تخت · {fa(d.baths)} سرویس بهداشتی
              </p>
            </>
          )}
          {d.address && (
            <p>
              نشانی خصوصی ‌ {d.address}{" "}
              {d.latitude != null && (
                <bdi>
                  {d.latitude}, {d.longitude}
                </bdi>
              )}
            </p>
          )}
        </>
      )}
    </div>
  );
}
