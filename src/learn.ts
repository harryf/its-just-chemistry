// Finding a chemistry from play. One run of about 70 seconds stages eight small
// moments in the field and reads each dial from how the pointer answers.
// Only the pointer is read (what the player asks for), never the body, so the
// pull of the field cannot flatter the result. Pure: no DOM.
import { Profile, Trait, MID, TRAITS, clamp } from "./chem";
import { Sim, Mote } from "./sim";

const BIN = 0.25; // seconds per bucket of pointer travel
const COLS = 6, ROWS = 4;
export const RUN = 70; // seconds for one run
const FREE: [number, number][] = [[0, 5], [16, 24], [27, 41]]; // nothing staged: roaming counts here

export class Learner {
  t = 0;
  done = false;
  est: Profile = { ...MID };
  known = new Set<Trait>();
  // The field during the run: middle of every dial, no tide and no hopping, so each moment is the same for everyone.
  probe: Profile = { ...MID, hop: 0, tide: 0 };
  private bins: number[] = [];
  private px = NaN; private py = NaN;
  private cells = new Set<number>();
  private toward = 0; private chase = 0; private lat = -1; private lureAge = 0;
  private swarm: Mote[] = []; private got = new Set<Mote>(); private hive = { x: 0, y: 0, stay: 0 };
  private spark: { x: number; y: number; d0: number; dmin: number; t0: number; to: number; away: number } | null = null;
  private bangs: number[] = [];
  private fired = new Set<string>();
  private missAt = -1;
  private darts: { t0: number; was: number; rt: number }[] = [];

  constructor(public sim: Sim) {
    sim.profile = this.probe;
  }

  private once(key: string, at: number) {
    if (this.t < at || this.fired.has(key)) return false;
    this.fired.add(key);
    return true;
  }
  private path(a: number, b: number) {
    let s = 0;
    for (let i = Math.max(0, Math.floor(a / BIN)); i < Math.min(this.bins.length, Math.ceil(b / BIN)); i++) s += this.bins[i] ?? 0;
    return s;
  }
  private set(k: Trait, v: number) {
    this.est[k] = clamp(v);
    this.known.add(k);
  }
  // Rise the urge over three seconds so the lure arrives the way it does in play.
  private ramp(at: number) {
    if (this.sim.lure) return;
    this.sim.urge = this.t >= at ? 1 : clamp((this.t - (at - 3)) / 3) * 0.97;
  }

