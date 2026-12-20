import { Mode, Phase, Profile, Trait, MID, TRAITS, phaseOf, encode, decode, clamp } from "./chem";
import { Sim } from "./sim";
import { Sound } from "./audio";
import { Renderer } from "./render";
import { door, sigil, card, meet as drawMeet } from "./art";
import { compare, recapLines } from "./meet";
import { Duet } from "./duet";
import { Learner } from "./learn";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>("field"), hud = $<HTMLCanvasElement>("hud");
const menu = $("menu"), quiz = $("quiz"), notes = $("notes"), glyph = $("glyph"), hint = $("hint"), toast = $("toast");
const bShare = $("b-share"), bQuit = $("b-quit"), bInfo = $("b-info"), bTune = $("b-tune");
const sound = new Sound();
const bSound = $("b-sound");
const view = new Renderer($<HTMLCanvasElement>("bg"), cv, hud);
const q = new URLSearchParams(location.search);
// ?reset=1 forgets everything this device holds, then drops itself from the address so a reload does not repeat it.
let wiped = false;
if (q.has("reset")) {
  try { for (const k of ["ijc.profile", "ijc.brains", "ijc.name"]) localStorage.removeItem(k); wiped = true; } catch { /* private mode */ }
  q.delete("reset");
  try { history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash); } catch { /* file pages may refuse */ }
}
const KEY = "ijc.profile";

// A link can carry a chemistry: ?x=<eight dials> or ?m=T / ?m=E (older links used # in place of ?).
const hash = new URLSearchParams(location.hash.slice(1));
// Some apps glue the share text onto the end of the link, so only the first eight characters of x are read.
const shared = decode(((q.get("x") ?? hash.get("x") ?? "").match(/^[0-9a-f]{8}/) ?? [""])[0]);
// Names come from links, so they are only ever written as text, never as markup.
// The same glue can land in the name: cut it off there too.
const clean = (s: string) => s.replace(/[\u0000-\u001f<>]/g, "").replace(/\s*:?\s*(This is how|Compare your|Feel this brain).*$/i, "").trim().slice(0, 20);
type Brain = { n: string; x: string };
const OTHERS = "ijc.brains", NAME = "ijc.name";
let others: Brain[] = [];
try {
  const raw = JSON.parse(localStorage.getItem(OTHERS) ?? "[]");
  if (Array.isArray(raw)) others = raw.filter((b) => b && typeof b.n === "string" && decode(String(b.x))).map((b) => ({ n: clean(b.n) || "A friend", x: String(b.x) }))
    .filter((b, i, all) => all.findIndex((o) => o.n === b.n) === i).slice(0, 12); // one brain per name
} catch { /* private mode */ }
const saveOthers = () => { try { localStorage.setItem(OTHERS, JSON.stringify(others)); } catch { /* private mode */ } };
// A brain that arrives by link is kept with the other brains. The same name again replaces the old one.
let arrived: Brain | null = null;
if (shared) {
  arrived = { n: clean(q.get("n") ?? hash.get("n") ?? "") || "A friend", x: encode(shared) };
  others = [arrived, ...others.filter((b) => b.n !== arrived!.n)].slice(0, 12);
  saveOthers();
}
let guest: Brain | null = null; // whose brain is being played, when it is not mine
const lm = q.get("m") ?? hash.get("m");
const sharedMode = lm === "T" || lm === "E" ? (lm as Mode) : null;
let stored: Profile | null = null;
try { stored = decode(localStorage.getItem(KEY) ?? ""); } catch { /* private mode */ }
let mine: Profile | null = stored;

let sim = new Sim(7, "E", innerWidth / innerHeight);
sim.cyc = 0.33;
let playing = false;
let learner: Learner | null = null;
let duet: Duet | null = null;
const marks = $("marks"), found = $("found"), foundCv = found.querySelector("canvas")!;
const isFound = () => found.classList.contains("on");
let tx = sim.w / 2, ty = 0.5, moved = false;
let lastPhase: Phase | null = null;
const shown = new Map<string, number>();
let glyphTimer = 0, toastTimer = 0;

