// Brain chemistry as numbers. Pure functions, no DOM.
// Every screen and sound parameter is read from one Chem vector, so the same
// field can be shown through either chemistry and morphed between them.

export type Mode = "T" | "E" | "X";

// A personal reading of the field: eight dials, each 0..1. Mode "X" runs on these.
export const TRAITS = ["drive", "hop", "wide", "link", "alarm", "vivid", "tide", "fall"] as const;
export type Trait = (typeof TRAITS)[number];
export type Profile = Record<Trait, number>;
export const MID: Profile = { drive: 0.5, hop: 0.5, wide: 0.5, link: 0.5, alarm: 0.5, vivid: 0.5, tide: 0.5, fall: 0.5 };
export const encode = (p: Profile) => TRAITS.map((k) => Math.round(clamp(p[k]) * 15).toString(16)).join("");
export function decode(code: string): Profile | null {
  if (!/^[0-9a-f]{8}$/.test(code)) return null;
  const p = { ...MID };
  TRAITS.forEach((k, i) => (p[k] = parseInt(code[i], 16) / 15));
  return p;
}

export const E_CYCLE = 110; // seconds for one full ovarian cycle (28 days compressed)
export const DAY = 70; // seconds for one daily testosterone wave

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const bump = (p: number, c: number, w: number) => Math.exp(-(((p - c) / w) ** 2));
const wrapBump = (p: number, c: number, w: number) =>
  Math.max(bump(p, c, w), bump(p - 1, c, w), bump(p + 1, c, w));

// Stylised textbook curves over cycle position p in 0..1.
export const oestradiol = (p: number) =>
  clamp(0.06 + 0.94 * bump(p, 0.44, 0.09) + 0.45 * bump(p, 0.74, 0.1));
export const progesterone = (p: number) => bump(p, 0.74, 0.11);
export const withdrawal = (p: number) => wrapBump(p, 0.93, 0.055);
export const lowEbb = (p: number) => wrapBump(p, 0.08, 0.08);

export type Phase = "low" | "rise" | "peak" | "luteal" | "withdrawal";
export function phaseOf(p: number): Phase {
  if (p >= 0.86 || p < 0.02) return "withdrawal";
  if (p < 0.2) return "low";
  if (p < 0.37) return "rise";
  if (p < 0.52) return "peak";
  return "luteal";
}

export interface Chem {
  mix: number; // 0 = testosterone field, 1 = oestradiol field (for cross-fades)
  drive: number; // urge pressure, 0..1
  urgeRate: number; // how fast the urge builds on its own, per second
  pull: number; // force of the lure on the body
  tunnel: number; // loss of the periphery, 0..1
  gain: number; // speed and snap of movement
  threat: number; // how loud a hazard reads, 0..1.5
  breadth: number; // how much of the field registers at once, 0..1
  link: number; // threads between signals, 0..1
  warmth: number; // sedative padding, 0..1
  jitter: number; // raw edge, 0..1
  spectrum: number; // width of colour and pitch, 0..1
  hue: number; // base hue in degrees
  tempo: number; // pulses per second
  bright: number; // overall light, 0..1
}

export interface Inner {
  time: number;
  cyc: number;
  urge: number;
  streak: number; // 0..5, wins in a row
  slump: number; // 0..1 after a miss
  calm: number; // 0..1 short quiet after a hit
  lure: boolean;
  hueT: number;
}

