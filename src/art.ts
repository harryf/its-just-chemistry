// Small drawings: the three doors on the start screen, the personal shape, the share card.
import { Profile, TRAITS } from "./chem";

type G = CanvasRenderingContext2D;

export function hueOf(p: Profile) {
  let h = 0;
  TRAITS.forEach((k, i) => (h += p[k] * (i + 1) * 47));
  return h % 360;
}

// Eight dials as one closed shape. The same answers always give the same shape.
export function sigil(g: G, cx: number, cy: number, R: number, p: Profile, t: number) {
  const h = hueOf(p), n = TRAITS.length;
  const pts = TRAITS.map((k, i) => {
    const a = (i / n) * 6.283 - 1.571 + t * 0.12;
    const r = R * (0.3 + 0.7 * p[k]) * (1 + 0.035 * Math.sin(t * 1.7 + i * 1.3));
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });
  const shape = (k: number) => {
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = pts[i % n], b = pts[(i + 1) % n];
      const mx = cx + ((a[0] + b[0]) / 2 - cx) * k, my = cy + ((a[1] + b[1]) / 2 - cy) * k;
      if (i === 0) g.moveTo(mx, my);
      else g.quadraticCurveTo(cx + (a[0] - cx) * k, cy + (a[1] - cy) * k, mx, my);
    }
    g.closePath();
  };
  g.save();
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 4; i++) {
    const k = 1 - i * 0.22;
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R * k);
    gr.addColorStop(0, `hsla(${h + i * (20 + 60 * p.vivid)},95%,62%,.05)`);
    gr.addColorStop(1, `hsla(${h + i * (20 + 60 * p.vivid)},95%,58%,.4)`);
    g.fillStyle = gr;
    shape(k); g.fill();
  }
  g.lineWidth = Math.max(1.5, R * 0.018);
  g.strokeStyle = "rgba(255,255,255,.9)";
  shape(1); g.stroke();
  g.fillStyle = "#fff";
  for (const q of pts) { g.beginPath(); g.arc(q[0], q[1], R * 0.03, 0, 6.283); g.fill(); }
  g.beginPath(); g.arc(cx, cy, R * 0.05, 0, 6.283); g.fill();
  g.restore();
}

function mark(g: G, s: number, kind: "T" | "E" | "?") {
  g.save();
  g.strokeStyle = "#fff"; g.fillStyle = "#fff";
  g.lineWidth = s * 0.05; g.lineCap = "round"; g.lineJoin = "round";
  g.shadowColor = "rgba(0,0,0,.9)"; g.shadowBlur = s * 0.06;
  const c = s / 2;
  g.beginPath();
  if (kind === "T") {
    g.arc(c - s * 0.05, c + s * 0.05, s * 0.14, 0, 6.283);
    g.moveTo(c + s * 0.05, c - s * 0.05); g.lineTo(c + s * 0.2, c - s * 0.2);
    g.moveTo(c + s * 0.08, c - s * 0.2); g.lineTo(c + s * 0.2, c - s * 0.2); g.lineTo(c + s * 0.2, c - s * 0.08);
  } else if (kind === "E") {
    g.arc(c, c - s * 0.07, s * 0.14, 0, 6.283);
    g.moveTo(c, c + s * 0.07); g.lineTo(c, c + s * 0.25);
    g.moveTo(c - s * 0.08, c + s * 0.16); g.lineTo(c + s * 0.08, c + s * 0.16);
  } else {
    g.arc(c, c - s * 0.08, s * 0.09, Math.PI, Math.PI * 2.5);
    g.lineTo(c, c + s * 0.08);
    g.moveTo(c, c + s * 0.17); g.lineTo(c, c + s * 0.171);
  }
  g.stroke();
  g.restore();
}