// Signs in place of captions: one small drawing per thing that just happened.
const SIGNS: Record<string, string> = {
  low: `<circle cx="24" cy="24" r="3"/>`,
  rise: `<path d="M10 38L22 26M22 26L22 12M22 26L38 20"/><circle cx="10" cy="38" r="2.5"/><circle cx="22" cy="26" r="2.5"/><circle cx="22" cy="12" r="2.5"/><circle cx="38" cy="20" r="2.5"/>`,
  peak: `<path d="M24 24L24 8M24 24L38 16M24 24L38 32M24 24L24 40M24 24L10 32M24 24L10 16M24 8L38 16L38 32L24 40L10 32L10 16Z"/><circle cx="24" cy="24" r="3"/>`,
  luteal: `<path d="M6 16q6-7 12 0t12 0 12 0M6 26q6-7 12 0t12 0 12 0M6 36q6-7 12 0t12 0 12 0"/>`,
  withdrawal: `<path d="M4 26l6-12 6 22 6-28 6 30 6-22 5 14 5-8"/>`,
  build: `<path d="M24 8a16 16 0 1 1-16 16"/><path d="M24 2l6 6-6 6"/>`,
  lure: `<circle cx="24" cy="24" r="16"/><circle cx="24" cy="24" r="8"/><circle cx="24" cy="24" r="1.5"/>`,
  hit: `<path d="M24 4v10M24 34v10M4 24h10M34 24h10M10 10l7 7M31 31l7 7M38 10l-7 7M17 31l-7 7"/>`,
  miss: `<path d="M6 16h14q12 0 20 20"/><path d="M34 34l6 2 2-6"/>`,
  chain: `<path d="M11 24h5M21 24h6M32 24h5"/><circle cx="8" cy="24" r="3"/><circle cx="18.5" cy="24" r="3"/><circle cx="29.5" cy="24" r="3"/><circle cx="40" cy="24" r="3"/>`,
  thorn: `<path d="M24 4l4 12 12-4-6 11 10 7-12 3 1 12-9-8-9 8 1-12-12-3 10-7-6-11 12 4z"/>`,
  sting: `<path d="M28 4L12 26h10l-4 18 18-24H25z"/>`,
  bang: `<path d="M28 4L12 26h10l-4 18 18-24H25z"/>`,
  hop: `<circle cx="10" cy="32" r="3"/><circle cx="38" cy="14" r="3"/><path d="M13 28q10-22 22-11" stroke-dasharray="3 4"/>`,
};
function sign(key: string, every = 45) {
  if (!playing) return;
  const now = performance.now() / 1000;
  if (now - (shown.get(key) ?? -999) < every) return;
  shown.set(key, now);
  glyph.innerHTML = `<svg viewBox="0 0 48 48">${SIGNS[key]}</svg>`;
  glyph.classList.add("on");
  clearTimeout(glyphTimer);
  glyphTimer = window.setTimeout(() => glyph.classList.remove("on"), 2600);
}
function tell(text: string, ms = 2200) {
  toast.textContent = text;
  toast.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("on"), ms);
}

