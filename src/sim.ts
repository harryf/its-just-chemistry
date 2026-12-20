// The field: one body, drifting signals, hazards and, when the urge is full, one lure.
// The field is the same in both chemistries. Only the Chem vector differs.
// The field has depth: signals and hazards travel from far away (z = 1) to the
// plane the body lives in (z = 0) and on past the eye.
import { Chem, Mode, Inner, Profile, MID, chemFor, blend, clamp, E_CYCLE } from "./chem";

// Size on screen of something at depth z. 1 at the body plane.
export const persp = (z: number) => 1 / (1 + 3.2 * Math.max(z, -0.24));

export interface Mote { x: number; y: number; z: number; vx: number; vy: number; h: number; semi: number; ph: number; dead: number; vz: number }
export interface Thorn { x: number; y: number; z: number; vx: number; vy: number; r: number; rot: number; spin: number; vz: number }
export interface Lure { x: number; y: number; dir: number; age: number; life: number; ttl: number; dash: number; dashCd: number; slip?: boolean }
export interface Pop { x: number; y: number; z: number; h: number; t0: number; big: boolean }
export type Ev =
  | { t: "mote"; x: number; semi: number; delay: number; w: number }
  | { t: "chain"; n: number }
  | { t: "thorn"; x: number }
  | { t: "sting"; x: number }
  | { t: "bang"; x: number }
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
  // A second body in the same field, moved from outside (see duet.ts). near: 0..1, how close the two are.
  guest: { x: number; y: number; glow: number; inv: number; urge: number; near: number } | null = null;
  flow = 0.15; // depth travelled per second, read by the picture
  cycSpeed = 1; // the start screens run the cycle faster to show it

  constructor(seed: number, public mode: Mode, public w = 1.6, public profile: Profile = MID) {
    this.rng = rngOf(seed);
    this.p.x = w / 2;
    this.hueT = this.rng() * 360; // no chemistry owns a colour: the start hue is drawn at random
    for (let i = 0; i < 110; i++) this.motes.push(this.newMote(0.08 + this.rng() * 0.92));
    for (let i = 0; i < 7; i++) this.thorns.push(this.newThorn(0.35 + (i / 7) * 0.65));
    this.chem = chemFor(mode, this.inner(), profile);
  }

  inner(): Inner {
    return { time: this.time, cyc: this.cyc, urge: this.urge, streak: this.streak, slump: this.slump, calm: this.calm, lure: !!this.lure, hueT: this.hueT };
  }

  private newThorn(z = 1): Thorn {
    const a = this.rng() * 6.283, s = this.rng() * 0.012;
    // Half of them are on course for where the body is now.
    const aimed = this.rng() < 0.5;
    const x = aimed ? clamp(this.p.x + (this.rng() - 0.5) * 0.1, 0.05, this.w - 0.05) : this.rng() * this.w;
    const y = aimed ? clamp(this.p.y + (this.rng() - 0.5) * 0.1, 0.05, 0.95) : this.rng();
    return { x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 0.045 + this.rng() * 0.035, rot: this.rng() * 6, spin: (this.rng() - 0.5) * 1.2,
      vz: this.rng() < 0.2 ? 2 + this.rng() : 0.7 + this.rng() * 0.6 }; // one in five comes in fast
  }

  private newMote(z = 1): Mote {
    const a = this.rng() * 6.283, s = 0.005 + this.rng() * 0.02;
    const oct = Math.floor(this.rng() * 2.4);
    // A third of the signals head for the neighbourhood of the body.
    const near = this.rng() < 0.35, ra = this.rng() * 6.283, rr = Math.sqrt(this.rng()) * 0.28;
    // With two bodies in the field, each gets its share of them.
    const c = this.guest && this.rng() < 0.5 ? this.guest : this.p;
    return {
      x: near ? clamp(c.x + Math.cos(ra) * rr, 0, this.w - 1e-6) : this.rng() * this.w,
      y: near ? clamp(c.y + Math.sin(ra) * rr, 0, 1 - 1e-6) : this.rng(), z, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      h: this.rng(), semi: oct * 12 + SCALE[Math.floor(this.rng() * 5)], ph: this.rng() * 6.283, dead: 0,
      vz: this.rng() < 0.12 ? 1.8 + this.rng() * 0.8 : 0.7 + this.rng() * 0.6, // most drift in, a few streak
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

  // A tight group of signals arriving together at one place. Returns them so a caller can follow them.
  cluster(x: number, y: number, n: number, z0: number, z1: number, flash = false): Mote[] {
    const far = this.motes.map((m, i) => ({ m, i })).filter((q) => q.m.dead <= 0).sort((a, b) => b.m.z - a.m.z).slice(0, n);
    const h = this.rng();
    const out = far.map(({ i }, k) => {
      const a = this.rng() * 6.283, r = Math.sqrt(this.rng()) * 0.07;
      const m: Mote = { ...this.newMote(), x: clamp(x + Math.cos(a) * r, 0, this.w - 1e-6), y: clamp(y + Math.sin(a) * r, 0, 1 - 1e-6),
        z: z0 + ((z1 - z0) * k) / Math.max(1, n - 1), vx: 0, vy: 0, h, vz: 1 };
      return (this.motes[i] = m);
    });
    if (flash) this.pops.push({ x, y, z: z0, h, t0: this.time, big: true });
    return out;
  }

  // A sudden loud thing right beside the body. It does not touch.
  bang() {
    const p = this.p, a = this.rng() * 6.283;
    const t = this.newThorn(0.07);
    t.x = clamp(p.x + Math.cos(a) * 0.12, 0.05, this.w - 0.05);
    t.y = clamp(p.y + Math.sin(a) * 0.12, 0.05, 0.95);
    t.vx = t.vy = 0; t.r = 0.05; t.vz = 1;
    this.thorns[Math.floor(this.rng() * this.thorns.length)] = t;
    this.pops.push({ x: t.x, y: t.y, z: 0, h: 0, t0: this.time, big: true });
    this.events.push({ t: "bang", x: t.x / this.w });
  }

  // A hazard flying straight at the body, here in about a second. It hits unless the body gets out of the way.
  dart() {
    const t = this.newThorn(0.55);
    t.x = this.p.x; t.y = this.p.y; t.vx = t.vy = 0; t.r = 0.05;
    t.vz = 0.5 / (this.flow * 0.62);
    this.thorns[Math.floor(this.rng() * this.thorns.length)] = t;
  }

  // End the live lure as a miss.
  miss() {
    if (this.lure) this.lure.life = this.lure.ttl + 1;
  }

  swap(to: Mode = this.mode === "T" ? "E" : "T") {
    this.mode = to;
  }

  step(dt: number, tx: number, ty: number) {
    const p = this.p, w = this.w;
    this.time += dt;
    this.cyc = (this.cyc + (dt * this.cycSpeed) / E_CYCLE) % 1;
    this.chem = blend(this.chem, chemFor(this.mode, this.inner(), this.profile), 1 - Math.exp(-dt * 2.4));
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

    // Signals come out of the depth. Close to the plane they bend toward the body.
    const flow = 0.13 * (0.6 + 0.6 * c.gain);
    this.flow = flow;
    const reach = 0.035 + 0.02 * c.breadth, mag = 0.07 + 0.07 * c.breadth;
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      if (m.dead > 0) {
        m.dead -= dt;
        if (m.dead <= 0) this.motes[i] = this.newMote();
        continue;
      }
      m.x = (m.x + m.vx * dt + w) % w;
      m.y = (m.y + m.vy * dt + 1) % 1;
      m.z -= flow * m.vz * dt;
      if (m.z < -0.2) { this.motes[i] = this.newMote(); continue; }
      if (m.z > 0.3 || m.z < -0.05) continue;
      const dx = p.x - m.x, dy = p.y - m.y, d = Math.hypot(dx, dy);
      // A light two bodies could both reach goes to the nearer one (the second body takes its own in duet.ts).
      if (m.z <= 0.03 && d < reach && !(this.guest && Math.hypot(this.guest.x - m.x, this.guest.y - m.y) < d)) { this.gather(i); continue; }
      if (m.z > 0 && d < mag) {
        const f = Math.min(1, (1 - m.z / 0.3) * dt * 7);
        m.x += dx * f; m.y += dy * f;
      }
    }

    for (let i = 0; i < this.thorns.length; i++) {
      const t = this.thorns[i];
      t.x = (t.x + t.vx * dt + w) % w;
      t.y = (t.y + t.vy * dt + 1) % 1;
      t.z -= flow * 0.62 * t.vz * dt;
      t.rot += t.spin * dt;
      if (t.z < -0.2) { this.thorns[i] = this.newThorn(); continue; }
      const dx = p.x - t.x, dy = p.y - t.y, d = Math.hypot(dx, dy) + 1e-6;
      if (Math.abs(t.z) < 0.03 && d < t.r + 0.012 && p.inv <= 0) {
        p.glow = Math.max(0.12, p.glow - 0.18);
        p.inv = 1.2;
        p.vx += (dx / d) * 1.2;
        p.vy += (dy / d) * 1.2;
        this.events.push({ t: "thorn", x: t.x });
      } else if (t.z < 0.22 && t.z > -0.03 && d < t.r * 2.6 && c.threat > 1 && this.stingCd <= 0) {
        // Startle without contact: the alarm fires on a near miss.
        this.stingCd = 0.45;
        this.events.push({ t: "sting", x: t.x });
      }
    }

    this.pops = this.pops.filter((q) => this.time - q.t0 < 0.7);
  }

  // who and c let a second body gather by the same rules, read through its own chemistry.
  gather(first: number, who: { glow: number } = this.p, c: Chem = this.chem) {
    const take = (i: number, delay: number) => {
      const m = this.motes[i];
      const w = 0.35 + 0.65 * this.seen(m.x, m.y);
      m.dead = 0.2 + this.rng() * 0.8;
      who.glow = Math.min(1, who.glow + (delay ? 0.015 : 0.03));
      this.events.push({ t: "mote", x: m.x / this.w, semi: m.semi, delay, w });
      this.pops.push({ x: m.x, y: m.y, z: Math.max(0, m.z), h: m.h, t0: this.time + delay, big: false });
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
        if (m.dead > 0 || Math.hypot(m.x - q.x, m.y - q.y, (m.z - q.z) * 0.6) > R) continue;
        queue.push({ ...m });
        take(j, ++n * 0.085);
      }
    }
    if (n) this.events.push({ t: "chain", n });
  }

  private spawnLure(life = 0) {
    let x = 0, y = 0, k = 0;
    do {
      x = 0.08 + this.rng() * (this.w - 0.16);
      y = 0.08 + this.rng() * 0.84;
      // With two bodies it appears as far from one as from the other, so neither gets a head start.
    } while ((this.guest
      ? Math.abs(Math.hypot(x - this.p.x, y - this.p.y) - Math.hypot(x - this.guest.x, y - this.guest.y)) > 0.08 || Math.hypot(x - this.p.x, y - this.p.y) < 0.2
      : Math.hypot(x - this.p.x, y - this.p.y) < 0.45) && ++k < 80);
    this.lure = { x, y, dir: this.rng() * 6.283, age: 0, life, ttl: 12, dash: 0, dashCd: 0 };
    this.events.push({ t: "lure" });
  }

  private stepLure(l: Lure, dt: number) {
    // With two bodies in the field the lure runs from whichever is nearer.
    const q = this.guest;
    const p = q && Math.hypot(l.x - q.x, l.y - q.y) < Math.hypot(l.x - this.p.x, l.y - this.p.y) ? q : this.p;
    l.age += dt;
    l.life += dt;
    // A restless reading: before this one is caught, another lights up somewhere else.
    const hop = this.mode === "X" ? this.profile.hop : 0;
    if (hop > 0.35 && l.age > 7.5 - 6 * hop && l.life < l.ttl) { this.spawnLure(l.life); return; }
    l.dash = Math.max(0, l.dash - dt);
    l.dashCd -= dt;
    let dx = l.x - p.x, dy = l.y - p.y, d = Math.hypot(dx, dy);
    if (l.slip && d < 0.1) {
      // It slips away just before it can be touched.
      const from = { x: l.x, y: l.y };
      let k = 0;
      do { l.x = 0.08 + this.rng() * (this.w - 0.16); l.y = 0.08 + this.rng() * 0.84; } while (Math.hypot(l.x - p.x, l.y - p.y) < 0.35 && ++k < 40);
      this.pops.push({ x: from.x, y: from.y, z: 0, h: 0.5, t0: this.time, big: false });
      dx = l.x - p.x; dy = l.y - p.y; d = Math.hypot(dx, dy);
    }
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

    if (d < 0.038 && p === this.p) {
      // Hit: burst, then a short wide quiet. Each hit raises the gain.
      this.pops.push({ x: l.x, y: l.y, z: 0, h: 0.5, t0: this.time, big: true });
      this.events.push({ t: "capture", x: l.x / this.w });
      this.lure = null;
      this.urge = 0;
      this.calm = 1;
      this.slump = 0;
      this.streak = Math.min(5, this.streak + 1);
      this.hueT = (this.hueT + 67) % 360;
      p.glow = Math.min(1, p.glow + 0.25);
    } else if (l.life > l.ttl) {
      // Miss: the level drops and the field goes flat.
      this.events.push({ t: "escape" });
      this.lure = null;
      this.urge = 0;
      this.slump = 1;
      this.streak = Math.max(0, this.streak - 2);
    }
  }
}
