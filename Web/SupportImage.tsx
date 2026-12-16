"use client";
import { useState } from "react";
import type { Props } from "./ui";
export function Attachment({ read, url }: { read: Props["read"]; url: string }) {
  const [src, set] = useState(""),
    [error, fail] = useState("");
  return (
    <div>
      {src ? (
        <img src={src} alt="تصویر پیوست" />
      ) : (
        <button
          onClick={async () => {
            try {
              set("data:image/jpeg;base64," + (await read<string>(url)));
              fail("");
            } catch (e) {
              fail((e as Error).message);
            }
          }}
        >
          نمایش تصویر
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export async function jpeg(file: File) {
  if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 10485760)
    throw Error("تصویر JPG یا PNG حداکثر ۱۰ مگابایت انتخاب کنید.");
  const source = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    for (
      let scale = Math.min(1, 1200 / Math.max(source.width, source.height));
      scale > 0.001;
      scale *= 0.8
    ) {
      canvas.width = Math.max(1, Math.round(source.width * scale));
      canvas.height = Math.max(1, Math.round(source.height * scale));
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      const value = canvas.toDataURL("image/jpeg", 0.78).split(",")[1];
      if (value && value.length <= 49152) return value;
    }
    throw Error("تصویر کوچک‌تری انتخاب کنید.");
  } finally {
    source.close();
  }
}
