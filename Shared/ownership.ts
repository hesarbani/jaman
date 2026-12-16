export const documentKinds: Record<string, string> = {
  deed: "سند مالکیت",
  lease: "اجاره‌نامه",
  agency: "وکالت‌نامه",
  permit: "مجوز بهره‌برداری",
};
export function drawPage(canvas: HTMLCanvasElement, raw: string) {
  const ctx = canvas.getContext("2d")!,
    frame = ctx.createImageData(1000, 1200);
  for (let i = 0, k = 0; i < raw.length; i++) {
    const v = raw.charCodeAt(i);
    frame.data[k++] = v;
    frame.data[k++] = v;
    frame.data[k++] = v;
    frame.data[k++] = 255;
  }
  ctx.putImageData(frame, 0, 0);
}
