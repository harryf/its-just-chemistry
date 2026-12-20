// Two chemistries in one field, both on autopilot. Each body steers the way its dials say:
// how hard it goes for a lure, how often it changes its mind, how far it roams, how much it
// follows a swarm, how wide a berth it gives a hazard, how fast it moves and how long a miss stops it.
// They share the lights, the hazards and the lure, so one can take what the other wanted. Pure: no DOM.
import { Profile, Inner, chemFor, clamp } from "./chem";
import { Sim } from "./sim";

export const DUET = 60; // seconds for one meeting
const near = (w: number) => Math.min(0.22, w * 0.35); // closer than this counts as side by side; less in a narrow field

export interface Tally { lights: number; lures: number; hits: number }
export interface Recap { secs: number; beside: number; escaped: number; me: Tally; them: Tally }

class Pilot {
  x: number; y: number; // where its body is now; set from outside before each step
  private tgt: { x: number; y: number; z: number; dead: number } | null = null;
  private form = 1; private until = 0; private stray = 0; private jolt = 0; private jx = 0; private jy = 0;
  constructor(public P: Profile, x: number, y: number, private rng: () => number) { this.x = x; this.y = y; }

  // A fright: thrown away from (fx, fy), as far as the alarm dial says.
  startle(fx: number, fy: number, k = 1) {
    const d = Math.hypot(this.x - fx, this.y - fy) + 1e-6;
    this.jolt = 0.35; this.jx = ((this.x - fx) / d) * k; this.jy = ((this.y - fy) / d) * k;
  }

  // Returns the velocity this one wants right now.
  step(sim: Sim, dt: number, slump: number, other: { x: number; y: number }): [number, number] {
    const P = this.P, t = sim.time, l = sim.lure;
    let gx = this.x, gy = this.y, speed = 0.22 + 0.3 * P.vivid;
    // A restless one leaves the chase now and then for whatever else is going on.
    // Each lure finds each of them in slightly different form, so equals do not always finish in the same order.
    if (l && l.age < dt * 1.5) { this.stray = 0; this.form = 0.82 + 0.36 * this.rng(); }
    if (l && P.hop > 0.4 && this.stray <= 0 && this.rng() < dt * 0.5 * P.hop) this.stray = 0.8 + 1.6 * P.hop;
    this.stray -= dt;
    if (l && P.drive > 0.2 && this.stray <= 0) {
      gx = l.x; gy = l.y;
      speed = (0.2 + 0.85 * P.drive) * this.form;
    } else {
      const g = this.tgt;
      if (!g || t > this.until || g.dead > 0 || g.z < 0) {
        // Pick the next light: near in depth, inside this one's range, better with company around it.
        const R = 0.14 + 0.9 * P.wide;
        let best = -1e9; this.tgt = null;
        for (const m of sim.motes) {
          if (m.dead > 0 || m.z < 0.03 || m.z > 0.5) continue;
          const d = Math.hypot(m.x - this.x, m.y - this.y);
          if (d > R) continue;
          let crowd = 0;
          if (P.link > 0.2) for (const o of sim.motes) if (o !== m && o.dead <= 0 && Math.abs(o.z - m.z) < 0.15 && Math.hypot(o.x - m.x, o.y - m.y) < 0.1) crowd++;
          const company = Math.hypot(m.x - other.x, m.y - other.y) < 0.2 ? 1 : 0;
          const sc = -m.z * 1.2 - d / R + P.link * (0.35 * Math.min(crowd, 4) + 0.5 * company) + this.rng() * (0.2 + 0.8 * P.hop);
          if (sc > best) { best = sc; this.tgt = m; }
        }
        this.until = t + 3.6 - 3.1 * P.hop;
      }
      if (this.tgt) { gx = this.tgt.x; gy = this.tgt.y; }
    }
    // Hazards: the louder they read, the wider the berth.
    const berth = 0.05 + 0.24 * P.alarm;
    for (const th of sim.thorns) {
      if (th.z < -0.03 || th.z > 0.3) continue;
      const dx = this.x - th.x, dy = this.y - th.y, d = Math.hypot(dx, dy) + 1e-6;
      if (d < berth) { const f = (1 - d / berth) * (1 - th.z / 0.3) * 0.5; gx += (dx / d) * f; gy += (dy / d) * f; }
    }
    // A miss takes the wind out for a while, as much as the dial says.
    speed *= 1 - 0.92 * slump * P.fall;
    const dx = gx - this.x, dy = gy - this.y, d = Math.hypot(dx, dy);
    let vx = 0, vy = 0;
    if (d > 1e-5) { const s = Math.min(speed, d / dt); vx = (dx / d) * s; vy = (dy / d) * s; }
    if (this.jolt > 0) { this.jolt -= dt; vx += this.jx * 0.9; vy += this.jy * 0.9; }
    return [vx, vy];
  }
}

