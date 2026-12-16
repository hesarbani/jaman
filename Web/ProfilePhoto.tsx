"use client";
import { useEffect, useRef } from "react";
export function Portrait({ image, name }: { image?: string | null; name: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!image || !ref.current) return;
    const ctx = ref.current.getContext("2d")!,
      frame = ctx.createImageData(96, 96),
      raw = atob(image);
    for (let i = 0, k = 0; i < raw.length; i += 3) {
      frame.data[k++] = raw.charCodeAt(i);
      frame.data[k++] = raw.charCodeAt(i + 1);
      frame.data[k++] = raw.charCodeAt(i + 2);
      frame.data[k++] = 255;
    }
    ctx.putImageData(frame, 0, 0);
  }, [image]);
  return image ? (
    <canvas ref={ref} className="op-photo" width="96" height="96" aria-label="عکس پروفایل" />
  ) : (
    <span className="op-photo" aria-hidden="true">
      {name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((x) => x[0])
        .join(" ")}
    </span>
  );
}
export async function loadPhoto(file: File) {
  if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 5242880)
    throw Error("یک تصویر JPG یا PNG تا ۵ مگابایت انتخاب کنید.");
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    if (side < 96 || bitmap.width * bitmap.height > 26000000)
      throw Error("طول و عرض عکس باید حداقل ۹۶ پیکسل باشد و تصویر حداکثر ۲۶ مگاپیکسل باشد.");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 96, 96);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 96, 96);
    const pixels = ctx.getImageData(0, 0, 96, 96).data;
    let raw = "";
    for (let i = 0; i < pixels.length; i += 4)
      raw += String.fromCharCode(pixels[i], pixels[i + 1], pixels[i + 2]);
    return btoa(raw);
  } finally {
    bitmap.close();
  }
}
