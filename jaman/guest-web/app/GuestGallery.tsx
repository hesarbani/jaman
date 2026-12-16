"use client";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Expand,
  ImageOff,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Pixels } from "../../../Web/ListingGallery";
import { Photo, type Props } from "../../../Web/ui";
import { fa, type Stay } from "../../../Shared/stays";
import reference from "../../../Documentation/Web-User/4.png";
import "./guest-gallery.css";

type Source = { stay: Stay; read: Props["read"]; demo: boolean };
type Frame = string | null | undefined;

// Keep decoded frame inputs scoped to one published version and one mounted gallery.
function useAlbum({ stay, read }: Source, amount: number) {
  const [frames, set] = useState<Frame[]>([]);
  const [attempt, refresh] = useState(0);
  const reader = useRef(read);
  const cache = useRef(new Map<number, Promise<string>>());
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let alive = true;
    for (let i = 0; i < amount; i++) {
      let task = cache.current.get(i);
      if (!task) {
        task = reader
          .current<{ pixels: string }>("listing-photo?stayId=" + encodeURIComponent(stay.id) + "&index=" + i)
          .then(({ pixels }) => {
            const bytes = i === stay.details?.photoCount ? 720 * 360 * 3 : 480 * 320 * 3;
            if (
              typeof pixels !== "string" ||
              pixels.length !== (bytes / 3) * 4 ||
              !/^[a-zA-Z0-9+/]+$/.test(pixels)
            )
              throw Error("Invalid frame");
            return pixels;
          });
        cache.current.set(i, task);
      }
      function save(value: Frame) {
        if (alive)
          set((prev) => {
            const next = prev.slice();
            next[i] = value;
            return next;
          });
      }
      task.then(save, () => save(null));
    }
    return () => {
      alive = false;
    };
  }, [amount, attempt, stay.id, stay.details?.photoCount]);
  function retry(i: number) {
    cache.current.delete(i);
    set((prev) => {
      const next = prev.slice();
      next[i] = undefined;
      return next;
    });
    refresh((x) => x + 1);
  }
  return { frames, retry };
}

