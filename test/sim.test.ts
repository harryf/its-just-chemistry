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
