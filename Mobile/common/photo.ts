import { toByteArray, fromByteArray } from "base64-js";
// The listing API sends packed RGB24. Wrap in lossless PNG for both native image decoders.
const table = Uint32Array.from({ length: 256 }, (_, i) => {
  let crc = i;
  for (let b = 0; b < 8; b++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  return crc >>> 0;
});
function push32(target: Uint8Array, at: number, n: number) {
  new DataView(target.buffer, target.byteOffset, target.byteLength).setUint32(at, n);
}
export function photoUri(pixels: string, wide = false) {
  const width = wide ? 720 : 480,
    height = wide ? 360 : 320,
    stride = width * 3;
  if (pixels.length !== ((stride * height) / 3) * 4 || !/^[a-zA-Z0-9+/]+$/.test(pixels))
    throw Error("تصویر نامعتبر است");
  const rgb = toByteArray(pixels),
    scan = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) scan.set(rgb.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  const stream = new Uint8Array(scan.length + Math.ceil(scan.length / 65535) * 5 + 6);
  stream.set([120, 1]);
  let at = 2,
    a = 1,
    b = 0;
  for (let offset = 0; offset < scan.length; offset += 65535) {
    const n = Math.min(65535, scan.length - offset);
    stream.set([offset + n === scan.length ? 1 : 0, n, n >>> 8, ~n, ~n >>> 8], at);
    stream.set(scan.subarray(offset, offset + n), at + 5);
    at += 5 + n;
  }
  for (let i = 0; i < scan.length; i++) {
    a = (a + scan[i]) % 65521;
    b = (b + a) % 65521;
  }
  push32(stream, at, (b << 16) | a);
  const png = new Uint8Array(57 + stream.length);
  png.set([137, 80, 78, 71, 13, 10, 26, 10]);
  at = 8;
  function chunk(tag: string, data: Uint8Array) {
    push32(png, at, data.length);
    at += 4;
    const start = at;
    for (const c of tag) png[at++] = c.charCodeAt(0);
    png.set(data, at);
    at += data.length;
    let crc = -1;
    for (let i = start; i < at; i++) crc = (crc >>> 8) ^ table[(crc ^ png[i]) & 255];
    push32(png, at, ~crc);
    at += 4;
  }
  const header = new Uint8Array(13);
  push32(header, 0, width);
  push32(header, 4, height);
  header.set([8, 2], 8);
  chunk("IHDR", header);
  chunk("IDAT", stream);
  chunk("IEND", new Uint8Array(0));
  return "data:image/png;base64," + fromByteArray(png);
}
