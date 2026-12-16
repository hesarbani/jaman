"use client";
import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CloudUpload,
  Expand,
  Images,
  RefreshCw,
  Star,
  Trash2,
  Undo2,
  X,
  ScanLine,
} from "lucide-react";
import { fa } from "../../../../Shared/stays";
import { Pixels } from "../../../../Web/ListingGallery";
import { encode } from "./encode";
import "./gallery.css";

export type Album = { photos: string[]; panorama: string; captions: string[] };
type Input = { value: Album; disabled: boolean; lock: (v: boolean) => void; onChange: (v: Album) => void };
export default function GalleryEditor({ value, disabled, lock, onChange }: Input) {
  const { photos, panorama, captions } = value;
  const [index, select] = useState(0),
    [error, fail] = useState(""),
    [progress, notify] = useState(""),
    [hover, highlight] = useState(false);
  const [undo, remember] = useState<{ value: Album; index: number }>();
  const [zoom, open] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const total = photos.length + Number(!!panorama),
    active = Math.max(0, Math.min(index, total - 1));
  const wide = !!panorama && active === photos.length,
    src = wide ? panorama : photos[active];
  const label = wide ? "پانورامای ۳۶۰ درجه" : active === 0 ? "تصویر اصلی" : "تصویر " + fa(active + 1);
  function commit(next: Album, n: number) {
    remember({ value, index: active });
    fail("");
    select(Math.max(0, n));
    onChange(next);
  }
  function move(from: number, to: number) {
    if (disabled || from === to || from < 0 || to < 0 || to >= photos.length || from >= photos.length)
      return;
    const reorder = (items: string[]) => {
      const out = [...items];
      out.splice(to, 0, ...out.splice(from, 1));
      return out;
    };
    commit({ ...value, photos: reorder(photos), captions: reorder(captions) }, to);
  }
  function remove() {
    if (wide) return commit({ ...value, panorama: "" }, photos.length - 1);
    if (photos.length === 1 && panorama) {
      fail("ابتدا پانوراما را حذف کنید یا عکس دیگری اضافه کنید.");
      return;
    }
    commit(
      {
        ...value,
        photos: photos.filter((_, i) => i !== active),
        captions: captions.filter((_, i) => i !== active),
      },
      Math.min(active, photos.length - 2),
    );
  }
  async function upload(files: File[], mode: "add" | "replace" | "wide") {
    if (disabled || !files.length) return;
    if (mode === "add" && files.length + photos.length > 4) {
      fail("حداکثر ۴ عکس می‌توانید اضافه کنید.");
      return;
    }
    if (mode === "wide" && !photos.length) {
      fail("ابتدا یک عکس اصلی اضافه کنید.");
      return;
    }
    lock(true);
    fail("");
    try {
      const loaded: string[] = [];
      for (const file of files) {
        notify("آماده‌سازی تصویر " + fa(loaded.length + 1) + " از " + fa(files.length));
        loaded.push(await encode(file, mode === "wide"));
      }
      if (mode === "wide") return commit({ ...value, panorama: loaded[0] }, photos.length);
      const combined =
        mode === "replace" ? photos.map((s, i) => (i === active ? loaded[0] : s)) : [...photos, ...loaded];
      if (new Set(combined).size !== combined.length)
        throw Error("عکس تکراری است. فایل دیگری انتخاب کنید.");
      commit(
        {
          ...value,
          photos: combined,
          captions:
            mode === "replace"
              ? captions.map((s, i) => (i === active ? "" : s))
              : [...captions, ...loaded.map(() => "")],
        },
        mode === "replace" ? active : photos.length,
      );
    } catch (e) {
      fail(
        e instanceof DOMException ? "تصویر خوانده نشد. یک فایل سالم انتخاب کنید." : (e as Error).message,
      );
    } finally {
      notify("");
      lock(false);
    }
  }
  const input = (mode: "add" | "replace" | "wide") => (
    <input
      type="file"
      name={mode === "add" ? "images" : mode === "wide" ? "panorama" : "replace"}
      disabled={disabled}
      multiple={mode === "add"}
      accept="image/png,image/jpeg,image/webp"
      onChange={(e) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = "";
        void upload(files, mode);
      }}
    />
  );
  const controls = (
    <div className="ge-actions">
      <button
        type="button"
        disabled={active === 0}
        onClick={() => select(active - 1)}
        aria-label="تصویر قبلی"
      >
        <ArrowRight />
      </button>
      <span>
        {fa(active + 1)} از {fa(total)}
      </span>
      <button
        type="button"
        disabled={active + 1 >= total}
        onClick={() => select(active + 1)}
        aria-label="تصویر بعدی"
      >
        <ArrowLeft />
      </button>
    </div>
  );
  return (
    <div className="ge stack">
      <div className="ge-bar">
        <b>
          <Images /> تصاویر اقامتگاه ‌ {fa(photos.length)} از ۴
        </b>
        <button
          type="button"
          className="ge-undo"
          disabled={!undo || disabled}
          onClick={() => {
            if (undo) {
              onChange(undo.value);
              select(undo.index);
              remember(undefined);
              fail("");
            }
          }}
        >
          <Undo2 />
          بازگردانی آخرین تغییر
        </button>
      </div>
      {error && <div role="alert">{error}</div>}
      {progress && <div role="status">{progress}</div>}
      <div className="ge-grid">
        <div className="stack">
          {src && (
            <div className="ge-main lw-cover">
              <Pixels pixels={src} panorama={wide} />
              <b>{label}</b>
              <button
                type="button"
                aria-label="نمایش بزرگ"
                onClick={() => {
                  open(true);
                  dialog.current?.showModal();
                }}
              >
                <Expand />
              </button>
            </div>
          )}
          {photos.length < 4 && (
            <label
              className={"ge-input ge-drop" + (hover ? " ge-hover" : "")}
              onDragOver={(e) => {
                e.preventDefault();
                highlight(true);
              }}
              onDragLeave={() => highlight(false)}
              onDrop={(e) => {
                e.preventDefault();
                highlight(false);
                void upload(Array.from(e.dataTransfer.files), "add");
              }}
            >
              <CloudUpload />
              <strong>انتخاب عکس‌ها</strong>
              <small>یا فایل‌ها را اینجا رها کنید</small>
              {input("add")}
            </label>
          )}
          {src && (
            <div className="ge-strip">
              {[...photos, ...(panorama ? [panorama] : [])].map((p, i) => (
                <button
                  type="button"
                  key={i}
                  disabled={disabled}
                  aria-pressed={i === active}
                  aria-label={i === photos.length ? "پانوراما" : "عکس " + fa(i + 1)}
                  onClick={() => select(i)}
                  draggable={i < photos.length}
                  onDragStart={(e) => e.dataTransfer.setData("application/x-jaman-photo", String(i))}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const n = e.dataTransfer.getData("application/x-jaman-photo");
                    if (/^[0-3]$/.test(n)) move(Number(n), i);
                  }}
                >
                  {i === photos.length ? <ScanLine /> : <Pixels pixels={p} />}
                  <span>{i === photos.length ? "۳۶۰°" : i === 0 ? "★" : fa(i + 1)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="stack ge-options">
          {src ? (
            <>
              <div className="ge-bar">
                <b>{label}</b>
                {controls}
              </div>
              {!wide && (
                <>
                  <label>
                    توضیح عکس (اختیاری)
                    <input
                      type="text"
                      name="caption"
                      maxLength={120}
                      placeholder="مثلاً نشیمن رو به حیاط"
                      value={captions[active] ?? ""}
                      onChange={(e) => {
                        const text = e.target.value;
                        commit(
                          {
                            ...value,
                            captions: photos.map((_, i) => (i === active ? text : (captions[i] ?? ""))),
                          },
                          active,
                        );
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="ge-feature"
                    onClick={() => move(active, 0)}
                    disabled={active === 0}
                  >
                    <Star />
                    {active === 0 ? "عکس اصلی آگهی" : "انتخاب به‌عنوان عکس اصلی"}
                  </button>
                  <div className="ge-actions">
                    <button type="button" disabled={active === 0} onClick={() => move(active, active - 1)}>
                      <ArrowRight />
                      یک جایگاه قبل
                    </button>
                    <button
                      type="button"
                      disabled={active >= photos.length - 1}
                      onClick={() => move(active, active + 1)}
                    >
                      یک جایگاه بعد
                      <ArrowLeft />
                    </button>
                  </div>
                </>
              )}
              {wide && <p>با کشیدن تصویر به طرفین، نمای پانوراما را بچرخانید.</p>}
              <div className="ge-actions">
                <label className="ge-input">
                  <RefreshCw />
                  جایگزینی{input(wide ? "wide" : "replace")}
                </label>
                <button type="button" className="danger" onClick={remove}>
                  <Trash2 />
                  {wide ? "حذف پانوراما" : "حذف عکس"}
                </button>
              </div>
            </>
          ) : (
            <div className="ge-guide">
              <b>انتخاب تصویر اصلی</b>
              <p>
                اولین عکس روی کارت اقامتگاه دیده می‌شود. از یک عکس روشن و افقی استفاده کنید. می‌توانید ترتیب
                عکس‌ها را با کشیدن یا دکمه‌های جابه‌جایی تغییر دهید.
              </p>
            </div>
          )}
          <small>
            JPG، PNG یا WebP تا ۸ مگابایت برای هر عکس. حداقل ۴۸۰ × ۳۲۰ پیکسل. برش وسط عکس در پیش‌نمایش مشخص
            است.
          </small>
          {!panorama && !!photos.length && (
            <>
              <label className="ge-input ge-feature">
                <ScanLine />
                افزودن پانورامای ۳۶۰ درجه{input("wide")}
              </label>
              <small>نسبت ۲ به ۱، حداقل ۷۲۰ × ۳۶۰ پیکسل</small>
            </>
          )}
        </div>
      </div>
      <dialog onClose={() => open(false)} ref={dialog} aria-label="پیش‌نمایش گالری">
        {zoom && src && (
          <>
            <div className="ge-bar">
              <b>{label}</b>
              <button type="button" aria-label="بستن" onClick={() => dialog.current?.close()}>
                <X />
              </button>
            </div>
            <Pixels pixels={src} panorama={wide} />
            <div className="ge-bar">
              <p>{!wide && captions[active]}</p>
              {controls}
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
