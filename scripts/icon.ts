// Draws the app icons as PNG files with no image library: a field, a body, a lure and a few lights.
import { deflateSync } from "node:zlib";

function crc(buf: Uint8Array) {
  let c = ~0;
  for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return ~c >>> 0;
}
function chunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  v.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
  return out;
}
function png(n: number, px: Float32Array) {
  const raw = new Uint8Array(n * (n * 3 + 1));
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n * 3; x++) raw[y * (n * 3 + 1) + 1 + x] = Math.min(255, Math.round(255 * (1 - Math.exp(-px[y * n * 3 + x] * 1.6))));
  const head = new Uint8Array(13), v = new DataView(head.buffer);
  v.setUint32(0, n); v.setUint32(4, n); head[8] = 8; head[9] = 2;
  return Buffer.concat([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", new Uint8Array())]);
}
function hue(h: number): [number, number, number] {
  const f = (k: number) => { const a = (k + h / 60) % 6; return 1 - Math.max(0, Math.min(a, 4 - a, 1)); };
  return [f(5), f(3), f(1)];
}

function draw(n: number) {
  const px = new Float32Array(n * n * 3);
  const add = (x: number, y: number, r: number, c: [number, number, number], a: number) => {
    for (let j = Math.max(0, Math.floor((y - r) * n)); j < Math.min(n, (y + r) * n); j++)
      for (let i = Math.max(0, Math.floor((x - r) * n)); i < Math.min(n, (x + r) * n); i++) {
        const d = Math.hypot(i / n - x, j / n - y) / r;
        if (d >= 1) continue;
        const g = a * (1 - d) ** 2, o = (j * n + i) * 3;
        px[o] += c[0] * g; px[o + 1] += c[1] * g; px[o + 2] += c[2] * g;
      }
  };
  const line = (x0: number, y0: number, x1: number, y1: number, c: [number, number, number], a: number) => {
    for (let t = 0; t <= 1; t += 0.5 / n) add(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 0.012, c, a);
  };
  // background flow
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = i / n, v = j / n, w = Math.sin(u * 5 + Math.sin(v * 4) * 1.6) + Math.sin(v * 6 + u * 3);
    const c = hue(200 + w * 70), o = (j * n + i) * 3;
    for (let k = 0; k < 3; k++) px[o + k] = c[k] * 0.07 * (1 + 0.5 * w);
  }
  const lights: [number, number, number][] = [[0.24, 0.3, 40], [0.36, 0.2, 95], [0.2, 0.52, 150], [0.4, 0.42, 300], [0.3, 0.72, 200], [0.74, 0.74, 20], [0.8, 0.3, 260], [0.62, 0.2, 60]];
  const links = [[0, 1], [0, 2], [1, 3], [2, 3], [2, 4]];
  for (const [a, b] of links) line(lights[a][0], lights[a][1], lights[b][0], lights[b][1], hue(lights[a][2]), 0.09);
  for (const [x, y, h] of lights) { add(x, y, 0.09, hue(h), 0.9); add(x, y, 0.025, [1, 1, 1], 2.5); }
  // body, tether, lure
  line(0.5, 0.56, 0.7, 0.47, [1, 0.8, 0.6], 0.07);
  for (const r of [0.1, 0.07]) for (let a = 0; a < 6.283; a += 0.4 / (r * n)) add(0.7 + Math.cos(a) * r, 0.47 + Math.sin(a) * r, 0.008, [1, 0.7, 0.4], 0.35);
  add(0.7, 0.47, 0.03, [1, 1, 1], 3);
  add(0.5, 0.56, 0.2, [1, 0.75, 0.5], 0.9);
  add(0.5, 0.56, 0.07, [1, 1, 1], 4);
  return png(n, px);
}

for (const n of [180, 192, 512]) await Bun.write(`icon-${n}.png`, draw(n));
console.log("icons written");