export class Duet {
  t = 0;
  done = false;
  recap: Recap = { secs: 0, beside: 0, escaped: 0, me: { lights: 0, lures: 0, hits: 0 }, them: { lights: 0, lures: 0, hits: 0 } };
  private a: Pilot; private b: Pilot;
  // The second body keeps its own inner state; the first one's lives in the field itself.
  private in: Inner = { time: 0, cyc: 0.04, urge: 0, streak: 0, slump: 0, calm: 0, lure: false, hueT: 0 };
  private bx: number; private by: number; private inv = 0; private bvx = 0; private bvy = 0; private turn = false;

  constructor(public sim: Sim, me: Profile, public them: Profile, seed = 1) {
    let s = seed >>> 0;
    const rng = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    sim.profile = me; sim.mode = "X";
    sim.p.x = sim.w * 0.3; this.bx = sim.w * 0.7; this.by = 0.5;
    this.a = new Pilot(me, sim.p.x, sim.p.y, rng);
    this.b = new Pilot(them, this.bx, this.by, rng);
    sim.guest = { x: this.bx, y: this.by, glow: 0.5, inv: 0, urge: 0, near: 0 };
  }

  step(dt: number) {
    if (this.done) return;
    const sim = this.sim, g = sim.guest!, R = this.recap, st = this.in;
    this.t += dt; R.secs = this.t;
    this.a.x = sim.p.x; this.a.y = sim.p.y;
    this.b.x = this.bx; this.b.y = this.by;
    const [avx, avy] = this.a.step(sim, dt, sim.slump, { x: this.bx, y: this.by });
    const [bvx, bvy] = this.b.step(sim, dt, st.slump, sim.p);

    // The second body: follows its pilot, builds its own urge, gathers, gets hit, can take the lure.
    st.time = sim.time; st.cyc = sim.cyc; st.lure = !!sim.lure; st.hueT = sim.hueT;
    const cb = chemFor("X", st, this.them);
    st.slump = Math.max(0, st.slump - dt / 9); st.calm = Math.max(0, st.calm - dt / 3.5); st.streak = Math.max(0, st.streak - dt / 45);
    this.inv = Math.max(0, this.inv - dt);
    // Both bodies move alike: at the pace their pilot asks for, plus the pull of the lure.
    const drag = (c: { warmth: number }) => 9 + 6 * c.warmth;
    let px = 0, py = 0;
    const lu = sim.lure;
    if (lu) {
      const dx = lu.x - this.bx, dy = lu.y - this.by, d = Math.hypot(dx, dy) + 1e-6, f = (cb.pull * (1 + Math.min(lu.age / 6, 1))) / drag(cb);
      px = (dx / d) * f; py = (dy / d) * f;
    }
    // It picks up speed as slowly as the first body does.
    const ease = Math.min(1, dt * drag(cb));
    this.bvx += (bvx + px - this.bvx) * ease; this.bvy += (bvy + py - this.bvy) * ease;
    this.bx = clamp(this.bx + this.bvx * dt, 0.01, sim.w - 0.01);
    this.by = clamp(this.by + this.bvy * dt, 0.01, 0.99);
    if (!sim.lure) {
      st.urge = Math.min(1, st.urge + cb.urgeRate * dt);
      if (st.urge >= 1) sim.urge = 1; // its urge calls the lure into the shared field
    }
    const l = sim.lure;
    if (l && Math.hypot(l.x - this.bx, l.y - this.by) < 0.038) {
      // The second body takes it. For the first one that is a miss.
      sim.pops.push({ x: l.x, y: l.y, z: 0, h: 0.5, t0: sim.time, big: true });
      sim.events.push({ t: "capture", x: l.x / sim.w });
      sim.lure = null; sim.urge = 0; sim.slump = 0.6; sim.streak = Math.max(0, sim.streak - 1);
      st.urge = 0; st.calm = 1; st.slump = 0; st.streak = Math.min(5, st.streak + 1);
      g.glow = Math.min(1, g.glow + 0.25);
      R.them.lures++;
    }

    // Who gets first pick of a light both could reach changes every frame.
    const first = (this.turn = !this.turn);
    const pick = () => {
      // What the second body touches in the shared field.
      const reach = 0.035 + 0.02 * cb.breadth, mag = 0.07 + 0.07 * cb.breadth;
      for (let i = 0; i < sim.motes.length; i++) {
        const m = sim.motes[i];
        if (m.dead > 0) continue;
        // Close to the plane, lights bend toward this body just as they do toward the first.
        if (m.z > 0 && m.z < 0.3) {
          const dx = this.bx - m.x, dy = this.by - m.y;
          if (Math.hypot(dx, dy) < mag) { const f = Math.min(1, (1 - m.z / 0.3) * dt * 7); m.x += dx * f; m.y += dy * f; }
        }
        if (m.z > 0.03 || m.z < -0.05 || Math.hypot(m.x - this.bx, m.y - this.by) > reach) continue;
        const n0 = sim.events.length;
        sim.gather(i, g, cb);
        for (let j = n0; j < sim.events.length; j++) if (sim.events[j].t === "mote") R.them.lights++;
      }
    };
    if (first) pick();
    const before = sim.events.length;
    // The first body is a spring to a pointer: hold the pointer far enough ahead that it moves at the asked pace.
    const lead = drag(sim.chem) / (40 * sim.chem.gain);
    sim.step(dt, sim.p.x + avx * lead, sim.p.y + avy * lead);
    for (let i = before; i < sim.events.length; i++) {
      const e = sim.events[i];
      if (e.t === "mote") R.me.lights++;
      else if (e.t === "capture") { R.me.lures++; st.slump = 0.6; st.urge = 0; st.streak = Math.max(0, st.streak - 1); }
      else if (e.t === "escape") { R.escaped++; st.slump = 1; st.urge = 0; }
      else if (e.t === "thorn") {
        R.me.hits++;
        // A fright travels: the other one jumps too if it is close and easily alarmed.
        if (Math.hypot(sim.p.x - this.bx, sim.p.y - this.by) < 0.3) this.b.startle(sim.p.x, sim.p.y, this.them.alarm);
      }
    }
    if (!first) pick();
    for (const th of sim.thorns) {
      if (Math.abs(th.z) > 0.03 || this.inv > 0 || Math.hypot(th.x - this.bx, th.y - this.by) > th.r + 0.012) continue;
      this.inv = 1.2; g.glow = Math.max(0.12, g.glow - 0.18);
      this.b.startle(th.x, th.y, 1);
      sim.events.push({ t: "thorn", x: th.x / sim.w });
      R.them.hits++;
      if (Math.hypot(sim.p.x - this.bx, sim.p.y - this.by) < 0.3) this.a.startle(this.bx, this.by, this.a.P.alarm);
    }
    g.glow = Math.max(0.12, g.glow - 0.01 * dt);
    const apart = Math.hypot(sim.p.x - this.bx, sim.p.y - this.by);
    const NEAR = near(sim.w);
    if (apart < NEAR) R.beside += dt;
    g.x = this.bx; g.y = this.by; g.inv = this.inv; g.urge = sim.lure ? 0 : st.urge; g.near = clamp(1 - apart / NEAR);
    if (this.t >= DUET) this.done = true;
  }
}