  step(dt: number, tx: number, ty: number) {
    if (this.done) return;
    const s = this.sim, t = (this.t += dt);
    if (Number.isNaN(this.px)) { this.px = tx; this.py = ty; }
    const vx = (tx - this.px) / dt, vy = (ty - this.py) / dt, moved = Math.hypot(tx - this.px, ty - this.py);
    // Directions are taken from where the pointer was, so a pointer that lands right on its target still counts.
    const ox = this.px, oy = this.py;
    this.px = tx; this.py = ty;
    const b = Math.floor(t / BIN);
    this.bins[b] = (this.bins[b] ?? 0) + moved;

    if (FREE.some(([a, z]) => t >= a && t < z))
      this.cells.add(Math.min(COLS - 1, Math.floor((tx / s.w) * COLS)) + COLS * Math.min(ROWS - 1, Math.floor(ty * ROWS)));

    // The run holds the urge itself: a lure comes only when a moment calls for one.
    if (!s.lure) s.urge = 0;
    if (t < 6) this.ramp(5);
    else if (t >= 40 && t < 44) this.ramp(43);
    else if (t >= 57 && t < 61) this.ramp(60);

    // Wanting: how soon and how much of the time the pointer goes for the lure.
    const l = s.lure;
    // The second lure cannot be caught until the sparkle has been read, so there is a real choice then.
    if (l && l.age < dt * 1.5 && t >= 40 && t < 50) { l.slip = true; l.ttl = 9; }
    // The first lure cannot be caught for five seconds either: a catch by accident would read as a hunt.
    if (l && l.age < dt * 1.5 && t < 16) { l.slip = true; l.ttl = 10; this.lureAge = 0; }
    if (l && l.slip && t < 16 && l.age > 5) l.slip = false;
    if (l && l.slip && t < 40) {
      this.lureAge += dt;
      {
        const dx = l.x - ox, dy = l.y - oy, d = Math.hypot(dx, dy) + 1e-6;
        // Travel toward the lure against all travel: a chase is near 1, wandering cancels out to 0.
        const sp = Math.hypot(vx, vy), on = (vx * dx + vy * dy) / d;
        this.chase += sp * dt;
        this.toward += on * dt;
        if (this.lat < 0 && sp > 0.05 && on > 0.7 * sp) this.lat = this.lureAge;
      }
    }
    if (this.once("drive", 15)) {
      const f = this.chase > 0.15 ? this.toward / this.chase : 0;
      this.set("drive", f / 0.8 + (f > 0.3 && this.lat >= 0 && this.lat < 0.6 ? 0.1 : 0));
    }

    // One light or the whole swarm: a cluster arrives; staying to take it all reads as linked.
    if (this.once("swarm", 16)) {
      const [x, y] = this.spot(tx, ty, 0.3, null);
      this.swarm = s.cluster(x, y, 10, 0.25, 0.6);
      this.hive = { x, y, stay: 0 };
    }
    if (this.swarm.length && t < 23 && Math.hypot(tx - this.hive.x, ty - this.hive.y) < 0.12) this.hive.stay += dt;
    for (const m of this.swarm) if (m.dead > 0) this.got.add(m);
    // Passing through picks a few up by chance; staying is what counts.
    if (this.once("link", 23)) this.set("link", Math.min(this.got.size / 6, (this.hive.stay - 0.8) / 2.7));

    // A sudden bang: how far the pointer jumps against its own usual travel.
    for (const [key, at] of [["bang1", 24], ["bang2", 55]] as const) {
      if (this.once(key, at)) { s.bang(); this.bangs.push(t); }
    }
    // Something flies straight at the body: how long until the pointer is out of its way.
    for (const [key, at] of [["dart1", 25.5], ["dart2", 56.2]] as const) {
      if (this.once(key, at)) { s.dart(); this.darts.push({ t0: t, was: this.path(t - 0.5, t) / 0.5, rt: -1 }); }
    }
    // A reaction is a change: the pointer suddenly much faster than it was just before.
    for (const d of this.darts) if (d.rt < 0 && t - d.t0 > 0.1 && t - d.t0 < 1.4 && Math.hypot(vx, vy) > Math.max(0.3, 2.5 * d.was)) d.rt = t - d.t0;
    const dartDone = this.darts.length > 0 && t > this.darts[this.darts.length - 1].t0 + 1.4;
    if (this.bangs.length && dartDone && this.once("alarm" + this.darts.length, 0)) {
      const rs = this.bangs.map((tb) => {
        const usual: number[] = [];
        for (let a = tb - 6; a < tb - 0.7; a += 0.75) usual.push(this.path(a, a + 0.75));
        usual.sort((p, q) => p - q);
        return this.path(tb, tb + 1) / ((usual[Math.floor(usual.length / 2)] ?? 0) * (1 / 0.75) + 0.03);
      });
      const jump = clamp((rs.reduce((p, q) => p + q, 0) / rs.length - 0.9) / 2.4);
      // Out of the way within 0.4 s is the top of the dial; not at all is the bottom.
      const quick = this.darts.reduce((p, d) => p + (d.rt < 0 ? 0 : clamp((1.2 - d.rt) / 0.8)), 0) / this.darts.length;
      this.set("alarm", 0.65 * jump + 0.35 * quick);
    }

    // Soft, then loud: does the pointer come alive or pull back when everything is turned up?
    this.probe.vivid = t >= 27 && t < 34 ? 0.05 : t >= 34 && t < 41 ? 1 : 0.5;
    if (this.once("vivid", 41)) this.set("vivid", 0.5 + 0.45 * Math.log2((this.path(34, 41) + 0.05) / (this.path(27, 34) + 0.05)));

    // Something new sparkles on the far side while a lure is live.
    if (this.once("spark", 44.5)) {
      const [x, y] = this.spot(tx, ty, 0.36, l);
      s.cluster(x, y, 9, 0.12, 0.34, true);
      this.spark = { x, y, d0: Math.hypot(x - tx, y - ty), dmin: Math.hypot(x - tx, y - ty), t0: t, to: 0, away: 0 };
    }
    if (this.spark && t < this.spark.t0 + 4) {
      const k = this.spark, sx = k.x - ox, sy = k.y - oy, sd = Math.hypot(sx, sy) + 1e-6;
      k.dmin = Math.min(k.dmin, sd);
      if (l) {
        // Which of the two is the pointer heading for? Counted only while they lie in different directions.
        const lx = l.x - ox, ly = l.y - oy, ld = Math.hypot(lx, ly) + 1e-6;
        const vs = (vx * sx + vy * sy) / sd, vl = (vx * lx + vy * ly) / ld;
        if ((sx * lx + sy * ly) / (sd * ld) < 0.5) {
          k.to += (vs - vl) * dt;
          k.away += Math.hypot(vx, vy) * dt;
        }
      }
    }
    if (this.spark && this.once("hop", this.spark.t0 + 4)) {
      const k = this.spark;
      if (l && t < 59) l.slip = false;
      // With no lure to compete, only getting most of the way to the sparkle counts.
      // Net travel toward the sparkle and away from the lure, against all travel. Wandering sits low, a chase at the bottom.
      this.set("hop", k.away > 0.1 ? 0.2 + (0.9 * k.to) / k.away : ((k.d0 - k.dmin) / k.d0 - 0.45) / 0.45);
    }

    // A lure that cannot be caught, then the miss: how much of the usual travel is left afterwards.
    if (t >= 59 && l && l.age < dt * 1.5 && this.missAt < 0) l.slip = true;
    if (t >= 59 && l && l.slip && l.age > 4.5 && this.missAt < 0) { s.miss(); this.missAt = t; }
    if (this.missAt > 0 && this.once("fall", this.missAt + 4.5)) {
      let free = 0, len = 0;
      for (const [a, z] of FREE) { free += this.path(a, z); len += z - a; }
      this.set("fall", 1.1 - (this.path(this.missAt + 0.3, this.missAt + 4.5) / 4.2) / (free / len + 0.01));
    }

    if (this.once("wide", 41)) this.set("wide", (this.cells.size - 4) / 14);
    // Steady or in swings: how unequal the travel is from one four-second stretch to the next.
    if (this.once("tide", 41)) {
      const w: number[] = [];
      for (const a of [0, 16, 20, 27, 31, 35]) w.push(this.path(a, a + 4));
      const mean = w.reduce((p, q) => p + q, 0) / w.length;
      const sd = Math.sqrt(w.reduce((p, q) => p + (q - mean) ** 2, 0) / w.length);
      this.set("tide", (sd / (mean + 1e-6) - 0.3) / 0.7);
    }

    if (t >= RUN) {
      // Nobody steered: nothing was learned, so the run starts over.
      if (this.path(0, RUN) < 1.5) { this.reset(); return; }
      this.done = true;
      s.profile = { ...this.est };
    }
  }

  private reset() {
    const s = this.sim;
    Object.assign(this, new Learner(s));
  }

  // A place in the field about r away from the pointer: as far from the lure as the field allows,
  // and never closer than it has to be in a narrow (upright) field.
  private spot(tx: number, ty: number, r: number, l: { x: number; y: number } | null): [number, number] {
    const s = this.sim;
    let best: [number, number] = [s.w / 2, 0.5], score = -1;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * 6.283;
      const x = clamp(tx + Math.cos(a) * r, 0.08, s.w - 0.08), y = clamp(ty + Math.sin(a) * r, 0.1, 0.9);
      const sc = Math.min(Math.hypot(x - tx, y - ty), r) + (l ? 0.5 * Math.min(Math.hypot(x - l.x, y - l.y), 0.5) : 0);
      if (sc > score + 1e-9) { score = sc; best = [x, y]; }
    }
    return best;
  }

  // How far along, for the eight marks on screen.
  get marks() { return TRAITS.map((k) => this.known.has(k)); }
}
