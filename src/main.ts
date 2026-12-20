import { Mode, Phase, phaseOf } from "./chem";
import { Sim } from "./sim";
import { Sound } from "./audio";
import { Renderer } from "./render";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>("field"), hud = $<HTMLCanvasElement>("hud");
const menu = $("menu"), notes = $("notes"), bar = $("bar"), cap = $("caption");
const sound = new Sound();
const view = new Renderer(cv, hud);
const q = new URLSearchParams(location.search);

let sim = new Sim(7, "E", innerWidth / innerHeight);
sim.cyc = 0.33;
let playing = false, captions = true;
let tx = sim.w / 2, ty = 0.5, moved = false;
let lastPhase: Phase | null = null, pullT = 0;
const said = new Map<string, number>();
let capTimer = 0;

function say(key: string, text: string, every = 50) {
  if (!captions || !playing) return;
  const now = performance.now() / 1000;
  if (now - (said.get(key) ?? -999) < every) return;
  said.set(key, now);
  cap.textContent = text;
  cap.classList.add("on");
  clearTimeout(capTimer);
  capTimer = window.setTimeout(() => cap.classList.remove("on"), 5200);
}

const PHASE: Record<Phase, string> = {
  low: "Both hormones are low. The field is sparse and quiet.",
  rise: "Oestradiol climbs. New threads grow between the signals.",
  peak: "Peak. The whole field registers at once, in full colour.",
  luteal: "Progesterone takes over. Warm, slow, padded. Hazards feel far away.",
  withdrawal: "Both fall fast. The padding is gone. Same field, louder edges.",
};

function start(mode: Mode) {
  sim = new Sim((Date.now() & 0xffff) || 1, mode, innerWidth / innerHeight);
  if (q.has("cyc")) sim.cyc = Number(q.get("cyc"));
  if (q.has("urge")) sim.urge = Number(q.get("urge"));
  playing = true;
  lastPhase = null;
  said.clear();
  menu.hidden = true; notes.hidden = true; bar.hidden = false; hud.hidden = false;
  sound.start();
  if (mode === "T") say("start", "Testosterone. A steady level with a slow daily wave. Gather the lights.");
}

function toMenu() {
  playing = false;
  menu.hidden = false; bar.hidden = true; hud.hidden = true; notes.hidden = true;
  cap.classList.remove("on");
  sound.setMuted(true);
}

function swap() {
  if (!playing) return;
  sim.swap();
  lastPhase = phaseOf(sim.cyc);
  said.delete("swap");
  say("swap", sim.mode === "T" ? "Same field. Now on testosterone." : "Same field. Now on oestradiol and progesterone.", 0);
}

function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!moved && !playing) { tx = sim.w / 2 + Math.cos(now / 1900) * 0.3; ty = 0.5 + Math.sin(now / 1300) * 0.25; }
  advance(dt);
  requestAnimationFrame(frame);
}

function advance(dt: number) {
  if (notes.hidden) sim.step(dt, tx, ty);
  sound.update(sim.chem);
  for (const e of sim.events) {
    sound.handle(e, sim.chem);
    if (e.t === "lure") say("lure", sim.mode === "T" ? "One thing lights up. The rest of the field goes dark." : "A pull appears. Here it is mild and easy to leave.");
    if (e.t === "capture") say(sim.streak >= 3 ? "streak" : "hit", sim.streak >= 3 ? "Each hit turns the gain up. Hazards read smaller than they are." : "Hit. A burst, then a short, wide quiet.");
    if (e.t === "escape") say("miss", "Missed. The level drops and the field goes flat for a while.");
    if (e.t === "thorn") say("thorn", sim.chem.threat < 0.4 ? "You barely saw that coming. The warning signal is turned down." : "A hazard. It costs light.");
    if (e.t === "chain" && e.n >= 3) say("chain", "Touch one signal and its neighbours answer.");
    if (e.t === "sting") say("sting", "The alarm fires on a near miss. Nothing touched you.");
  }
  sim.events.length = 0;
  if (playing && sim.mode === "E") {
    const ph = phaseOf(sim.cyc);
    if (ph !== lastPhase) { lastPhase = ph; said.delete("phase"); say("phase", PHASE[ph], 0); }
  }
  if (playing && sim.mode === "T") {
    if (!sim.lure && sim.urge > 0.55) say("build", "Drive builds on its own. Nothing asked for it.");
    pullT = sim.lure ? pullT + dt : 0;
    if (pullT > 3.5) say("pull", "It pulls you. You can hold still, but that takes effort.");
  }
  view.draw(sim);
}

function point(e: PointerEvent) {
  if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
  moved = true;
  tx = e.clientX / innerHeight;
  ty = e.clientY / innerHeight;
}
addEventListener("pointermove", point);
addEventListener("pointerdown", (e) => { point(e); if (playing) sound.start(); });
addEventListener("resize", () => { view.resize(); sim.w = innerWidth / innerHeight; });
addEventListener("keydown", (e) => {
  if (playing) sound.start();
  if (e.key === " ") { e.preventDefault(); swap(); }
  else if (e.key === "Escape") { if (!notes.hidden) notes.hidden = true; else toMenu(); }
  else if (e.key === "n" || e.key === "N") notes.hidden = !notes.hidden;
  else if (e.key === "c" || e.key === "C") toggleCaptions();
  else if (e.key === "m" || e.key === "M") toggleSound();
});

function toggleCaptions() {
  captions = !captions;
  $("b-cap").setAttribute("aria-pressed", String(captions));
  if (!captions) cap.classList.remove("on");
}
function toggleSound() {
  sound.setMuted(!sound.muted);
  $("b-snd").setAttribute("aria-pressed", String(!sound.muted));
}

$("go-t").onclick = () => { sound.setMuted(false); start("T"); };
$("go-e").onclick = () => { sound.setMuted(false); start("E"); };
$("b-swap").onclick = swap;
$("b-notes").onclick = () => (notes.hidden = !notes.hidden);
$("m-notes").onclick = () => (notes.hidden = false);
$("n-close").onclick = () => (notes.hidden = true);
$("b-cap").onclick = toggleCaptions;
$("b-snd").onclick = toggleSound;
$("b-menu").onclick = toMenu;

view.resize();
let last = performance.now();
if (q.get("mute")) sound.muted = true;
const m = q.get("mode");
if (m === "T" || m === "E") start(m);
(window as unknown as Record<string, unknown>).__iw = {
  get sim() { return sim; }, sound, swap, start, Sound,
  // Test hook: run n frames by hand (a hidden tab gets no animation frames).
  tick(n: number, x?: number, y?: number) {
    if (x !== undefined) { moved = true; tx = x; ty = y ?? 0.5; }
    for (let i = 0; i < n; i++) advance(1 / 60);
  },
};
requestAnimationFrame(frame);
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) void navigator.serviceWorker.register("sw.js");