// --- Steering by tilt -------------------------------------------------------
const RANGE = 17; // degrees from rest to the edge of the field
const tilt = { asked: false, live: false, x0: 0, y0: 0, set: false, sx: 0, sy: 0 };
// Browsers built into other apps (a link opened from a feed or a chat) hand out jumpy tilt readings,
// so there the finger steers and a note on the start screen offers the way out to the real browser.
const inApp = q.has("inapp") || /Instagram|FBAN|FBAV|FB_IAB|Threads|Line\/|musical_ly|Bytedance|Snapchat|LinkedInApp|Pinterest|Twitter/i.test(navigator.userAgent);
let touching = false;
function onTilt(e: DeviceOrientationEvent) {
  if (e.beta == null || e.gamma == null) return;
  const ang = (screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0) as number;
  let dx = e.gamma, dy = e.beta;
  if (ang === 90) { dx = e.beta; dy = -e.gamma; }
  else if (ang === 270 || ang === -90) { dx = -e.beta; dy = e.gamma; }
  else if (ang === 180) { dx = -e.gamma; dy = -e.beta; }
  if (!playing) { tilt.set = false; return; }
  // Raw readings shake. Each one moves the steady value a quarter of the way.
  if (!tilt.set) { tilt.sx = dx; tilt.sy = dy; }
  tilt.sx += (dx - tilt.sx) * 0.25; tilt.sy += (dy - tilt.sy) * 0.25;
  dx = tilt.sx; dy = tilt.sy;
  const hw = sim.w / 2;
  // While a finger steers, or at the first reading, rest is wherever the phone is now.
  if (!tilt.set || touching) {
    tilt.x0 = dx - ((tx - hw) / hw) * RANGE;
    tilt.y0 = dy - ((ty - 0.5) / 0.5) * RANGE;
    tilt.set = true;
    if (touching) return;
  }
  let nx = (dx - tilt.x0) / RANGE, ny = (dy - tilt.y0) / RANGE;
  // Past the edge the rest point follows, so the way back starts at once.
  if (Math.abs(nx) > 1) { tilt.x0 += (Math.abs(nx) - 1) * Math.sign(nx) * RANGE; nx = Math.sign(nx); }
  if (Math.abs(ny) > 1) { tilt.y0 += (Math.abs(ny) - 1) * Math.sign(ny) * RANGE; ny = Math.sign(ny); }
  if (!tilt.live) { tilt.live = true; hint.classList.add("on"); setTimeout(() => hint.classList.remove("on"), 4200); }
  moved = true;
  tx = hw + nx * hw;
  ty = 0.5 + ny * 0.5;
}
function askTilt() {
  if (inApp || tilt.asked || !("DeviceOrientationEvent" in window)) return;
  tilt.asked = true;
  const D = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
  if (typeof D.requestPermission === "function") {
    D.requestPermission().then((r) => { if (r === "granted") addEventListener("deviceorientation", onTilt); }).catch(() => { tilt.asked = false; });
  } else addEventListener("deviceorientation", onTilt);
}

// The game is made for an upright phone. Where the system allows, the screen is held upright;
// where it does not, a sign asks for the turn and the field waits.
const turn = $("turn");
const sideways = () => !turn.hidden;
function checkTurn() {
  turn.hidden = !(matchMedia("(pointer: coarse)").matches && innerWidth > innerHeight && innerHeight < 560);
}
addEventListener("resize", checkTurn);
checkTurn();
function holdUpright() {
  const o = screen.orientation as unknown as { lock?: (o: string) => Promise<void> };
  try { o?.lock?.("portrait").catch(() => {}); } catch { /* not allowed here */ }
}

// --- Screens ---------------------------------------------------------------
const meetEl = $("meet"), say = $("say"), sayName = $<HTMLInputElement>("say-name");
function show(which: "menu" | "quiz" | "play" | "meet") {
  meetEl.hidden = which !== "meet";
  say.hidden = true;
  menu.hidden = which !== "menu";
  quiz.hidden = which !== "quiz";
  bInfo.hidden = which !== "menu";
  bQuit.hidden = which !== "play";
  hud.hidden = which !== "play" || !!duet;
  bShare.hidden = which !== "play" || !!learner || !!duet;
  tagA.hidden = tagB.hidden = which !== "play" || !duet;
  marks.hidden = which !== "play" || !learner;
  if (which !== "play") found.classList.remove("on");
  bTune.hidden = which !== "play" || sim.mode !== "X" || !!guest || !!duet;
  notes.hidden = true;
  glyph.classList.remove("on");
  cv.style.pointerEvents = which === "play" ? "auto" : "none";
}

