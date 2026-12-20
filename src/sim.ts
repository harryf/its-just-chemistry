// The field: one body, drifting signals, hazards and, when the urge is full, one lure.
// The field is the same in both chemistries. Only the Chem vector differs.
import { Chem, Mode, Inner, chemFor, blend, clamp, E_CYCLE } from "./chem";

export interface Mote { x: number; y: number; vx: number; vy: number; h: number; semi: number; ph: number; dead: number }
export interface Thorn { x: number; y: number; vx: number; vy: number; r: number; rot: number; spin: number }
export interface Lure { x: number; y: number; dir: number; age: number; ttl: number; dash: number; dashCd: number }
export interface Pop { x: number; y: number; h: number; t0: number; big: boolean }
export type Ev =
  | { t: "mote"; x: number; semi: number; delay: number; w: number }
  | { t: "chain"; n: number }
  | { t: "thorn"; x: number }
  | { t: "sting"; x: number }
  | { t: "lure" }
  | { t: "capture"; x: number }
  | { t: "escape" };

const SCALE = [0, 2, 4, 7, 9];

function rngOf(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Sim {
  h = 1;
  time = 0;
  cyc = 0.04;
  urge = 0;
  streak = 0;
  slump = 0;
  calm = 0;
  hueT = 28;
  p = { x: 0, y: 0.5, vx: 0, vy: 0, glow: 0.5, inv: 0 };
  motes: Mote[] = [];
  thorns: Thorn[] = [];
  lure: Lure | null = null;
  pops: Pop[] = [];
  events: Ev[] = [];
  chem: Chem;
  private rng: () => number;
  private stingCd = 0;

  constructor(seed: number, public mode: Mode, public w = 1.6) {
    this.rng = rngOf(seed);
    this.p.x = w / 2;
    this.hueT = this.rng() * 360; // no chemistry owns a colour: the start hue is drawn at random
    for (let i = 0; i < 70; i++) this.motes.push(this.newMote());
    for (let i = 0; i < 7; i++) {
      const a = this.rng() * 6.283, s = 0.03 + this.rng() * 0.03;
      let x = 0, y = 0;
      do { x = this.rng() * w; y = this.rng(); } while (Math.hypot(x - this.p.x, y - this.p.y) < 0.3);
      this.thorns.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 0.03 + this.rng() * 0.02, rot: this.rng() * 6, spin: (this.rng() - 0.5) * 1.2 });
    }
    this.chem = chemFor(mode, this.inner());
  }

  inner(): Inner {
    return { time: this.time, cyc: this.cyc, urge: this.urge, streak: this.streak, slump: this.slump, calm: this.calm, lure: !!this.lure, hueT: this.hueT };
  }

  private newMote(): Mote {
    const a = this.rng() * 6.283, s = 0.015 + this.rng() * 0.03;
    const oct = Math.floor(this.rng() * 2.4);
    return {
      x: this.rng() * this.w, y: this.rng(), vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      h: this.rng(), semi: oct * 12 + SCALE[Math.floor(this.rng() * 5)], ph: this.rng() * 6.283, dead: 0,
    };
  }

  // How much attention a point gets: 1 on the line from the body to the lure, 0 far from it.
  attention(x: number, y: number) {
    const p = this.p, l = this.lure;
    let d: number;
    if (l) {
      const ax = l.x - p.x, ay = l.y - p.y;
      const t = clamp(((x - p.x) * ax + (y - p.y) * ay) / (ax * ax + ay * ay + 1e-9));
      d = Math.hypot(x - p.x - ax * t, y - p.y - ay * t);
    } else d = Math.hypot(x - p.x, y - p.y);
    return Math.exp(-((d / 0.26) ** 2));
  }

  // What reaches awareness: breadth lets the whole field in, tunnel shuts the edges out.
  seen(x: number, y: number) {
    const a = this.attention(x, y), c = this.chem;
    return (c.breadth + (1 - c.breadth) * a) * (1 - c.tunnel * (1 - a));
  }

  swap() {
    this.mode = this.mode === "T" ? "E" : "T";
  }

  step(dt: number, tx: number, ty: number) {
    const p = this.p, w = this.w;
    this.time += dt;
    this.cyc = (this.cyc + dt / E_CYCLE) % 1;
    this.chem = blend(this.chem, chemFor(this.mode, this.inner()), 1 - Math.exp(-dt * 2.4));
    const c = this.chem;

    this.slump = Math.max(0, this.slump - dt / 9);
    this.calm = Math.max(0, this.calm - dt / 3.5);
    this.streak = Math.max(0, this.streak - dt / 45);
    this.stingCd -= dt;
    p.inv = Math.max(0, p.inv - dt);
    p.glow = Math.max(0.12, p.glow - 0.01 * dt);

    // The urge builds unasked. Full, it becomes a lure.
    if (!this.lure) {
      this.urge = Math.min(1, this.urge + c.urgeRate * dt);
      if (this.urge >= 1) this.spawnLure();
    }

    // Body: a spring to the pointer, plus the pull of the lure.
    let ax = (tx - p.x) * 40 * c.gain, ay = (ty - p.y) * 40 * c.gain;
    const l = this.lure;
    if (l) {
      const dx = l.x - p.x, dy = l.y - p.y, d = Math.hypot(dx, dy) + 1e-6;
      const f = c.pull * (1 + Math.min(l.age / 6, 1));
      ax += (dx / d) * f;
      ay += (dy / d) * f;
    }
    ax += (this.rng() - 0.5) * c.jitter * 9;
    ay += (this.rng() - 0.5) * c.jitter * 9;
    const damp = 9 + 6 * c.warmth;
    p.vx += (ax - p.vx * damp) * dt;
    p.vy += (ay - p.vy * damp) * dt;
    p.x = clamp(p.x + p.vx * dt, 0.01, w - 0.01);
    p.y = clamp(p.y + p.vy * dt, 0.01, 0.99);

    if (l) this.stepLure(l, dt);

    // Signals drift and wrap.
    const reach = 0.03 + 0.02 * c.breadth;
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      if (m.dead > 0) {
        m.dead -= dt;
        if (m.dead <= 0) {
          const n = this.newMote();
          if (Math.hypot(n.x - p.x, n.y - p.y) < 0.12) n.x = (n.x + w / 2) % w;
          this.motes[i] = n;
        }
        continue;
      }
      m.x = (m.x + m.vx * dt + w) % w;
      m.y = (m.y + m.vy * dt + 1) % 1;
      if (Math.hypot(m.x - p.x, m.y - p.y) < reach) this.gather(i);
    }

    for (const t of this.thorns) {
      t.x = (t.x + t.vx * dt + w) % w;
      t.y = (t.y + t.vy * dt + 1) % 1;
      t.rot += t.spin * dt;
      const dx = p.x - t.x, dy = p.y - t.y, d = Math.hypot(dx, dy) + 1e-6;
      if (d < t.r + 0.012 && p.inv <= 0) {
        p.glow = Math.max(0.12, p.glow - 0.18);
        p.inv = 1.2;
        p.vx += (dx / d) * 1.2;
        p.vy += (dy / d) * 1.2;
        this.events.push({ t: "thorn", x: t.x });
      } else if (d < t.r * 3.2 && c.threat > 1 && this.stingCd <= 0) {
        // Startle without contact: the alarm fires on a near miss.
        this.stingCd = 0.45;
        this.events.push({ t: "sting", x: t.x });
      }
    }

    this.pops = this.pops.filter((q) => this.time - q.t0 < 0.7);
  }

  private gather(first: number) {
    const c = this.chem;
    const take = (i: number, delay: number) => {
      const m = this.motes[i];
      const w = 0.35 + 0.65 * this.seen(m.x, m.y);
      m.dead = 2 + this.rng() * 2.5;
      this.p.glow = Math.min(1, this.p.glow + (delay ? 0.015 : 0.03));
      this.events.push({ t: "mote", x: m.x / this.w, semi: m.semi, delay, w });
      this.pops.push({ x: m.x, y: m.y, h: m.h, t0: this.time + delay, big: false });
    };
    const origin = { ...this.motes[first] };
    take(first, 0);
    if (c.link <= 0.3) return;
    // Linked signals answer when one is touched.
    const R = 0.17 * c.link;
    const queue = [origin];
    let n = 0;
    while (queue.length && n < 7) {
      const q = queue.shift()!;
      for (let j = 0; j < this.motes.length && n < 7; j++) {
        const m = this.motes[j];
        if (m.dead > 0 || Math.hypot(m.x - q.x, m.y - q.y) > R) continue;
        queue.push({ ...m });
        take(j, ++n * 0.085);
      }
    }
    if (n) this.events.push({ t: "chain", n });
  }

  private spawnLure() {
    let x = 0, y = 0, k = 0;
    do {
      x = 0.08 + this.rng() * (this.w - 0.16);
      y = 0.08 + this.rng() * 0.84;
    } while (Math.hypot(x - this.p.x, y - this.p.y) < 0.45 && ++k < 40);
    this.lure = { x, y, dir: this.rng() * 6.283, age: 0, ttl: 12, dash: 0, dashCd: 0 };
    this.events.push({ t: "lure" });
  }

  private stepLure(l: Lure, dt: number) {
    const p = this.p;
    l.age += dt;
    l.dash = Math.max(0, l.dash - dt);
    l.dashCd -= dt;
    const dx = l.x - p.x, dy = l.y - p.y, d = Math.hypot(dx, dy);
    if (d < 0.3) {
      const away = Math.atan2(dy, dx);
      const diff = Math.atan2(Math.sin(away - l.dir), Math.cos(away - l.dir));
      l.dir += diff * Math.min(1, dt * 6);
      if (d < 0.12 && l.dashCd <= 0) { l.dash = 0.35; l.dashCd = 1.6; }
    } else l.dir += (this.rng() - 0.5) * dt * 5;
    const sp = 0.3 * (1 + 0.12 * this.streak) * (l.dash > 0 ? 2.2 : 1);
    l.x += Math.cos(l.dir) * sp * dt;
    l.y += Math.sin(l.dir) * sp * dt;
    if (l.x < 0.06 || l.x > this.w - 0.06) { l.dir = Math.PI - l.dir; l.x = clamp(l.x, 0.06, this.w - 0.06); }
    if (l.y < 0.06 || l.y > 0.94) { l.dir = -l.dir; l.y = clamp(l.y, 0.06, 0.94); }

    if (d < 0.038) {
      // Hit: burst, then a short wide quiet. Each hit raises the gain.
      this.pops.push({ x: l.x, y: l.y, h: 0.5, t0: this.time, big: true });
      this.events.push({ t: "capture", x: l.x / this.w });
      this.lure = null;
      this.urge = 0;
      this.calm = 1;
      this.slump = 0;
      this.streak = Math.min(5, this.streak + 1);
      this.hueT = (this.hueT + 67) % 360;
      p.glow = Math.min(1, p.glow + 0.25);
    } else if (l.age > l.ttl) {
      // Miss: the level drops and the field goes flat.
      this.events.push({ t: "escape" });
      this.lure = null;
      this.urge = 0;
      this.slump = 1;
      this.streak = Math.max(0, this.streak - 2);
    }
  }
}
