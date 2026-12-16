"use client";
import {Gallery} from "../../../../../Web/ListingGallery";
import { useEffect, useRef, useState } from "react";
import {
  FileCheck2,
  CloudUpload,
  LockKeyhole,
  History,
  RefreshCw,
  Trash2,
  House,
  Send,
  RotateCw,
} from "lucide-react";
import { type Props } from "../../../../../Web/ui";
import { fa, type Stay } from "../../../../../Shared/stays";
import { documentKinds, drawPage } from "../../../../../Shared/ownership";
import "./ownership.css";

const api = "host/ownership";
const statuses: Record<string, string> = {
  pending: "در انتظار بررسی",
  approved: "تأیید شده",
  rejected: "نیاز به اصلاح",
};
type Row = {
  id: string;
  kind: string;
  page: number;
  submittedUtc: string;
  reviewedUtc?: string;
  status: string;
  reason?: string;
};
type Result = { ready: boolean; items: Row[] };
const stamp = (v: string) =>
  new Date(v.replace(/Z?$/, "Z")).toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "medium",
    timeStyle: "short",
  });
type Read = Pick<Props, "read">;

async function prepare(file: File, rotation: number) {
  if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 8 * 1024 * 1024)
    throw Error("تصویر JPG یا PNG تا ۸ مگابایت انتخاب کنید.");
  const image = await createImageBitmap(file);
  try {
    const w = image.width,
      h = image.height;
    if (Math.min(w, h) < 500 || w * h > 26000000)
      throw Error("هر ضلع تصویر حداقل ۵۰۰ پیکسل و کل تصویر حداکثر ۲۶ مگاپیکسل باشد.");
    const canvas = document.createElement("canvas");
    canvas.width = 1000;
    canvas.height = 1200;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 1000, 1200);
    const scale = Math.min(1000 / (rotation % 2 ? h : w), 1200 / (rotation % 2 ? w : h));
    ctx.translate(500, 600);
    ctx.rotate((rotation * Math.PI) / 2);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, (-w * scale) / 2, (-h * scale) / 2, w * scale, h * scale);
    const rgba = ctx.getImageData(0, 0, 1000, 1200).data,
      bytes = new Uint8Array(1200000);
    for (let i = 0, k = 0; i < rgba.length; i += 4)
      bytes[k++] = Math.round(rgba[i] * 0.299 + rgba[i + 1] * 0.587 + rgba[i + 2] * 0.114);
    let raw = "";
    for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return raw;
  } finally {
    image.close();
  }
}
export default function Ownership({ data, read }: Read & Pick<Props, "data">) {
  const id = new URLSearchParams(location.search).get("stayId");
  const stays = data.stays,
    stay = id ? stays.find((x) => x.id === id) : stays[0];
  if (!stay)
    return (
      <section className="panel stack">
        <h3>{id ? "این اقامتگاه در فهرست شما نیست." : "برای ارسال مدرک ابتدا اقامتگاه را ثبت کنید."}</h3>
        <a href={id ? "/properties" : "/properties/new"} className="link">
          {id ? "اقامتگاه‌های من" : "افزودن اقامتگاه"}
        </a>
      </section>
    );
  return (
    <div dir="rtl" className="own stack">
      <section className="panel own-stay">
        <Gallery stay={stay} read={read}/>
        <label>
          <House /> انتخاب اقامتگاه
          <select
            name="stay"
            value={stay.id}
            onChange={(e) => location.assign("/host/ownership?stayId=" + e.target.value)}
          >
            {stays.map((s, i) => (
              <option key={s.id} value={s.id}>
                {fa(i + 1)}. {s.title} · {s.city}
              </option>
            ))}
          </select>
        </label>
        <div>
          <LockKeyhole />
          <p>
            تصویر فقط برای بررسی مالکیت به مدیر مجاز نمایش داده می‌شود و در صفحه عمومی اقامتگاه دیده
            نمی‌شود.
          </p>
        </div>
      </section>
      <Documents key={stay.id} stay={stay} read={read} />
    </div>
  );
}
import {ListSearch} from "../../../../../Web/ListFilters";
import {matchesList} from "../../../../../Shared/stays";
function Documents({ stay, read }: Read & { stay: Stay }) {
  const [q,search]=useState("");
  const [result, set] = useState<Result>(),
    [error, fail] = useState(""),
    [message, tell] = useState(""),
    [tick, refresh] = useState(0);
  const [kind, pick] = useState("deed"),
    [page, number] = useState(1),
    [busy, lock] = useState(false),
    [saving, save] = useState(false),
    [consent, agree] = useState(false);
  const [photo, show] = useState<{ file: File; raw: string; rotation: number }>();
  const preview = useRef<HTMLCanvasElement>(null),
    reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let live = true;
    fail("");
    reader.current<Result>(api + "?stayId=" + stay.id).then(
      (x) => {
        if (live) set(x);
      },
      (e) => {
        if (live) fail(e.message);
      },
    );
    return () => {
      live = false;
    };
  }, [stay.id, tick]);
  useEffect(() => {
    if (photo && preview.current) drawPage(preview.current, photo.raw);
  }, [photo]);
  useEffect(() => {
    if (!photo || saving) return;
    function guard(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [photo, saving]);
  const latest = result?.items.find((x) => x.kind === kind && x.page === page);
  const blocked = latest && latest.status !== "rejected";
  async function select(file?: File, rotation = 0) {
    agree(false);
    tell("");
    fail("");
    show(undefined);
    if (!file) return;
    lock(true);
    try {
      show({ file, rotation, raw: await prepare(file, rotation) });
    } catch (e) {
      fail(
        e instanceof DOMException ? "تصویر خوانده نشد. یک فایل سالم انتخاب کنید." : (e as Error).message,
      );
    } finally {
      lock(false);
    }
  }
  return (
    <div className="own-columns">
      <form
        className="panel stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!consent || !photo || busy || saving || blocked || !result?.ready) return;
          save(true);
          fail("");
          try {
            await read(api, { stayId: stay.id, kind, page, pixels: btoa(photo.raw), consent }, "PUT");
            show(undefined);
            agree(false);
            set(undefined);
            refresh((x) => x + 1);
            tell(documentKinds[kind] + "، صفحه " + fa(page) + " برای بررسی ارسال شد.");
          } catch (e) {
            fail((e as Error).message);
          } finally {
            save(false);
          }
        }}
      >
        <h3>
          <FileCheck2 />
          بارگذاری مدرک
        </h3>
        <div className="own-fields">
          <label>
            نوع مدرک
            <select
              name="kind"
              disabled={saving}
              value={kind}
              onChange={(e) => {
                pick(e.target.value);
                number(1);
                agree(false);
                tell("");
              }}
            >
              {Object.entries(documentKinds).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            شماره صفحه
            <select
              name="page"
              disabled={saving}
              value={page}
              onChange={(e) => {
                number(+e.target.value);
                agree(false);
                tell("");
              }}
            >
              {Array.from({ length: 10 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {fa(i + 1)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {message && <div role="status">{message}</div>}
        {error && <div role="alert">{error}</div>}
        {!result ? (
          <p>{error ? "برای تلاش مجدد، سوابق را تازه کنید." : "در حال دریافت سوابق…"}</p>
        ) : !result.ready ? (
          <p>امکان نگهداری امن مدارک فعلاً فراهم نیست.</p>
        ) : blocked ? (
          <div className="own-info">
            این صفحه {statuses[latest.status]} است. برای ارسال صفحه دیگر شماره صفحه را تغییر دهید.
          </div>
        ) : (
          <>
            {latest?.reason && <div className="own-error">دلیل رد قبلی · {latest.reason}</div>}
            <p>
              هر صفحه را جداگانه بفرستید. چهار گوشه مدرک، نام، نشانی، مهر و امضا باید در پیش‌نمایش خوانا
              باشند.
            </p>
            {photo ? (
              <>
                <canvas ref={preview} width="1000" height="1200" aria-label="پیش‌نمایش مدرک مالکیت" />
                <div className="own-actions">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => select(photo.file, (photo.rotation + 1) % 4)}
                  >
                    <RotateCw />
                    چرخش تصویر
                  </button>
                  <button type="button" className="danger" disabled={saving} onClick={() => select()}>
                    <Trash2 />
                    حذف تصویر
                  </button>
                </div>
              </>
            ) : (
              <label className="own-file">
                <CloudUpload />
                <b>{busy ? "در حال آماده‌سازی…" : "انتخاب تصویر مدرک"}</b>
                <small>JPG یا PNG تا ۸ مگابایت · حداقل ۵۰۰ × ۵۰۰ پیکسل</small>
                <input
                  type="file"
                  accept="image/jpeg,image/png"
                  disabled={busy || saving}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void select(f);
                  }}
                />
              </label>
            )}
            <small>
              نسخه سیاه‌وسفید پیش‌نمایش بدون مشخصات فایل اصلی ذخیره می‌شود. از ارسال مدارک هویتی در این بخش
              خودداری کنید.
            </small>
            <label className="own-consent">
              <input
                name="consent"
                type="checkbox"
                required
                disabled={!photo || saving}
                checked={consent}
                onChange={(e) => agree(e.target.checked)}
              />
              اصالت و تعلق این مدرک به «{stay.title}» را تأیید می‌کنم و اجازه بررسی آن را می‌دهم.
            </label>
            <button type="submit" className="primary" disabled={!consent || !photo || busy || saving}>
              <Send />
              {saving ? "در حال ارسال…" : latest ? "ارسال نسخه اصلاح‌شده" : "ارسال برای بررسی"}
            </button>
          </>
        )}
      </form>
      <section className="panel stack own-history">
        <div className="own-actions">
          <h3>
            <History />
            سوابق این اقامتگاه
          </h3>
          <button
            type="button"
            aria-label="تازه‌سازی سوابق"
            disabled={saving || busy}
            onClick={() => refresh((x) => x + 1)}
          >
            <RefreshCw />
          </button>
        </div>
        {result && !result.items.length && (
          <div className="own-empty">
            <FileCheck2 />
            <b>هنوز مدرکی ارسال نشده است.</b>
            <p>پس از ارسال، وضعیت هر صفحه و نتیجه بررسی آن را اینجا می‌بینید.</p>
          </div>
        )}
        {result&&result.items.length>0&&<ListSearch label="جست‌وجوی نوع مدرک، وضعیت یا کد پیگیری" value={q} onChange={search}/>}
        {result?.items.filter(r=>matchesList(q,documentKinds[r.kind],statuses[r.status],r.reason,r.id)).map((r) => (
          <article key={r.id} className="stack">
            <div className="own-actions">
              <b>
                {documentKinds[r.kind]} · صفحه {fa(r.page)}
              </b>
              <span className={r.status}>{statuses[r.status]}</span>
            </div>
            <small>
              ارسال ‌ {stamp(r.submittedUtc)} {r.reviewedUtc && " · بررسی ‌ " + stamp(r.reviewedUtc)}
            </small>
            {r.reason && <p className="own-error">{r.reason}</p>}
            <small>
              کد پیگیری ‌ <bdi>{r.id}</bdi>
            </small>
          </article>
        ))}
      </section>
    </div>
  );
}