function start(mode: Mode, learn = false, as: Brain | null = null) {
  guest = as;
  askTilt(); // must run inside the tap
  holdUpright();
  learner = null;
  duet = null;
  found.classList.remove("on");
  sound.setMuted(!!q.get("mute"));
  sound.start();
  sim = new Sim((Date.now() & 0xffff) || 1, mode, innerWidth / innerHeight, (as && decode(as.x)) ?? mine ?? MID);
  if (q.has("cyc")) sim.cyc = Number(q.get("cyc"));
  if (q.has("urge")) sim.urge = Number(q.get("urge"));
  playing = true;
  lastPhase = null;
  shown.clear();
  tx = sim.w / 2; ty = 0.5; tilt.set = false;
  if (learn) {
    learner = new Learner(sim);
    marks.innerHTML = ASK.map(() => "<b></b>").join("");
  }
  show("play");
}
// Find a chemistry by playing: the run stages its moments, then the field becomes what it found.
const learn = () => start("X", true);
function learned() {
  if (!learner) return;
  draft = { ...learner.est };
  keep();
  learner = null;
  marks.hidden = true;
  bShare.hidden = false;
  // The shape stays, with the one thing to do next: send it to someone. The field idles behind it.
  playing = false; moved = false;
  found.classList.add("on");
}
$("f-share").onclick = () => share();
$("f-go").onclick = () => {
  found.classList.remove("on");
  playing = true;
  tx = sim.p.x; ty = sim.p.y; tilt.set = false;
};

function toMenu() {
  playing = false;
  duet = null;
  guest = null;
  learner = null;
  moved = false;
  sim.mode = "E"; sim.cycSpeed = 1;
  refreshDoor();
  show("menu");
}

function swap() {
  if (!playing || learner || duet) return;
  const order: Mode[] = mine ? ["T", "E", "X"] : ["T", "E"];
  sim.swap(order[(order.indexOf(sim.mode) + 1) % order.length]);
  lastPhase = null;
  bTune.hidden = sim.mode !== "X" || !!guest;
}

// The link is the thing: it carries every dial, so a friend can play this exact reading.
function share() {
  // My own chemistry goes out under a name, so it lands in the other person’s list as mine.
  if (sim.mode === "X" && !guest) {
    try { sayName.value = localStorage.getItem(NAME) ?? ""; } catch { /* private mode */ }
    say.hidden = false;
    sayName.focus();
  } else void send(guest?.n ?? "");
}
async function send(name: string) {
  const mode = sim.mode;
  const url = location.origin + location.pathname + "?" + (mode === "X" ? (name ? "n=" + encodeURIComponent(name) + "&" : "") + "x=" + encode(sim.profile) : "m=" + mode);
  // An invitation, not a statement: the person who gets it should want to open it.
  const text = mode !== "X" ? "Feel this brain from the inside:"
    : guest ? "This is how " + guest.n + "’s brain works. Compare yours with it:"
    : "This is how my brain works. Compare yours with mine:";
  try {
    if (navigator.share) { await navigator.share({ title: "It\u2019s Just Chemistry", text, url }); return; }
    await navigator.clipboard.writeText(text + " " + url);
    tell("Link copied");
  } catch (e) {
    if ((e as Error).name === "AbortError") return;
    try { await navigator.clipboard.writeText(text + " " + url); tell("Link copied"); } catch { tell(url); }
  }
}

// --- Find your chemistry -----------------------------------------------------
const ASK: [Trait, string, string, string][] = [
  ["drive", "When I want something", "it can wait", "it takes the wheel"],
  ["hop", "Something new sparkles", "later", "already there"],
  ["wide", "My attention is a", "laser", "lantern"],
  ["link", "One thought arrives", "alone", "with a whole swarm"],
  ["alarm", "A sudden bang", "hm?", "on the ceiling"],
  ["vivid", "The world comes in", "soft", "at full volume"],
  ["tide", "My inner weather", "one climate", "four seasons a month"],
  ["fall", "When I miss", "shrug", "lights out"],
];
let draft: Profile = { ...MID }, step = 0;
const range = $<HTMLInputElement>("q-range"), dots = $("q-dots");
const doneCv = $("q-done").querySelector("canvas")!;

