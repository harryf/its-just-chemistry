// Picture. Everything is drawn from sim.chem; nothing here knows which chemistry is on.
// Two layers: a tunnel drawn by a shader, and the field's objects in perspective on top.
import { Sim, persp } from "./sim";
import { clamp, mixAngle, oestradiol, progesterone, DAY } from "./chem";

const VS = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
const FS = `precision highp float;
uniform vec2 uRes, uVp, uFocus;
uniform float uT, uTravel, uPulse, uHue, uSpec, uBreadth, uTunnel, uWarm, uJit, uBright, uRnd;
vec3 hsl(float h, float s, float l){
  vec3 k = mod(vec3(0., 8., 4.) + h / 30., 12.);
  float a = s * min(l, 1. - l);
  return l - a * max(min(min(k - 3., 9. - k), 1.), -1.);
}
float hash(vec2 q){ return fract(sin(dot(q, vec2(12.9898, 78.233)) + uRnd) * 43758.5453); }
void main(){
  vec2 p = (gl_FragCoord.xy - uVp) / uRes.y;
  float r = length(p) + 1e-4, a = atan(p.y, p.x);
  float z = 0.3 / (r + 0.05);
  float v = z + uTravel;
  a += 0.3 * sin(z * 0.6 + uT * 0.13);
  float flow = (sin(a * 3. + uT * .6 + sin(v * 1.3 - uT * .4) * 1.7)
              + sin(v * 2.3 - uT * .5 + sin(a * 2. + uT * .3) * 1.9)
              + sin(a * 5. + v * 1.7 + uT * .35)) / 3.;
  float lz = -log(r + 0.03) * 1.6;
  float rings = sin(lz * 6.5 + uTravel * 2.4 - uPulse * .35);
  rings = sign(rings) * pow(abs(rings), .6) * (0.8 + 0.2 * sin(a * 8. + lz * 2.));
  float ribs = .5 + .5 * sin(lz * 13. + uTravel * 4.8);
  float val = mix(rings, flow, uBreadth);
  if (uJit > 0.02) {
    val += (hash(floor(gl_FragCoord.xy / 3.)) - .5) * uJit * 1.1;
    val += (sign(val) * .8 - val) * uJit * .6;
  }
  float depth = smoothstep(0.0, 0.4, r);
  float light = uBright * (0.04 + 0.27 * (.5 + .5 * val)) * (0.12 + 0.88 * depth) * (0.72 + 0.28 * ribs);
  light += uTunnel * 0.3 * exp(-r * 10.);
  float fr = length((gl_FragCoord.xy - uFocus) / uRes.y);
  float inner = .75 * (1. - uTunnel) + .2;
  light *= 1. - min(.94, uTunnel * 1.05) * smoothstep(inner, inner + .6, fr);
  vec3 c = hsl(mod(uHue + val * 180. * uSpec, 360.), .9 * (1. - .45 * uJit), clamp(light, 0., .6));
  float lum = dot(c, vec3(.34));
  c = mix(c, vec3(1., .55, .12) * lum * 1.9, .75 * uWarm);
  c += vec3(1., .6, .16) * .045 * uWarm;
  if (uJit > .1) c += .1 * step(.985 - .02 * uJit, hash(vec2(floor(gl_FragCoord.y / 2.), 7.)));
  gl_FragColor = vec4(c, 1.);
}`;

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private hctx: CanvasRenderingContext2D;
  private gl: WebGLRenderingContext | null;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private travel = 0;
  private pulse = 0;
  private lastT = 0;
  dpr = 1;

  constructor(private bg: HTMLCanvasElement, private cv: HTMLCanvasElement, private hud: HTMLCanvasElement) {
    this.ctx = cv.getContext("2d")!;
    this.hctx = hud.getContext("2d")!;
    this.gl = bg.getContext("webgl", { antialias: false, alpha: false });
    const gl = this.gl;
    if (gl) {
      const sh = (type: number, src: string) => {
        const o = gl.createShader(type)!;
        gl.shaderSource(o, src); gl.compileShader(o);
        if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o));
        return o;
      };
      const pr = gl.createProgram()!;
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(pr); gl.useProgram(pr);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(pr, "p");
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      for (const n of ["uRes", "uVp", "uFocus", "uT", "uTravel", "uPulse", "uHue", "uSpec", "uBreadth", "uTunnel", "uWarm", "uJit", "uBright", "uRnd"])
        this.u[n] = gl.getUniformLocation(pr, n);
    }
  }

  resize() {
    // Never more than about two million pixels on the object layer.
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(2.1e6 / (innerWidth * innerHeight)));
    this.cv.width = Math.round(innerWidth * this.dpr);
    this.cv.height = Math.round(innerHeight * this.dpr);
    const k = innerWidth * innerHeight > 900000 ? 0.6 : 0.8;
    this.bg.width = Math.round(innerWidth * k);
    this.bg.height = Math.round(innerHeight * k);
    this.gl?.viewport(0, 0, this.bg.width, this.bg.height);
    this.hud.width = this.hud.height = Math.round(96 * this.dpr);
  }

  private tunnel(sim: Sim, vx: number, vy: number, fx: number, fy: number, shx: number, shy: number) {
    const gl = this.gl, c = sim.chem, u = this.u;
    if (!gl) return;
    const W = this.bg.width, H = this.bg.height;
    gl.uniform2f(u.uRes, W, H);
    gl.uniform2f(u.uVp, vx * H + shx, H - vy * H + shy);
    gl.uniform2f(u.uFocus, fx * H + shx, H - fy * H + shy);
    gl.uniform1f(u.uT, sim.time % 3600);
    gl.uniform1f(u.uTravel, this.travel);
    gl.uniform1f(u.uPulse, this.pulse);
    gl.uniform1f(u.uHue, c.hue);
    gl.uniform1f(u.uSpec, c.spectrum);
    gl.uniform1f(u.uBreadth, c.breadth);
    gl.uniform1f(u.uTunnel, c.tunnel);
    gl.uniform1f(u.uWarm, c.warmth);
    gl.uniform1f(u.uJit, c.jitter);
    gl.uniform1f(u.uBright, c.bright);
    gl.uniform1f(u.uRnd, Math.random() * 10);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Glows are stamped from a small set of ready-made sprites: far cheaper than a gradient each.
  private sprites = new Map<number, HTMLCanvasElement>();
  private glow(x: number, y: number, r: number, h: number, _s: number, a: number) {
    const k = Math.round((((h % 360) + 360) % 360) / 10) % 36;
    let sp = this.sprites.get(k);
    if (!sp) {
      sp = document.createElement("canvas");
      sp.width = sp.height = 64;
      const c = sp.getContext("2d")!, gr = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, `hsla(${k * 10},95%,68%,1)`);
      gr.addColorStop(1, `hsla(${k * 10},95%,68%,0)`);
      c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
      this.sprites.set(k, sp);
    }
    const g = this.ctx;
    g.globalAlpha = Math.min(1, a);
    g.drawImage(sp, x - r, y - r, 2 * r, 2 * r);
    g.globalAlpha = 1;
  }

  draw(sim: Sim) {
    const g = this.ctx, c = sim.chem, cv = this.cv, S = cv.height, t = sim.time, p = sim.p, l = sim.lure, dpr = this.dpr;
    const dt = clamp(t - this.lastT, 0, 0.1);
    this.lastT = t;
    this.travel = (this.travel + sim.flow * 2.6 * dt) % 6283;
    this.pulse = (this.pulse + c.tempo * 3.2 * dt) % 6283;
    const fx = l ? (p.x + l.x) / 2 : p.x, fy = l ? (p.y + l.y) / 2 : p.y;
    // The eye leans toward where the body goes: the vanishing point follows it part of the way.
    const vx = sim.w / 2 + (p.x - sim.w / 2) * 0.3, vy = 0.5 + (p.y - 0.5) * 0.3;
    const j = c.jitter;
    const shx = (Math.random() - 0.5) * j * 7, shy = (Math.random() - 0.5) * j * 7;
    this.tunnel(sim, vx, vy, fx, fy, shx * (this.bg.height / innerHeight), shy * (this.bg.height / innerHeight));

    // Fade instead of clear: warm states smear, raw states cut hard. Movement in depth leaves streaks.
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "destination-out";
    g.fillStyle = `rgba(0,0,0,${clamp(0.34 - 0.2 * c.warmth + 0.3 * j, 0.1, 0.75)})`;
    g.fillRect(0, 0, cv.width, cv.height);

    g.translate(shx * dpr, shy * dpr);
    g.globalCompositeOperation = "lighter";
    const sat = 95 * (1 - 0.5 * j);
    const hueOf = (h: number) => mixAngle(c.hue + (h - 0.5) * 360 * c.spectrum, 32, 0.6 * c.warmth);
    const soft = 1 - 0.6 * c.warmth;
    const X = (x: number, k: number) => (vx + (x - vx) * k) * S, Y = (y: number, k: number) => (vy + (y - vy) * k) * S;
    const fog = (z: number) => (z < 0 ? clamp(1 + z / 0.2) : clamp((1 - z) * 5) * (0.2 + 0.8 * (1 - z) ** 1.4));

    const ms = sim.motes, n = ms.length;
    const vis = new Float32Array(n), hues = new Float32Array(n), sx = new Float32Array(n), sy = new Float32Array(n), sk = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const m = ms[i];
      if (m.dead > 0) continue;
      const k = persp(m.z);
      sk[i] = k; sx[i] = X(m.x, k); sy[i] = Y(m.y, k);
      vis[i] = sim.seen(m.x, m.y) * fog(m.z);
      hues[i] = hueOf(m.h);
    }

    // Threads between signals that are close in space: more of them as oestradiol climbs.
    if (c.link > 0.15) {
      const R = 0.17 * c.link;
      for (let a = 0; a < n; a++) {
        if (ms[a].dead > 0 || vis[a] < 0.06) continue;
        for (let b = a + 1; b < n; b++) {
          if (ms[b].dead > 0 || vis[b] < 0.06) continue;
          if (Math.abs(ms[a].x - ms[b].x) > R || Math.abs(ms[a].y - ms[b].y) > R) continue;
          const d = Math.hypot(ms[a].x - ms[b].x, ms[a].y - ms[b].y, (ms[a].z - ms[b].z) * 0.6);
          if (d > R) continue;
          const al = (1 - d / R) * c.link * 0.6 * Math.min(vis[a], vis[b]);
          g.lineWidth = dpr * Math.max(0.5, (sk[a] + sk[b]) * 0.7);
          g.strokeStyle = `hsla(${hues[a]},${sat}%,70%,${al})`;
          g.beginPath(); g.moveTo(sx[a], sy[a]); g.lineTo(sx[b], sy[b]); g.stroke();
        }
      }
    }

    for (let i = 0; i < n; i++) {
      const m = ms[i];
      if (m.dead > 0 || vis[i] < 0.02) continue;
      const r = (0.0075 + 0.003 * Math.sin(m.ph + t * 2)) * (0.7 + 0.6 * c.bright) * S * sk[i];
      const a = vis[i] * soft;
      if (sk[i] > 0.5) this.glow(sx[i], sy[i], Math.min(r * 4.5, 0.07 * S), hues[i], sat, a * 0.3);
      g.fillStyle = `hsla(${hues[i]},${sat}%,72%,${a})`;
      g.beginPath(); g.arc(sx[i], sy[i], Math.max(r, 0.6 * dpr), 0, 6.283); g.fill();
    }

    for (const q of sim.pops) {
      const a = (t - q.t0) / (q.big ? 0.7 : 0.5);
      if (a < 0 || a > 1) continue;
      const k = persp(q.z);
      g.strokeStyle = q.big ? `rgba(255,255,255,${1 - a})` : `hsla(${hueOf(q.h)},${sat}%,75%,${(1 - a) * 0.8})`;
      g.lineWidth = (q.big ? 5 : 2) * dpr * (1 - a);
      g.beginPath(); g.arc(X(q.x, k), Y(q.y, k), (q.big ? 0.4 : 0.06) * a * S * k, 0, 6.283); g.stroke();
    }

    // Hazards: always there, always the same size in the field. How loud they read is chemistry.
    const ths = [...sim.thorns].sort((a, b) => b.z - a.z);
    for (const th of ths) {
      const k = persp(th.z), f = fog(th.z);
      if (f < 0.02) continue;
      const cx = X(th.x, k), cy = Y(th.y, k);
      const att = sim.attention(th.x, th.y);
      const over = Math.max(0, c.threat - 1);
      const r = th.r * (1 + 0.7 * over + (j > 0.1 ? Math.random() * 0.25 * j : 0)) * S * k;
      const path = (ox: number) => {
        g.beginPath();
        for (let q = 0; q < 18; q++) {
          const a = th.rot + (q / 18) * 6.283, rr = q % 2 ? r * 0.45 : r;
          g.lineTo(cx + ox + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        }
        g.closePath();
      };
      g.globalCompositeOperation = "source-over";
      g.fillStyle = `rgba(0,0,0,${0.85 * f})`;
      path(0); g.fill();
      g.globalCompositeOperation = "lighter";
      const al = clamp(c.threat * 0.6) * (1 - 0.75 * c.tunnel * (1 - att)) * f;
      g.lineWidth = (1 + 1.5 * over) * dpr * Math.max(0.5, k);
      g.strokeStyle = `rgba(255,255,255,${al})`;
      path(0); g.stroke();
      if (j > 0.1) {
        g.strokeStyle = `hsla(0,100%,60%,${j * 0.6 * f})`; path(3 * dpr); g.stroke();
        g.strokeStyle = `hsla(180,100%,60%,${j * 0.6 * f})`; path(-3 * dpr); g.stroke();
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
    // The urge, worn on the body: an arc that closes as it builds.
    if (!l && sim.urge > 0.04) {
      g.strokeStyle = `rgba(255,255,255,${0.25 + 0.5 * sim.urge})`;
      g.lineWidth = 2 * dpr;
      g.beginPath(); g.arc(p.x * S, p.y * S, pr + 7 * dpr, -1.571, -1.571 + 6.283 * sim.urge); g.stroke();
    }
    // Wins in a row circle the body.
    for (let i = 0; i < Math.ceil(sim.streak - 0.01); i++) {
      const a = t * 2.2 + (i / 5) * 6.283;
      g.fillStyle = "rgba(255,255,255,0.9)";
      g.beginPath(); g.arc(p.x * S + Math.cos(a) * (pr + 14 * dpr), p.y * S + Math.sin(a) * (pr + 14 * dpr), 2.2 * dpr, 0, 6.283); g.fill();
    }
    // The second body: a ring where the first is a disc, so the two can be told apart.
    const q = sim.guest;
    if (q) {
      const qr = (0.011 + 0.02 * q.glow) * S, qb = q.inv > 0 && Math.sin(t * 40) > 0 ? 0.3 : 1;
      if (q.near > 0) {
        g.strokeStyle = `rgba(255,255,255,${0.75 * q.near})`; g.lineWidth = (1 + 3 * q.near) * dpr;
        g.beginPath(); g.moveTo(p.x * S, p.y * S); g.lineTo(q.x * S, q.y * S); g.stroke();
      }
      this.glow(q.x * S, q.y * S, qr * 3.6, (c.hue + 150) % 360, 90, 0.4 * qb);
      g.strokeStyle = `rgba(255,255,255,${0.95 * qb})`; g.lineWidth = 3 * dpr;
      g.beginPath(); g.arc(q.x * S, q.y * S, qr, 0, 6.283); g.stroke();
      g.fillStyle = `hsla(${(c.hue + 150) % 360},95%,70%,${0.55 * qb})`;
      g.beginPath(); g.arc(q.x * S, q.y * S, qr * 0.55, 0, 6.283); g.fill();
      if (q.urge > 0.04) {
        g.strokeStyle = `rgba(255,255,255,${0.25 + 0.5 * q.urge})`; g.lineWidth = 2 * dpr;
        g.beginPath(); g.arc(q.x * S, q.y * S, qr + 7 * dpr, -1.571, -1.571 + 6.283 * q.urge); g.stroke();
      }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "source-over";
    this.drawHud(sim);
  }

  // A small dial without words: the slow curves and where you are on them.
  private drawHud(sim: Sim) {
    const g = this.hctx, d = this.dpr, cx = 48 * d, R = 20 * d, A = 18 * d;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.hud.width, this.hud.height);
    g.lineWidth = 1.5 * d;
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
      g.beginPath(); g.moveTo(cx + Math.cos(ang) * R * 0.6, cx + Math.sin(ang) * R * 0.6);
      g.lineTo(cx + Math.cos(ang) * (R + A + 4 * d), cx + Math.sin(ang) * (R + A + 4 * d)); g.stroke();
    };
    const sw = sim.mode === "E" ? 1 : sim.mode === "X" ? sim.profile.tide : 0;
    if (sw > 0.12) {
      curve((a) => sw * oestradiol(a), "rgba(255,255,255,0.85)", []);
      curve((a) => sw * progesterone(a), "rgba(255,255,255,0.55)", [3, 3]);
      hand(sim.cyc);
    } else {
      curve((x) => 0.75 + 0.25 * Math.cos(x * 6.283), "rgba(255,255,255,0.85)", []);
      hand((sim.time / DAY) % 1);
    }
  }
}
