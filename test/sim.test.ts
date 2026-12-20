import { expect, test } from "bun:test";
import { chemFor, oestradiol, progesterone, phaseOf, Inner, MID, encode, decode } from "../src/chem";
import { Sim } from "../src/sim";

const base: Inner = { time: 0, cyc: 0, urge: 0, streak: 0, slump: 0, calm: 0, lure: false, hueT: 0 };
const argmax = (f: (p: number) => number) => {
  let best = 0;
  for (let p = 0; p < 1; p += 0.005) if (f(p) > f(best)) best = p;
  return best;
};

test("oestradiol peaks before mid cycle, progesterone after", () => {
  expect(argmax(oestradiol)).toBeCloseTo(0.44, 1);
  expect(argmax(progesterone)).toBeCloseTo(0.74, 1);
  expect(oestradiol(0.74)).toBeGreaterThan(0.4);
  expect(oestradiol(0.95)).toBeLessThan(0.15);
});

test("phases come in order", () => {
  expect([0.1, 0.3, 0.45, 0.7, 0.93].map(phaseOf)).toEqual(["low", "rise", "peak", "luteal", "withdrawal"]);
});

test("E peak is wide, linked and colourful", () => {
  const c = chemFor("E", { ...base, cyc: 0.44 });
  expect(c.link).toBeGreaterThan(0.9);
  expect(c.spectrum).toBeGreaterThan(0.9);
  expect(c.breadth).toBeGreaterThan(0.9);
  expect(c.jitter).toBeLessThan(0.05);
});

test("E luteal is warm and padded, withdrawal is loud and raw", () => {
  const lut = chemFor("E", { ...base, cyc: 0.74 });
  const wd = chemFor("E", { ...base, cyc: 0.93 });
  expect(lut.warmth).toBeGreaterThan(0.9);
  expect(lut.threat).toBeLessThan(0.35);
  expect(wd.threat).toBeGreaterThan(1.2);
  expect(wd.warmth).toBeLessThan(0.2);
  expect(wd.jitter).toBeGreaterThan(0.9);
});

test("T is narrow, tunnels on a lure, and reads hazards quietly", () => {
  const idle = chemFor("T", base);
  const hunt = chemFor("T", { ...base, urge: 1, lure: true });
  const peak = chemFor("E", { ...base, cyc: 0.44 });
  expect(hunt.tunnel).toBeGreaterThan(0.8);
  expect(idle.spectrum).toBeLessThan(0.2);
  expect(idle.threat).toBeLessThan(peak.threat);
  expect(idle.link).toBeLessThan(0.1);
  expect(chemFor("T", { ...base, streak: 5 }).threat).toBeLessThan(idle.threat);
  expect(chemFor("T", { ...base, streak: 5 }).gain).toBeGreaterThan(idle.gain);
});

function run(s: Sim, secs: number, aim?: (s: Sim) => [number, number]) {
  const seen: string[] = [];
  for (let t = 0; t < secs; t += 1 / 60) {
    const [x, y] = aim ? aim(s) : [s.w / 2, 0.5];
    s.step(1 / 60, x, y);
    for (const e of s.events) seen.push(e.t);
    s.events.length = 0;
  }
  return seen;
}

test("T: the urge becomes a lure without any input", () => {
  expect(run(new Sim(1, "T"), 20)).toContain("lure");
});

test("E at the low ebb: no lure in the first 20 seconds", () => {
  expect(run(new Sim(1, "E"), 20)).not.toContain("lure");
});

test("T: catching the lure raises the streak and opens a calm", () => {
  const s = new Sim(2, "T");
  const seen = run(s, 40, (q) => (q.lure ? [q.lure.x, q.lure.y] : [q.w / 2, 0.5]));
  expect(seen).toContain("capture");
  expect(s.streak).toBeGreaterThan(0);
});

test("T: a missed lure drops into a slump", () => {
  const s = new Sim(3, "T");
  let slumped = false;
  for (let t = 0; t < 40 && !slumped; t += 1 / 60) {
    if (s.lure) { s.p.x = s.lure.x > s.w / 2 ? 0.05 : s.w - 0.05; s.p.vx = 0; }
    s.step(1 / 60, s.p.x, s.p.y);
    if (s.events.some((e) => e.t === "escape")) slumped = s.slump > 0.9;
    s.events.length = 0;
  }
  expect(slumped).toBe(true);
});