// The doors. Each is a small picture of its own field, with its sign on top.
export function door(g: G, kind: "T" | "E" | "X", t: number, hue: number, p: Profile | null) {
  const s = g.canvas.width, c = s / 2;
  g.globalCompositeOperation = "source-over";
  g.fillStyle = "#000"; g.fillRect(0, 0, s, s);
  g.globalCompositeOperation = "lighter";
  if (kind === "T") {
    // One colour, rings coming at you, a bright point ahead.
    for (let i = 0; i < 7; i++) {
      const f = ((t * 0.35 + i / 7) % 1) ** 1.8;
      g.strokeStyle = `hsla(${hue},95%,58%,${0.15 + 0.6 * f})`;
      g.lineWidth = 1 + f * s * 0.05;
      g.beginPath(); g.arc(c, c, f * s * 0.62, 0, 6.283); g.stroke();
    }
    const gr = g.createRadialGradient(c, c, 0, c, c, s * 0.2);
    gr.addColorStop(0, "rgba(255,255,255,.9)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  } else if (kind === "E") {
    // Every colour, many lights, threads between them.
    const n = 14, pts: number[][] = [];
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + t * (0.1 + (i % 3) * 0.04), r = s * (0.12 + 0.33 * ((i * 0.618) % 1)) * (1 + 0.08 * Math.sin(t + i));
      pts.push([c + Math.cos(a) * r, c + Math.sin(a) * r, (hue + i * 26 + t * 14) % 360]);
    }
    g.lineWidth = 1.5;
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      const d = Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1]);
      if (d > s * 0.32) continue;
      g.strokeStyle = `hsla(${pts[a][2]},95%,68%,${0.6 * (1 - d / (s * 0.32))})`;
      g.beginPath(); g.moveTo(pts[a][0], pts[a][1]); g.lineTo(pts[b][0], pts[b][1]); g.stroke();
    }
    for (const q of pts) {
      const gr = g.createRadialGradient(q[0], q[1], 0, q[0], q[1], s * 0.09);
      gr.addColorStop(0, `hsla(${q[2]},95%,70%,.85)`); gr.addColorStop(1, `hsla(${q[2]},95%,70%,0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(q[0], q[1], s * 0.09, 0, 6.283); g.fill();
    }
  } else if (p) sigil(g, c, c, s * 0.4, p, t);
  else {
    // No answers yet: a shape that keeps changing its mind.
    const q = {} as Profile;
    TRAITS.forEach((k, i) => (q[k] = 0.5 + 0.45 * Math.sin(t * (0.5 + i * 0.13) + i * 2)));
    g.globalAlpha = 0.75;
    sigil(g, c, c, s * 0.4, q, t);
    g.globalAlpha = 1;
  }
  g.globalCompositeOperation = "source-over";
  if (kind !== "X") mark(g, s, kind);
  else if (!p) mark(g, s, "?");
}

// A picture to send along with the link.
export function card(kind: "T" | "E" | "X", p: Profile | null, hue: number): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = 1080; cv.height = 1350;
  const g = cv.getContext("2d")!;
  const tile = document.createElement("canvas");
  tile.width = tile.height = 760;
  door(tile.getContext("2d")!, kind, 1.3, hue, p);
  const h = kind === "X" && p ? hueOf(p) : hue;
  const gr = g.createRadialGradient(540, 560, 60, 540, 560, 900);
  gr.addColorStop(0, `hsl(${h},70%,16%)`); gr.addColorStop(1, "#000");
  g.fillStyle = gr; g.fillRect(0, 0, 1080, 1350);
  g.save();
  g.beginPath(); g.arc(540, 540, 380, 0, 6.283); g.clip();
  g.drawImage(tile, 160, 160);
  g.restore();
  g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 3;
  g.beginPath(); g.arc(540, 540, 380, 0, 6.283); g.stroke();
  g.fillStyle = "#fff"; g.textAlign = "center";
  g.font = "300 44px system-ui, -apple-system, sans-serif";
  g.fillText("This is how my brain works", 540, 1060);
  g.font = "800 92px system-ui, -apple-system, sans-serif";
  g.fillText("IT\u2019S JUST CHEMISTRY", 540, 1180);
  return cv;
}

// Two shapes meet over one dial. Pulses leave each side as strong as that side's dial.
// Equal strengths meet in the middle and bloom; unequal ones collide off centre and shake.
export function meet(g: G, a: Profile, b: Profile, k: keyof Profile, t: number, since: number) {
  const W = g.canvas.width, H = g.canvas.height, cy = H / 2, R = H * 0.3;
  const ax = R + 16, bx = W - R - 16, va = a[k], vb = b[k], gap = Math.abs(va - vb);
  g.globalCompositeOperation = "source-over";
  g.clearRect(0, 0, W, H);
  const shake = gap > 0.2 ? gap * 7 * Math.sin(t * 40) * Math.min(1, since / 0.8) : 0;
  sigil(g, ax + (va < vb ? shake : 0), cy, R, a, t);
  sigil(g, bx + (vb < va ? shake : 0), cy, R, b, t + 9);
  const x0 = ax + R * 0.75, x1 = bx - R * 0.75, span = x1 - x0;
  const mx = x0 + span * ((0.15 + va) / (0.3 + va + vb)); // the stronger side pushes the meeting point away
  g.globalCompositeOperation = "lighter";
  const ha = hueOf(a), hb = hueOf(b);
  for (let i = 0; i < 5; i++) {
    const f = (since * 0.55 + i / 5) % 1;
    for (const [from, v, h] of [[x0, va, ha], [x1, vb, hb]] as const) {
      const x = from + (mx - from) * f, r = 3 + 9 * v;
      const gr = g.createRadialGradient(x, cy, 0, x, cy, r * 2.2);
      gr.addColorStop(0, `hsla(${h},95%,72%,${0.9 * (1 - f * 0.3)})`); gr.addColorStop(1, `hsla(${h},95%,72%,0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(x, cy + Math.sin(f * 9 + i) * 3, r * 2.2, 0, 6.283); g.fill();
    }
  }
  if (gap < 0.2) {
    for (let i = 0; i < 3; i++) {
      const f = (since * 0.5 + i / 3) % 1;
      g.strokeStyle = `rgba(255,255,255,${0.7 * (1 - f)})`; g.lineWidth = 2;
      g.beginPath(); g.arc(mx, cy, 6 + f * H * 0.3, 0, 6.283); g.stroke();
    }
  } else {
    g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 2; g.beginPath();
    for (let i = 0; i < 9; i++) {
      const an = i * 0.7 + Math.floor(t * 14) * 1.3, rr = (i % 2 ? 6 : 14 + 26 * gap);
      g[i ? "lineTo" : "moveTo"](mx + Math.cos(an) * rr, cy + Math.sin(an) * rr);
    }
    g.closePath(); g.stroke();
  }
  g.globalCompositeOperation = "source-over";
}