function keep() {
  mine = { ...draft };
  stored = mine;
  try { localStorage.setItem(KEY, encode(mine)); } catch { /* private mode */ }
}
function openQuiz() {
  sound.setMuted(!!q.get("mute"));
  sound.start();
  // Anything not yet answered sits in the middle. A run stopped half way hands over what it has so far.
  draft = { ...(learner ? learner.est : mine ?? MID) };
  learner = null;
  step = 0;
  playing = false; moved = false;
  sim = new Sim((Date.now() & 0xffff) || 1, "X", innerWidth / innerHeight, draft);
  dots.innerHTML = ASK.map((a, i) => `<button aria-label="${a[1]}" data-i="${i}"><b></b></button>`).join("");
  show("quiz");
  askStep();
}
function askStep() {
  const done = step >= ASK.length;
  $("q-ask").hidden = done;
  $("q-done").hidden = !done;
  sim.cycSpeed = 1;
  if (done) { keep(); return; }
  const [k, text, lo, hi] = ASK[step];
  $("q-text").textContent = text;
  $("q-lo").textContent = lo;
  $("q-hi").textContent = hi;
  range.value = String(Math.round(draft[k] * 15));
  [...dots.children].forEach((d, i) => { d.classList.toggle("on", i <= step); d.classList.toggle("here", i === step); });
  // Let the field show what this dial does while it is being moved.
  if (k === "tide" || k === "vivid") sim.cycSpeed = 7;
  if (k === "drive" || k === "hop" || k === "fall") sim.urge = Math.max(sim.urge, 0.75);
  if (k === "fall") sim.slump = 1;
}
range.oninput = () => {
  const k = ASK[step][0];
  draft[k] = Number(range.value) / 15;
  sim.profile = draft;
  if (k === "fall") sim.slump = 1;
};
$("q-next").onclick = () => { step++; askStep(); };
$("q-back").onclick = () => { if (step === 0) toMenu(); else { step--; askStep(); } };
$("q-play").onclick = () => start("X");
$("q-now").onclick = () => { keep(); start("X"); };
dots.onclick = (e) => {
  const b = (e.target as HTMLElement).closest("button");
  if (b) { step = Number(b.dataset.i); askStep(); }
};
bTune.onclick = openQuiz;
$("say-go").onclick = () => {
  const n = clean(sayName.value);
  try { localStorage.setItem(NAME, n); } catch { /* private mode */ }
  say.hidden = true;
  void send(n);
};
$("say-x").onclick = () => (say.hidden = true);