function cluster(mode: "T" | "E", cyc: number) {
  const s = new Sim(4, mode);
  s.cyc = cyc;
  s.chem = chemFor(mode, s.inner());
  s.thorns.length = 0;
  for (const m of s.motes) m.dead = 99;
  const ring = [[0, 0], [0.08, 0], [-0.08, 0], [0, 0.08], [0, -0.08]];
  ring.forEach(([dx, dy], i) => Object.assign(s.motes[i], { x: s.p.x + dx, y: s.p.y + dy, z: 0, vx: 0, vy: 0, dead: 0 }));
  s.step(1 / 60, s.p.x, s.p.y);
  return s.events.filter((e) => e.t === "mote").length;
}

test("one touch answers in a chain at the E peak, singly under T", () => {
  expect(cluster("E", 0.44)).toBe(5);
  expect(cluster("T", 0.44)).toBe(1);
});

test("same seed, same field", () => {
  const a = new Sim(9, "E"), b = new Sim(9, "E");
  run(a, 5); run(b, 5);
  expect(a.p).toEqual(b.p);
  expect(a.motes[10]).toEqual(b.motes[10]);
});

test("signals come out of the depth and reach the body plane", () => {
  const s = new Sim(5, "E");
  const far = s.motes.filter((m) => m.z > 0.5).length;
  expect(far).toBeGreaterThan(30);
  expect(run(s, 20)).toContain("mote");
  expect(s.motes.every((m) => m.z <= 1 && m.z >= -0.21)).toBe(true);
});

test("a personal chemistry travels in a link and comes back the same", () => {
  const p = { ...MID, drive: 1, wide: 0, alarm: 14 / 15 };
  expect(encode(p)).toHaveLength(8);
  const back = decode(encode(p))!;
  expect(back.drive).toBe(1);
  expect(back.wide).toBe(0);
  expect(encode(back)).toBe(encode(p));
  expect(decode("zzzz")).toBeNull();
});

test("X: each dial moves its own part of the reading", () => {
  const at = (o: object, i: object = {}) => chemFor("X", { ...base, ...i }, { ...MID, ...o });
  expect(at({ drive: 1 }).pull).toBeGreaterThan(at({ drive: 0 }).pull * 3);
  expect(at({ wide: 0 }, { urge: 1, lure: true }).tunnel).toBeGreaterThan(0.8);
  expect(at({ wide: 1 }, { urge: 1, lure: true }).tunnel).toBeLessThan(0.1);
  expect(at({ link: 1 }).link).toBeGreaterThan(at({ link: 0 }).link + 0.5);
  expect(at({ alarm: 1 }).threat).toBeGreaterThan(1);
  expect(at({ alarm: 0 }).threat).toBeLessThan(0.3);
  expect(at({ vivid: 1 }).spectrum).toBeGreaterThan(at({ vivid: 0 }).spectrum + 0.5);
  expect(at({ tide: 0 }, { cyc: 0.93 }).jitter).toBe(0);
  expect(at({ tide: 1 }, { cyc: 0.93 }).jitter).toBeGreaterThan(0.9);
  expect(at({ fall: 1 }, { slump: 1 }).bright).toBeLessThan(at({ fall: 0 }, { slump: 1 }).bright);
});

test("X: a restless reading lights a second lure before the first is caught", () => {
  const count = (hop: number) => {
    const s = new Sim(6, "X", 1.6, { ...MID, drive: 1, hop });
    let n = 0;
    for (let t = 0; t < 30; t += 1 / 60) {
      if (s.lure) { s.p.x = s.lure.x > s.w / 2 ? 0.05 : s.w - 0.05; s.p.vx = 0; }
      s.step(1 / 60, s.p.x, s.p.y);
      n += s.events.filter((e) => e.t === "lure").length;
      s.events.length = 0;
    }
    return n;
  };
  expect(count(1)).toBeGreaterThan(count(0) * 2);
});

// --- Finding a chemistry from play ---
import { Learner, RUN } from "../src/learn";
import { TRAITS } from "../src/chem";