export function GuestCover(props: Source & { visit: () => void }) {
  return <Cover key={props.stay.id + props.stay.version} {...props} />;
}
function Cover(props: Source & { visit: () => void }) {
  const { stay, visit, demo } = props;
  const el = useRef<HTMLButtonElement>(null);
  const [visible, show] = useState(false);
  const count = stay.details?.photoCount || 0;
  useEffect(() => {
    if (!count || !el.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          show(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(el.current);
    return () => observer.disconnect();
  }, [count]);
  const frame = useAlbum(props, visible && count ? 1 : 0).frames[0];
  return (
    <button
      type="button"
      className="gg-cover"
      ref={el}
      onClick={visit}
      aria-label={"مشاهده تصاویر و جزئیات " + stay.title}
    >
      {!count && process.env.NODE_ENV === "development" && demo ? (
        <>
          <Photo i={stay.picture} />
          <small>عکس نمونه</small>
        </>
      ) : (
        <div className="photo listing-cover">
          {frame ? (
            <Pixels pixels={frame} />
          ) : !count || frame === null ? (
            <div className="gg-missing">
              <ImageOff />
              {count ? "عکس در دسترس نیست" : "بدون عکس"}
            </div>
          ) : (
            "دریافت عکس…"
          )}
          {frame && (
            <small>
              <Camera />
              {fa(count + Number(!!stay.details?.panorama))}
            </small>
          )}
        </div>
      )}
    </button>
  );
}

type GalleryProps = Source & { actions?: React.ReactNode; host?: string; mosaic?: boolean };
export default function GuestGallery(props: GalleryProps) {
  const sample = !props.stay.details?.photoCount;
  if (sample && (process.env.NODE_ENV === "production" || !props.demo))
    return (
      <section className="gg-empty">
        <ImageOff />
        هنوز عکسی برای این اقامتگاه ثبت نشده است.
      </section>
    );
  return <Album key={props.stay.id + props.stay.version} {...props} sample={sample} />;
}

// The five demo frames come from the supplied guest design. Production only uses published photos.
function Sample({ index }: { index: number }) {
  const x = [180, 258, 338, 418][index - 1];
  return (
    <div
      className={"gg-example" + (index === 0 ? " gg-hero" : "")}
      style={{
        backgroundImage: "url(" + reference.src + ")",
        backgroundPosition:
          index === 0 ? "67% 19%" : (100 * x) / (580 - 70) + "% " + (100 * 224) / (635 - 44) + "%",
      }}
    />
  );
}

function Album(props: GalleryProps & { sample: boolean }) {
  const { stay, actions, host, mosaic } = props,
    sample = process.env.NODE_ENV === "development" && props.sample,
    d = stay.details;
  const photos = sample ? 5 : d!.photoCount;
  const total = photos + Number(!sample && !!d?.panorama);
  const { frames, retry } = useAlbum(props, sample ? 0 : total);
  const [index, set] = useState(0),
    [expanded, expand] = useState(false),
    [zoom, magnify] = useState(false);
  const box = useRef<HTMLDialogElement>(null);
  const start = useRef<[number, number] | null>(null);
  const wide = index === photos;
  const caption = sample
    ? "نمونه طرح جامان، این تصاویر متعلق به اقامتگاه نیستند"
    : wide
      ? "پانوراما"
      : d?.captions?.[index] || "";
  function choose(i: number) {
    set((i + total) % total);
    magnify(false);
  }
  function keys(e: KeyboardEvent) {
    if (e.key === "Escape" && expanded) {
      e.stopPropagation();
      return;
    }
    if ((wide && e.target instanceof HTMLCanvasElement) || zoom) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      e.stopPropagation();
      choose(index + (e.key === "ArrowLeft" ? 1 : -1));
    }
  }
  useEffect(() => {
    if (expanded)
      box.current
        ?.querySelector(".gg-strip [aria-pressed=true]")
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [expanded, index]);
  function open(i = 0) {
    choose(i);
    box.current?.showModal();
    expand(true);
  }
  function display(big: boolean) {
    return (
      <>
        <div className="gg-stage">
          <div
            key={index}
            className={"gg-image" + (zoom && big ? " gg-zoom" : "")}
            onTouchStart={(e) => {
              const t = e.touches[0];
              start.current = !wide && !zoom && e.touches.length === 1 ? [t.clientX, t.clientY] : null;
            }}
            onTouchEnd={(e) => {
              const t = e.changedTouches[0],
                a = start.current;
              start.current = null;
              if (!a || !t) return;
              const dx = t.clientX - a[0];
              if (Math.abs(dx) > 45 && Math.abs(dx) > 1.5 * Math.abs(t.clientY - a[1]))
                choose(index + (dx > 0 ? 1 : -1));
            }}
          >
            {sample ? (
              <Sample index={index} />
            ) : frames[index] ? (
              <Pixels pixels={frames[index]!} panorama={wide} />
            ) : frames[index] === null ? (
              <div className="gg-missing" role="alert">
                <ImageOff />
                دریافت تصویر ممکن نشد
                <button type="button" onClick={() => retry(index)}>
                  <RotateCw />
                  دریافت دوباره عکس
                </button>
              </div>
            ) : (
              <div role="status">دریافت عکس…</div>
            )}
          </div>
          {!zoom && total > 1 && (
            <>
              <button
                type="button"
                className="gg-prev"
                aria-label="عکس قبلی"
                onClick={() => choose(index - 1)}
              >
                <ChevronRight />
              </button>
              <button
                type="button"
                className="gg-next"
                aria-label="عکس بعدی"
                onClick={() => choose(index + 1)}
              >
                <ChevronLeft />
              </button>
            </>
          )}
          <span className="gg-count" aria-live="polite">
            <Camera />
            {fa(index + 1)} از {fa(total)}
          </span>
          {!big ? (
            <button className="gg-open" type="button" onClick={() => open(index)}>
              <Expand />
              مشاهده همه
            </button>
          ) : !wide && (sample || frames[index]) ? (
            <button
              className="gg-open"
              type="button"
              aria-label={zoom ? "اندازه اصلی" : "بزرگ‌نمایی عکس"}
              onClick={() => magnify(!zoom)}
            >
              {zoom ? <ZoomOut /> : <ZoomIn />}
            </button>
          ) : null}
        </div>
        <div className="gg-strip">
          {Array.from({ length: total }, (_, i) => (
            <button
              type="button"
              key={i}
              aria-pressed={i === index}
              aria-label={i === photos ? "پانوراما" : "عکس " + fa(i + 1)}
              onClick={() => choose(i)}
            >
              {sample ? (
                <Sample index={i} />
              ) : i === photos ? (
                <>
                  <RotateCw />
                  پانوراما
                </>
              ) : frames[i] ? (
                <Pixels pixels={frames[i]!} />
              ) : frames[i] === null ? (
                <ImageOff />
              ) : (
                fa(i + 1)
              )}
            </button>
          ))}
        </div>
        <div className="gg-caption" aria-live="polite">
          {caption}
          {wide && " · برای چرخاندن نما تصویر را به طرفین بکشید."}
        </div>
      </>
    );
  }
  return (
    <section className="listing-gallery gg" aria-label={"گالری تصاویر " + stay.title} onKeyDown={keys}>
      {mosaic ? (
        <div className="gg-mosaic" data-size={Math.min(5, photos)}>
          {Array.from({ length: Math.min(5, photos) }, (_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => open(i)}
              aria-label={"نمایش عکس " + fa(i + 1) + (d?.captions?.[i] ? "، " + d.captions[i] : "")}
            >
              {sample ? (
                <Sample index={i} />
              ) : frames[i] ? (
                <Pixels pixels={frames[i]!} />
              ) : frames[i] === null ? (
                <ImageOff />
              ) : (
                "دریافت عکس…"
              )}
            </button>
          ))}
          {sample && <small>تصاویر نمونه</small>}
          <button className="gg-all" onClick={() => open()}>
            <Expand />
            مشاهده همه‌ی تصاویر
          </button>
        </div>
      ) : (
        display(false)
      )}
      <dialog
        className="gg-dialog"
        ref={box}
        aria-label="نمایش بزرگ تصاویر"
        onClose={() => {
          expand(false);
          magnify(false);
        }}
      >
        <header>
          <button type="button" aria-label="بستن گالری" onClick={() => box.current?.close()}>
            <X />
          </button>
          <div>
            <strong>{stay.title}</strong>
            <small>{sample ? "تصاویر نمونه" : host && "به میزبانی " + host}</small>
          </div>
          {actions}
        </header>
        {expanded && display(true)}
      </dialog>
      {!mosaic && !sample && d && d.baseCapacity > 0 && (
        <p>
          {d.subtype && d.subtype + " · "}
          {d.stars > 0 && fa(d.stars) + " ستاره به انتخاب میزبان · "}ظرفیت پایه {fa(d.baseCapacity)} نفر ·{" "}
          {fa(d.bedrooms)} اتاق · {fa(d.beds)} تخت · {fa(d.baths)} سرویس بهداشتی
        </p>
      )}
    </section>
  );
}
