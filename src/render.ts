// Picture. Everything is drawn from sim.chem; nothing here knows which chemistry is on.
import { Sim } from "./sim";
import { clamp, mixAngle, oestradiol, progesterone, DAY } from "./chem";

const BW = 96, BH = 54;

function hsl(h: number, s: number, l: number, out: Uint8ClampedArray, i: number) {
  h = (((h % 360) + 360) % 360) / 60;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h % 2) - 1)), m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 1) { r = c; g = x; } else if (h < 2) { r = x; g = c; } else if (h < 3) { g = c; b = x; }
  else if (h < 4) { g = x; b = c; } else if (h < 5) { r = x; b = c; } else { r = c; b = x; }
  out[i] = (r + m) * 255; out[i + 1] = (g + m) * 255; out[i + 2] = (b + m) * 255; out[i + 3] = 255;
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private hctx: CanvasRenderingContext2D;
  private buf = document.createElement("canvas");
  private bctx: CanvasRenderingContext2D;
  private img: ImageData;
  dpr = 1;

  constructor(private cv: HTMLCanvasElement, private hud: HTMLCanvasElement) {
    this.ctx = cv.getContext("2d")!;
    this.hctx = hud.getContext("2d")!;
    this.buf.width = BW; this.buf.height = BH;
    this.bctx = this.buf.getContext("2d")!;
    this.img = this.bctx.createImageData(BW, BH);
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.cv.width = Math.round(innerWidth * this.dpr);
    this.cv.height = Math.round(innerHeight * this.dpr);
    this.hud.width = this.hud.height = Math.round(150 * this.dpr);
  }

  private plasma(sim: Sim, fx: number, fy: number) {
    const c = sim.chem, t = sim.time, d = this.img.data, k = c.breadth;
    const ringK = 18 + 14 * c.tunnel, ringT = t * c.tempo * 3.2, sat = 0.9 * (1 - 0.45 * c.jitter);
    for (let y = 0; y < BH; y++) {
      const v = y / BH;
      for (let x = 0; x < BW; x++) {
        const u = (x / BW) * sim.w;
        const r = Math.hypot(u - fx, v - fy);
        const flow =
          (Math.sin(u * 5.1 + t * 0.6 + Math.sin(v * 3.3 - t * 0.4) * 1.7) +
            Math.sin(v * 6.3 - t * 0.5 + Math.sin(u * 2.7 + t * 0.3) * 1.9) +
            Math.sin((u + v) * 3.7 + t * 0.35)) / 3;
        let val = flow * k + Math.sin(r * ringK - ringT) * (1 - k);
        if (c.jitter > 0.02) {
          val += (Math.random() - 0.5) * c.jitter * 1.1;
          val += (Math.sign(val) * 0.8 - val) * c.jitter * 0.6;
        }
        const hue = mixAngle(c.hue + val * 180 * c.spectrum, 32, 0.75 * c.warmth);
        const fall = 1 - c.tunnel * clamp((r - 0.08) / 0.5);
        const light = c.bright * (0.04 + 0.13 * (0.5 + 0.5 * val)) * fall;
        hsl(hue, sat, light, d, (y * BW + x) * 4);
      }
    }
    this.bctx.putImageData(this.img, 0, 0);
  }

  private glow(x: number, y: number, r: number, h: number, s: number, a: number) {
    const g = this.ctx, gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `hsla(${h},${s}%,68%,${a})`);
    gr.addColorStop(1, `hsla(${h},${s}%,68%,0)`);
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
  }

  draw(sim: Sim) {
    const g = this.ctx, c = sim.chem, cv = this.cv, S = cv.height, t = sim.time, p = sim.p, l = sim.lure, dpr = this.dpr;
    const fx = l ? (p.x + l.x) / 2 : p.x, fy = l ? (p.y + l.y) / 2 : p.y;

    // The background also acts as the fade: warm states smear, raw states cut hard.
    g.setTransform(1, 0, 0, 1, 0, 0);
    this.plasma(sim, fx, fy);
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = clamp(0.3 - 0.16 * c.warmth + 0.3 * c.jitter, 0.08, 0.7);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.buf, 0, 0, cv.width, cv.height);
    g.globalAlpha = 1;

    const j = c.jitter;
    g.translate((Math.random() - 0.5) * j * 7 * dpr, (Math.random() - 0.5) * j * 7 * dpr);
    g.globalCompositeOperation = "lighter";
    const sat = 95 * (1 - 0.5 * j);
    const hueOf = (h: number) => mixAngle(c.hue + (h - 0.5) * 360 * c.spectrum, 32, 0.6 * c.warmth);

    const soft = 1 - 0.6 * c.warmth;
    const ms = sim.motes, n = ms.length;
    const vis = new Float32Array(n), hues = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (ms[i].dead > 0) continue;
      vis[i] = sim.seen(ms[i].x, ms[i].y);
      hues[i] = hueOf(ms[i].h);
    }

    // Threads between signals that are close: more of them as oestradiol climbs.
    if (c.link > 0.15) {
      const R = 0.17 * c.link;
      g.lineWidth = dpr;
      for (let a = 0; a < n; a++) {
        if (ms[a].dead > 0) continue;
        for (let b = a + 1; b < n; b++) {
          if (ms[b].dead > 0) continue;
          const d = Math.hypot(ms[a].x - ms[b].x, ms[a].y - ms[b].y);
          if (d > R) continue;
          const al = (1 - d / R) * c.link * 0.55 * Math.min(vis[a], vis[b]);
          g.strokeStyle = `hsla(${hues[a]},${sat}%,70%,${al})`;
          g.beginPath(); g.moveTo(ms[a].x * S, ms[a].y * S); g.lineTo(ms[b].x * S, ms[b].y * S); g.stroke();
        }
      }
    }

    for (let i = 0; i < n; i++) {
      const m = ms[i];
      if (m.dead > 0) continue;
      const r = (0.006 + 0.003 * Math.sin(m.ph + t * 2)) * (0.7 + 0.6 * c.bright) * S;
      const a = vis[i] * soft;
      this.glow(m.x * S, m.y * S, r * 4.5, hues[i], sat, a * 0.3);
      g.fillStyle = `hsla(${hues[i]},${sat}%,72%,${a})`;
      g.beginPath(); g.arc(m.x * S, m.y * S, r, 0, 6.283); g.fill();
    }

    for (const q of sim.pops) {
      const a = (t - q.t0) / (q.big ? 0.7 : 0.5);
      if (a < 0 || a > 1) continue;
      g.strokeStyle = q.big ? `rgba(255,255,255,${1 - a})` : `hsla(${hueOf(q.h)},${sat}%,75%,${(1 - a) * 0.8})`;
      g.lineWidth = (q.big ? 5 : 2) * dpr * (1 - a);
      g.beginPath(); g.arc(q.x * S, q.y * S, (q.big ? 0.4 : 0.06) * a * S, 0, 6.283); g.stroke();
    }

    // Hazards: always there, always the same size in the field. How loud they read is chemistry.
    for (const th of sim.thorns) {
      const att = sim.attention(th.x, th.y);
      const over = Math.max(0, c.threat - 1);
      const r = th.r * (1 + 0.7 * over + (j > 0.1 ? Math.random() * 0.25 * j : 0)) * S;
      const path = (ox: number) => {
        g.beginPath();
        for (let k = 0; k < 18; k++) {
          const a = th.rot + (k / 18) * 6.283, rr = k % 2 ? r * 0.45 : r;
          g.lineTo(th.x * S + ox + Math.cos(a) * rr, th.y * S + Math.sin(a) * rr);
        }
        g.closePath();
      };
      g.globalCompositeOperation = "source-over";
      g.fillStyle = "rgba(0,0,0,0.8)";
      path(0); g.fill();
      g.globalCompositeOperation = "lighter";
      const al = clamp(c.threat * 0.55) * (1 - 0.75 * c.tunnel * (1 - att));
      g.lineWidth = (1 + 1.5 * over) * dpr;
      g.strokeStyle = `rgba(255,255,255,${al})`;
      path(0); g.stroke();
      if (j > 0.1) {
        g.strokeStyle = `hsla(0,100%,60%,${j * 0.6})`; path(3 * dpr); g.stroke();
        g.strokeStyle = `hsla(180,100%,60%,${j * 0.6})`; path(-3 * dpr); g.stroke();
      }
    }

    if (l) {
      const pull = clamp(c.pull / 3.2) * (0.14 + 0.22 * Math.min(l.age / 6, 1));
      g.strokeStyle = `hsla(${c.hue},100%,80%,${pull})`;
      g.lineWidth = 1.5 * dpr;
      g.beginPath(); g.moveTo(p.x * S, p.y * S); g.lineTo(l.x * S, l.y * S); g.stroke();
      for (let i = 0; i < 3; i++) {
        const f = (t * c.tempo * 0.5 + i / 3) % 1;
        g.strokeStyle = `hsla(${c.hue},100%,75%,${(1 - f) * 0.6})`;
        g.lineWidth = 2 * dpr;
        g.beginPath(); g.arc(l.x * S, l.y * S, f * 0.09 * S, 0, 6.283); g.stroke();
      }
      g.fillStyle = "rgba(255,255,255,0.95)";
      g.beginPath(); g.arc(l.x * S, l.y * S, 0.011 * S, 0, 6.283); g.fill();
    }

    const pr = (0.011 + 0.02 * p.glow) * S;
    const blink = p.inv > 0 && Math.sin(t * 40) > 0 ? 0.3 : 1;
    this.glow(p.x * S, p.y * S, pr * 3.6, mixAngle(c.hue, 32, 0.6 * c.warmth), 90, 0.3 * blink * soft);
    g.fillStyle = `rgba(255,255,255,${0.9 * blink * (1 - 0.3 * c.warmth)})`;
    g.beginPath(); g.arc(p.x * S, p.y * S, pr, 0, 6.283); g.fill();

    g.setTransform(1, 0, 0, 1, 0, 0);
    if (c.warmth > 0.02) {
      g.fillStyle = `rgba(255,150,40,${0.05 * c.warmth})`;
      g.fillRect(0, 0, cv.width, cv.height);
    }
    if (j > 0.1) {
      g.fillStyle = "rgba(255,255,255,0.12)";
      for (let i = Math.floor(Math.random() * 4 * j); i > 0; i--) g.fillRect(0, Math.random() * cv.height, cv.width, dpr * (1 + Math.random() * 2));
    }

    // The periphery closes around the line from the body to the lure.
    g.globalCompositeOperation = "source-over";
    if (c.tunnel > 0.03) {
      const inner = S * (0.75 * (1 - c.tunnel) + 0.14);
      const gr = g.createRadialGradient(fx * S, fy * S, inner, fx * S, fy * S, inner + S * 0.45);
      gr.addColorStop(0, "rgba(0,0,0,0)");
      gr.addColorStop(1, `rgba(0,0,0,${Math.min(0.94, c.tunnel * 1.05)})`);
      g.fillStyle = gr;
      g.fillRect(0, 0, cv.width, cv.height);
    }

    this.drawHud(sim);
  }

  // A small dial: the hormone curves and where you are on them.
  private drawHud(sim: Sim) {
    const g = this.hctx, d = this.dpr, cx = 75 * d, R = 28 * d, A = 20 * d;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.hud.width, this.hud.height);
    g.lineWidth = 1.5 * d;
    g.font = `${10 * d}px system-ui, sans-serif`;
    g.textAlign = "center";
    const curve = (f: (a: number) => number, style: string, dash: number[]) => {
      g.strokeStyle = style; g.setLineDash(dash.map((v) => v * d));
      g.beginPath();
      for (let i = 0; i <= 120; i++) {
        const a = i / 120, ang = a * 6.283 - 1.571, r = R + A * f(a);
        g.lineTo(cx + Math.cos(ang) * r, cx + Math.sin(ang) * r);
      }
      g.stroke(); g.setLineDash([]);
    };
    const hand = (a: number) => {
      const ang = a * 6.283 - 1.571;
      g.strokeStyle = "rgba(255,255,255,0.9)";
      g.beginPath(); g.moveTo(cx + Math.cos(ang) * R * 0.75, cx + Math.sin(ang) * R * 0.75);
      g.lineTo(cx + Math.cos(ang) * (R + A + 4 * d), cx + Math.sin(ang) * (R + A + 4 * d)); g.stroke();
    };
    g.fillStyle = "rgba(255,255,255,0.75)";
    if (sim.mode === "E") {
      curve(oestradiol, "rgba(255,255,255,0.85)", []);
      curve(progesterone, "rgba(255,255,255,0.55)", [3, 3]);
      hand(sim.cyc);
      g.fillText("oestradiol", cx, 11 * d);
      g.fillStyle = "rgba(255,255,255,0.55)";
      g.fillText("progesterone (dashed)", cx, 146 * d);
    } else {
      const a = (sim.time / DAY) % 1;
      curve((x) => 0.75 + 0.25 * Math.cos(x * 6.283), "rgba(255,255,255,0.85)", []);
      hand(a);
      g.fillStyle = `rgba(255,255,255,${0.15 + 0.5 * sim.urge})`;
      g.beginPath(); g.arc(cx, cx, R * 0.7 * Math.max(0.05, sim.lure ? 1 : sim.urge), 0, 6.283); g.fill();
      g.fillStyle = "rgba(255,255,255,0.75)";
      g.fillText("testosterone, drive", cx, 146 * d);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = `rgba(255,255,255,${i < Math.ceil(sim.streak - 0.01) ? 0.9 : 0.2})`;
        g.beginPath(); g.arc(cx + (i - 2) * 9 * d, 9 * d, 2.5 * d, 0, 6.283); g.fill();
      }
    }
  }
}