type Bot = (s: Sim, L: Learner, t: number, p: { x: number; y: number }) => void;
function play(bot: Bot, secs = RUN + 1) {
  const s = new Sim(11, "X", 1.6);
  const L = new Learner(s);
  const p = { x: 0.8, y: 0.5 };
  let bangs = 0, escapes = 0, captures = 0;
  for (let i = 0; i < secs * 60; i++) {
    bot(s, L, i / 60, p);
    p.x = Math.min(1.6, Math.max(0, p.x)); p.y = Math.min(1, Math.max(0, p.y));
    L.step(1 / 60, p.x, p.y);
    s.step(1 / 60, p.x, p.y);
    for (const e of s.events) { if (e.t === "bang") bangs++; if (e.t === "escape") escapes++; if (e.t === "capture") captures++; }
    s.events.length = 0;
  }
  return { s, L, bangs, escapes, captures };
}
const go = (p: { x: number; y: number }, x: number, y: number, v: number) => {
  const d = Math.hypot(x - p.x, y - p.y);
  if (d > 1e-4) { p.x += ((x - p.x) / d) * Math.min(d, v / 60); p.y += ((y - p.y) / d) * Math.min(d, v / 60); }
};
// Roams the whole field on a slow figure; leaves everything staged alone.
const drifter: Bot = (_s, _L, t, p) => go(p, 0.8 + 0.7 * Math.cos(t / 3), 0.5 + 0.4 * Math.sin(t / 2), 0.25);
// Sits near one place, goes hard for every lure, jumps at a bang and stops dead after a miss.
let bangAt = -9, missed = -9;
const hunter: Bot = (s, L, t, p) => {
  if (t < 0.02) { bangAt = -9; missed = -9; }
  if (s.thorns.some((q) => q.z < 0.08 && q.z > 0.05 && q.vx === 0 && Math.hypot(q.x - p.x, q.y - p.y) < 0.14) && t - bangAt > 3) bangAt = t;
  if (L.known.has("hop") && !s.lure && t > 62 && missed < 0) missed = t;
  if (missed > 0) return;
  if (t - bangAt < 0.6) { p.x += 0.02; p.y -= 0.015; return; }
  if (s.lure) go(p, s.lure.x, s.lure.y, 1.2);
  else go(p, 0.8 + 0.05 * Math.cos(t * 2), 0.5 + 0.05 * Math.sin(t * 2), 0.2);
};

test("a run reads all eight dials and hands the field over to them", () => {
  const { s, L, bangs, escapes } = play(hunter);
  expect(L.done).toBe(true);
  expect(TRAITS.every((k) => L.known.has(k))).toBe(true);
  expect(bangs).toBe(2);
  expect(escapes).toBeGreaterThanOrEqual(1); // the last lure cannot be caught
  expect(encode(s.profile)).toBe(encode(L.est));
});

test("the same field reads two ways of playing apart", () => {
  const h = play(hunter).L.est, d = play(drifter).L.est;
  expect(h.drive).toBeGreaterThan(0.7);
  expect(d.drive).toBeLessThan(0.45);
  expect(d.wide).toBeGreaterThan(h.wide + 0.3);
  expect(h.alarm).toBeGreaterThan(d.alarm + 0.3);
  expect(h.fall).toBeGreaterThan(d.fall + 0.3);
});

test("going for the far sparkle reads as a jump; staying for the swarm reads as linked", () => {
  const jumper: Bot = (s, L, t, p) => {
    const sp = (L as unknown as { spark: { x: number; y: number } | null }).spark;
    const sw = (L as unknown as { swarm: { x: number; y: number }[] }).swarm;
    if (sp && !L.known.has("hop")) go(p, sp.x, sp.y, 1);
    else if (sw.length && !L.known.has("link")) go(p, sw[0].x, sw[0].y, 1);
    else if (s.lure) go(p, s.lure.x, s.lure.y, 0.8);
    else go(p, 0.8 + 0.3 * Math.cos(t), 0.5 + 0.2 * Math.sin(t), 0.3);
  };
  const j = play(jumper).L.est, h = play(hunter).L.est;
  expect(j.hop).toBeGreaterThan(0.8);
  expect(h.hop).toBeLessThan(0.3);
  expect(j.link).toBeGreaterThan(h.link + 0.3);
});