export function chemFor(mode: Mode, s: Inner, pf: Profile = MID): Chem {
  if (mode === "X") return chemX(s, pf);
  if (mode === "T") {
    const day = 0.5 + 0.5 * Math.cos((2 * Math.PI * s.time) / DAY);
    const st = s.streak / 5;
    const want = s.lure ? 1 : s.urge ** 2;
    return {
      mix: 0,
      drive: s.urge,
      urgeRate: (0.085 + 0.04 * day) * (1 + 0.5 * st) * (1 - 0.6 * s.slump) * (1 - s.calm),
      pull: 3.2,
      tunnel: clamp((0.15 + 0.75 * want) * (1 - s.calm) * (1 - 0.5 * s.slump)),
      gain: clamp(0.95 + 0.1 * day + 0.5 * st - 0.45 * s.slump, 0.45, 1.6),
      threat: clamp(0.3 - 0.18 * st + 0.1 * s.slump, 0.1, 1.5),
      breadth: clamp(0.3 * (1 - want) + 0.45 * s.calm),
      link: 0.06,
      warmth: 0,
      jitter: 0,
      spectrum: 0.1 + 0.15 * s.calm,
      hue: s.hueT,
      tempo: 1.3 + 2.4 * s.urge + 0.3 * st,
      bright: clamp(0.62 + 0.3 * st + 0.15 * s.calm - 0.4 * s.slump, 0.2, 1),
    };
  }
  const p = s.cyc;
  const e = oestradiol(p);
  const g = progesterone(p);
  const w = withdrawal(p);
  const l = lowEbb(p);
  const ov = bump(p, 0.46, 0.06);
  return {
    mix: 1,
    drive: s.urge,
    urgeRate: 0.012 + 0.035 * ov,
    pull: 0.9,
    tunnel: clamp(0.05 + (s.lure ? 0.22 : 0) + 0.25 * w),
    gain: clamp(0.78 + 0.5 * e - 0.22 * g - 0.12 * l + 0.1 * w, 0.45, 1.6),
    threat: clamp(0.5 + 0.12 * e - 0.3 * g * (1 - w) + 0.95 * w + 0.15 * l, 0.1, 1.5),
    breadth: clamp(0.4 + 0.6 * e + 0.05 * g - 0.2 * l - 0.15 * w),
    link: clamp(0.08 + 0.92 * e),
    warmth: clamp(g * (1 - 0.7 * w)),
    jitter: w,
    spectrum: clamp(0.22 + 0.78 * e),
    hue: (s.hueT + 140 + s.time * 7) % 360, // drifts round the whole wheel; no phase owns a colour
    tempo: 0.9 + 0.5 * e - 0.35 * g + 0.9 * w,
    bright: clamp(0.42 + 0.5 * e + 0.12 * g - 0.12 * l),
  };
}

export function mixAngle(a: number, b: number, t: number) {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  return (((a + d * t) % 360) + 360) % 360;
}

export function blend(a: Chem, b: Chem, t: number): Chem {
  const o = { ...a } as Chem;
  for (const k of Object.keys(a) as (keyof Chem)[]) {
    o[k] = k === "hue" ? mixAngle(a.hue, b.hue, t) : a[k] + (b[k] - a[k]) * t;
  }
  return o;
}

// The personal chemistry. Each dial moves one part of the reading; "tide" decides
// how far the slow cycle swings everything else.
function chemX(s: Inner, P: Profile): Chem {
  const p = s.cyc, sw = P.tide;
  const k = 1 + sw * (oestradiol(p) - 0.55) * 1.2; // overall level, swinging with the tide
  const g = sw * progesterone(p);
  const w = sw * withdrawal(p);
  const st = s.streak / 5;
  const want = s.lure ? 1 : s.urge ** 2;
  const narrow = 1 - P.wide;
  const sl = s.slump * (0.2 + 0.9 * P.fall);
  return {
    mix: clamp(0.25 + 0.6 * P.wide - 0.35 * P.drive + 0.3 * sw),
    drive: s.urge,
    urgeRate: (0.012 + 0.12 * P.drive + 0.05 * P.hop) * (1 + 0.5 * st) * (1 - 0.6 * sl) * (1 - s.calm),
    pull: 0.5 + 2.9 * P.drive,
    tunnel: clamp((0.04 + (0.1 + 0.8 * want) * narrow) * (1 - s.calm) * (1 - 0.5 * sl) + 0.25 * w),
    gain: clamp(0.8 + 0.2 * P.drive + 0.4 * (k - 1) - 0.22 * g + 0.5 * st * P.drive - 0.45 * sl, 0.45, 1.6),
    threat: clamp(0.1 + 1.05 * P.alarm - 0.3 * g * (1 - w) + 0.8 * w - 0.15 * st * P.drive, 0.1, 1.5),
    breadth: clamp((0.12 + 0.85 * P.wide) * k * (1 - 0.6 * want * narrow) + 0.4 * s.calm * narrow),
    link: clamp((0.04 + 0.96 * P.link) * k),
    warmth: clamp(g * (1 - 0.7 * w)),
    jitter: clamp(w + 0.8 * Math.max(0, P.alarm - 0.8)),
    spectrum: clamp((0.08 + 0.92 * P.vivid) * k),
    hue: (s.hueT + s.time * 7 * P.vivid) % 360,
    tempo: 0.9 + 2.2 * s.urge * P.drive + 0.5 * P.hop + 0.9 * w - 0.35 * g,
    bright: clamp((0.45 + 0.45 * P.vivid) * (0.85 + 0.15 * k) + 0.2 * st - 0.4 * sl + 0.1 * g, 0.2, 1),
  };
}