// --- Other brains, and what happens when one meets mine ----------------------
const TRAIT_SIGN: Record<Trait, string> = { drive: "build", hop: "hop", wide: "peak", link: "chain", alarm: "sting", vivid: "hit", tide: "luteal", fall: "miss" };
let met: Brain | null = null, scene = -1, sceneAt = 0;
const meetCv = $<HTMLCanvasElement>("m-cv");
function openMeet(b: Brain) {
  met = b; scene = -1;
  playing = false; moved = false; learner = null;
  const them = decode(b.x)!;
  sim.profile = them; sim.mode = "X";
  $("m-them").textContent = b.n;
  $("m-play-t").textContent = "Play " + b.n + "’s brain";
  const list = $("m-tips");
  list.textContent = "";
  $("m-recap").hidden = true;
  $("m-watch").hidden = !mine;
  $("m-need").hidden = !!mine;
  $("m-have").hidden = !mine;
  if (mine) {
    const m = compare(mine, them, b.n);
    $("m-alike").textContent = Math.round(m.alike * 100) + "% alike";
    const add = (title: string, rows: { k: Trait; text: string }[]) => {
      if (!rows.length) return;
      const h = document.createElement("h3"); h.textContent = title; list.append(h);
      for (const r of rows) {
        const li = document.createElement("p");
        const ic = document.createElement("span"); ic.innerHTML = `<svg viewBox="0 0 48 48">${SIGNS[TRAIT_SIGN[r.k]]}</svg>`;
        const tx = document.createElement("span"); tx.textContent = r.text;
        li.append(ic, tx); list.append(li);
      }
    };
    add("Where you differ", m.differ);
    add("Where you match", m.match);
  }
  show("meet");
}
// Both brains in one field, on autopilot, for a minute.
const tagA = $("tag-a"), tagB = $("tag-b");
function watch() {
  if (!met || !mine) return;
  holdUpright();
  sound.setMuted(!!q.get("mute"));
  sound.start();
  learner = null; guest = null;
  sim = new Sim((Date.now() & 0xffff) || 1, "X", innerWidth / innerHeight, mine);
  duet = new Duet(sim, mine, decode(met.x)!, (Date.now() & 0xffff) || 1);
  tagB.textContent = met.n;
  playing = true; lastPhase = null; shown.clear();
  show("play");
}
function watched() {
  if (!duet || !met) return;
  const lines = recapLines(duet.recap, met.n), b = met;
  duet = null;
  sim.guest = null;
  openMeet(b);
  const box = $("m-recap");
  box.textContent = "";
  for (const l of lines) { const p = document.createElement("p"); p.textContent = l; box.append(p); }
  box.hidden = false;
}
$("m-watch").onclick = watch;
$("m-play").onclick = () => { if (met) start("X", false, met); };
$("m-find").onclick = () => learn();
$("m-back").onclick = toMenu;
$("m-drop").onclick = () => {
  others = others.filter((b) => b !== met);
  saveOthers();
  toMenu();
};
function drawOthers() {
  const box = $("others");
  box.textContent = "";
  box.hidden = !others.length;
  for (const b of others) {
    const btn = document.createElement("button");
    const c = document.createElement("canvas"); c.width = c.height = 120;
    sigil(c.getContext("2d")!, 60, 60, 50, decode(b.x)!, 1);
    const name = document.createElement("i"); name.textContent = b.n;
    btn.append(c, name);
    btn.setAttribute("aria-label", "Meet " + b.n);
    btn.onclick = () => openMeet(b);
    box.append(btn);
  }
}

// Forget everything this device holds: my chemistry, my name and the other brains.
let sure = -1e9;
$("n-reset").onclick = () => {
  const b = $("n-reset");
  if (performance.now() - sure > 4000) { sure = performance.now(); b.textContent = "Tap again to forget everything"; return; }
  try { for (const k of [KEY, OTHERS, NAME]) localStorage.removeItem(k); } catch { /* private mode */ }
  mine = stored = null; others = []; sure = -1e9;
  b.textContent = "Forgotten. This device holds nothing now.";
  refreshDoor();
};
$("q-learn").onclick = learn;

// --- Start screen ------------------------------------------------------------
const doors = (["T", "E", "X"] as const).map((k) => ({ k, g: $("go-" + k.toLowerCase()).querySelector("canvas")!.getContext("2d")! }));
function refreshDoor() {
  $("x-label").textContent = mine ? "Your chemistry" : "Find your chemistry";
  drawOthers();
  $("go-x").setAttribute("aria-label", mine ? "Play this chemistry" : "Find your chemistry");

  if (sharedMode) $("go-" + sharedMode.toLowerCase()).classList.add("hot");
}
$("go-t").onclick = () => start("T");
$("go-e").onclick = () => start("E");
$("go-x").onclick = () => (mine ? start("X") : learn());
// Looking at a door shows its field behind the doors.
for (const [id, m] of [["go-t", "T"], ["go-e", "E"]] as const) {
  $(id).addEventListener("pointerenter", () => { if (!playing && quiz.hidden) sim.mode = m; });
}
$("go-x").addEventListener("pointerenter", () => { if (!playing && quiz.hidden && mine) { sim.profile = mine; sim.mode = "X"; } });