test("with nobody steering the run starts over and keeps the middle", () => {
  const { L } = play((_s, _L, _t, _p) => {});
  expect(L.done).toBe(false);
  expect(L.known.size).toBeLessThan(8);
});

// --- Two chemistries meet ---
import { compare, TIPS } from "../src/meet";

test("a meeting sorts the dials into differences and matches, with the name filled in", () => {
  const me = { ...MID, drive: 0.1, alarm: 0.9, vivid: 0.8 }, them = { ...MID, drive: 0.95, alarm: 0.2, vivid: 0.85 };
  const m = compare(me, them, "Robin");
  expect(m.differ.map((d) => d.k)).toEqual(["drive", "alarm"]);
  expect(m.differ[0].text).toBe(TIPS.drive.more.replace(/\{n\}/g, "Robin"));
  expect(m.differ[1].text).toBe(TIPS.alarm.less.replace(/\{n\}/g, "Robin"));
  expect(m.match.length).toBe(6);
  expect(m.match.find((x) => x.k === "vivid")!.text).toBe(TIPS.vivid.high);
  expect(m.alike).toBeCloseTo(1 - (0.85 + 0.7 + 0.05) / 8, 5);
  expect(JSON.stringify(m)).not.toContain("{n}");
  expect(compare(me, me, "Robin").alike).toBe(1);
});

// --- Two bodies in one field ---
import { Duet, DUET } from "../src/duet";
import { recapLines } from "../src/meet";

function meetIn(a: typeof MID, b: typeof MID, seeds = 12, w = 0.46) {
  const sum = { al: 0, bl: 0, au: 0, bu: 0, ah: 0, bh: 0, bad: 0 };
  for (let seed = 1; seed <= seeds; seed++) {
    const s = new Sim(seed, "X", w, a), D = new Duet(s, a, b, seed * 7);
    for (let i = 0; i < (DUET + 1) * 60; i++) { D.step(1 / 60); s.events.length = 0; }
    const r = D.recap;
    if (!D.done || !Number.isFinite(s.p.x + s.p.y + s.guest!.x + s.guest!.y)) sum.bad++;
    sum.al += r.me.lights; sum.bl += r.them.lights; sum.au += r.me.lures; sum.bu += r.them.lures; sum.ah += r.me.hits; sum.bh += r.them.hits;
  }
  return sum;
}
const HUNT = { ...MID, drive: 1, wide: 0.1, alarm: 0.1, hop: 0.1 }, CALM = { ...MID, drive: 0.1, wide: 0.8, alarm: 0.8 };

test("two equal chemistries share one field evenly", () => {
  const r = meetIn(MID, MID);
  expect(r.bad).toBe(0);
  expect(r.au + r.bu).toBeGreaterThan(20);
  expect(Math.abs(r.au - r.bu) / (r.au + r.bu)).toBeLessThan(0.35);
  expect(Math.abs(r.al - r.bl) / (r.al + r.bl)).toBeLessThan(0.25);
});

test("in one field the dials decide who gets what, whichever side they sit on", () => {
  for (const [a, b, flip] of [[HUNT, CALM, 1], [CALM, HUNT, -1]] as const) {
    const r = meetIn(a, b);
    expect(r.bad).toBe(0);
    expect((r.au - r.bu) * flip).toBeGreaterThan(40); // the hunter takes the lures
    expect((r.bl - r.al) * flip).toBeGreaterThan(0); // the calm one gathers more lights
    expect((r.ah - r.bh) * flip).toBeGreaterThan(5); // and is hit less
  }
});

test("the recap says what happened in plain lines", () => {
  const lines = recapLines({ secs: 60, beside: 30, escaped: 1, me: { lights: 40, lures: 0, hits: 1 }, them: { lights: 12, lures: 3, hits: 4 } }, "Robin");
  expect(lines).toEqual([
    "You stayed side by side 50% of the time.",
    "4 lures came up. You took none, Robin took 3, 1 got away.",
    "You gathered 40 lights, Robin 12.",
    "Dark shapes hit you once and Robin 4 times.",
  ]);
});