// --- Loop --------------------------------------------------------------------
function frame(now: number) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  if (!moved && !playing) { tx = sim.w / 2 + Math.cos(now / 1900) * 0.3; ty = 0.5 + Math.sin(now / 1300) * 0.25; }
  advance(dt);
  const t = now / 1000;
  if (!menu.hidden) for (const d of doors) door(d.g, d.k, t, (sim.hueT + t * 12) % 360, d.k === "X" ? mine : null);
  if (!quiz.hidden && step >= ASK.length) {
    const g = doneCv.getContext("2d")!;
    g.clearRect(0, 0, 600, 600);
    sigil(g, 300, 300, 250, draft, t);
  }
  if (!meetEl.hidden && met && mine) {
    // One dial at a time, round and round.
    const n = Math.floor(t / 3.4) % ASK.length;
    if (n !== scene) {
      scene = n; sceneAt = t;
      const k = ASK[n][0], them = decode(met.x)!;
      const word = (v: number) => (v > 0.6 ? ASK[n][3] : v < 0.4 ? ASK[n][2] : "in between");
      $("m-ask").textContent = ASK[n][1];
      $("m-a").textContent = "You: " + word(mine[k]);
      $("m-b").textContent = met.n + ": " + word(them[k]);
      sound.meet(Math.abs(mine[k] - them[k]) < 0.2);
    }
    drawMeet(meetCv.getContext("2d")!, mine, decode(met.x)!, ASK[n][0], t, t - sceneAt);
  }
  if (isFound() && mine) {
    const g = foundCv.getContext("2d")!;
    g.clearRect(0, 0, 600, 600);
    sigil(g, 300, 300, 250, mine, t);
  }
  requestAnimationFrame(frame);
}

function advance(dt: number) {
  if (learner && notes.hidden && !sideways()) {
    learner.step(dt, tx, ty);
    const m = learner.marks;
    [...marks.children].forEach((d, i) => d.classList.toggle("on", m[i]));
    if (learner.done) learned();
  }
  if (duet) {
    if (notes.hidden && !sideways()) duet.step(dt);
    const g = sim.guest!, H = innerHeight;
    tagA.style.transform = `translate(${sim.p.x * H}px, ${sim.p.y * H + 22}px) translateX(-50%)`;
    tagB.style.transform = `translate(${g.x * H}px, ${g.y * H + 22}px) translateX(-50%)`;
    if (duet.done) watched();
  } else if (notes.hidden && !sideways()) sim.step(dt, tx, ty);
  sound.home = !menu.hidden || !meetEl.hidden;
  sound.update(sim.chem);
  // Browsers keep a page silent until it is touched: until then a mark on the start screen says so.
  bSound.hidden = menu.hidden || sound.muted || sound.ctx?.state === "running";
  for (const e of sim.events) {
    sound.handle(e, sim.chem);
    if (e.t === "lure") sign(sim.lure && sim.lure.life > 0.5 ? "hop" : "lure");
    if (e.t === "capture") sign("hit");
    if (e.t === "escape") sign("miss");
    if (e.t === "thorn") sign("thorn");
    if (e.t === "chain" && e.n >= 3) sign("chain");
    if (e.t === "sting") sign("sting");
    if (e.t === "bang") sign("bang", 0);
  }
  sim.events.length = 0;
  if (playing) {
    const tide = sim.mode === "E" ? 1 : sim.mode === "X" ? sim.profile.tide : 0;
    if (tide > 0.4) {
      const ph = phaseOf(sim.cyc);
      if (ph !== lastPhase) { lastPhase = ph; shown.delete(ph); sign(ph, 0); }
    }
    if (!sim.lure && sim.urge > 0.55 && sim.chem.pull > 2) sign("build");
  }
  view.draw(sim);
}

// Mouse: the body goes to the pointer. Finger: the body moves by as much as the finger does,
// from wherever it rests, so the hand need not cover it.
let fx = 0, fy = 0;
function point(e: PointerEvent, down = false) {
  if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
  moved = true;
  if (e.pointerType === "touch") {
    if (!down && touching) {
      tx = clamp(tx + ((e.clientX - fx) / innerHeight) * 1.35, 0, sim.w);
      ty = clamp(ty + ((e.clientY - fy) / innerHeight) * 1.35);
    }
    fx = e.clientX; fy = e.clientY;
    return;
  }
  tx = e.clientX / innerHeight;
  ty = e.clientY / innerHeight;
}
cv.addEventListener("pointermove", (e) => point(e));
cv.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") touching = true; point(e, true); if (playing) sound.start(); });
for (const n of ["pointerup", "pointercancel"]) addEventListener(n, (e) => { if ((e as PointerEvent).pointerType === "touch") touching = false; });
addEventListener("resize", () => { view.resize(); sim.w = innerWidth / innerHeight; });
addEventListener("keydown", (e) => {
  if (e.target === range || e.target instanceof HTMLInputElement) { if (e.key === "Enter" && e.target === sayName) $("say-go").click(); if (e.key === "Escape") say.hidden = true; return; }
  if (playing) sound.start();
  if (e.key === " ") { e.preventDefault(); swap(); }
  else if (e.key === "Escape") { if (!notes.hidden) notes.hidden = true; else if (playing || isFound() || !quiz.hidden || !meetEl.hidden) toMenu(); }
  else if (e.key === "m" || e.key === "M") sound.setMuted(!sound.muted);
});

// Browsers allow sound only after a first touch or key. From then on the start screen sounds too.
const wake = () => { if (!q.get("mute") && !sound.muted) sound.start(); };
addEventListener("pointerdown", wake, true);
addEventListener("keydown", wake, true);
bShare.onclick = () => void share();
bQuit.onclick = () => (duet ? watched() : toMenu());
bInfo.onclick = () => (notes.hidden = false);
$("n-close").onclick = () => (notes.hidden = true);

// Out of an app's built-in browser: Android takes an intent link, iPhone a Safari link. If neither moves us, the link is copied.
if (inApp) {
  const out = $("out");
  out.hidden = false;
  $("out-go").onclick = () => {
    const url = location.href.replace(/([?&])inapp=[^&]*&?/, "$1").replace(/[?&]$/, "");
    const bare = url.replace(/^https?:\/\//, "");
    if (/Android/i.test(navigator.userAgent)) location.href = "intent://" + bare + "#Intent;scheme=https;action=android.intent.action.VIEW;end";
    else if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) location.href = "x-safari-https://" + bare;
    // Still here a moment later: hand over the link and say where the door is.
    setTimeout(() => {
      if (document.hidden) return;
      const said = "Tap \u22ef at the top, then \u201cOpen in browser\u201d";
      navigator.clipboard?.writeText(url).then(() => tell("Link copied. " + said, 6000), () => tell(said, 6000)) ?? tell(said, 6000);
    }, 900);
  };
}

view.resize();
refreshDoor();
show("menu");
let last = performance.now();
if (q.get("mute")) sound.muted = true;
else { try { sound.start(); } catch { /* waits for the first touch */ } }
const m = q.get("mode");
if (m === "T" || m === "E" || m === "X") start(m);
if (wiped) tell("Forgotten");
if (m === "L") learn();
// A brain that just arrived by link is met at once.
else if (arrived && !m) openMeet(arrived);
(window as unknown as Record<string, unknown>).__iw = {
  openMeet, watch, get duet() { return duet; }, get others() { return others; }, frame,
  drawFound() { if (mine) sigil(foundCv.getContext("2d")!, 300, 300, 250, mine, 1); },
  get sim() { return sim; }, get learner() { return learner; }, get mine() { return mine; }, learn, sound, swap, start, openQuiz, Sound, onTilt, card,
  // Test hook: run n frames by hand (a hidden tab gets no animation frames).
  tick(n: number, x?: number, y?: number) {
    if (x !== undefined) { moved = true; tx = x; ty = y ?? 0.5; }
    for (let i = 0; i < n; i++) advance(1 / 60);
  },
};
requestAnimationFrame(frame);
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) void navigator.serviceWorker.register("sw.js");
