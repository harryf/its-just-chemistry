// Sound, driven by the same Chem vector as the picture.
// Under testosterone: one pulsing low drone that tightens as the urge builds.
// Under oestradiol: a pad that grows one harmonic at a time, wide in stereo.
// Progesterone closes the filter and adds a heartbeat. Withdrawal detunes and crackles.
import { Chem } from "./chem";
import { Ev } from "./sim";

const SCALE = [0, 2, 4, 7, 9, 12];
const RATIOS = [1, 1.5, 2, 2.5, 3, 3.75];
const snap = (v: number) => {
  const oct = Math.floor(v / 12), r = v - oct * 12;
  let best = 0;
  for (const s of SCALE) if (Math.abs(s - r) < Math.abs(best - r)) best = s;
  return oct * 12 + best;
};
// Each phrase climbs and stops on the second or the sixth: a question left open.
const PHRASES = [[12, 16, 19, 21, 26], [9, 16, 19, 24, 28], [14, 19, 21, 24, 33], [7, 12, 16, 21, 31]];
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

export class Sound {
  ctx: AudioContext | null = null;
  muted = false;
  private master!: GainNode;
  private an!: AnalyserNode;
  private dG!: GainNode; private dF!: BiquadFilterNode; private lfo!: OscillatorNode;
  private riser!: OscillatorNode; private rG!: GainNode;
  private padG!: GainNode; private padF!: BiquadFilterNode;
  private voices: { o: OscillatorNode; g: GainNode; det: number }[] = [];
  private clash!: OscillatorNode; private cG!: GainNode;
  private nG!: GainNode; private noise!: AudioBuffer;
  private mF!: BiquadFilterNode;
  private nextBeat = 0; private nextDet = 0; private nextUpdate = 0;
  // The start screen has its own tune over the same bed: rising bell phrases that never land on the home note.
  home = false;
  private nextHome = 0; private phrase = 0; private note = 0;

  // ext: an OfflineAudioContext, so a test can render the same graph without speakers.
  start(ext?: BaseAudioContext) {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = (this.ctx = (ext as AudioContext) ?? new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    const comp = ctx.createDynamicsCompressor();
    this.an = ctx.createAnalyser();
    this.an.fftSize = 1024;
    this.master.connect(comp).connect(ctx.destination);
    comp.connect(this.an);

    // Drone
    this.dF = ctx.createBiquadFilter(); this.dF.type = "lowpass"; this.dF.Q.value = 5;
    const am = ctx.createGain(); am.gain.value = 0.55;
    this.dG = ctx.createGain(); this.dG.gain.value = 0;
    for (const f of [55, 55.4]) {
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f; o.connect(this.dF); o.start();
    }
    this.dF.connect(am).connect(this.dG).connect(this.master);
    this.lfo = ctx.createOscillator(); this.lfo.frequency.value = 1.3;
    const lg = ctx.createGain(); lg.gain.value = 0.45;
    this.lfo.connect(lg).connect(am.gain); this.lfo.start();
    this.riser = ctx.createOscillator(); this.rG = ctx.createGain(); this.rG.gain.value = 0;
    this.riser.connect(this.rG).connect(this.master); this.riser.start();

    // Pad
    this.padF = ctx.createBiquadFilter(); this.padF.type = "lowpass";
    this.padG = ctx.createGain(); this.padG.gain.value = 0;
    this.padF.connect(this.padG).connect(this.master);
    RATIOS.forEach((_, i) => {
      const o = ctx.createOscillator(); o.type = "triangle";
      const g = ctx.createGain(); g.gain.value = 0;
      const pan = ctx.createStereoPanner(); pan.pan.value = i === 0 ? 0 : (i % 2 ? -1 : 1) * (0.3 + 0.12 * i);
      o.connect(g).connect(pan).connect(this.padF); o.start();
      this.voices.push({ o, g, det: 0 });
    });
    this.clash = ctx.createOscillator(); this.cG = ctx.createGain(); this.cG.gain.value = 0;
    this.clash.connect(this.cG).connect(this.padF); this.clash.start();

    // Noise
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ns = ctx.createBufferSource(); ns.buffer = this.noise; ns.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 3500;
    this.nG = ctx.createGain(); this.nG.gain.value = 0;
    ns.connect(hp).connect(this.nG).connect(this.master); ns.start();

    this.mF = ctx.createBiquadFilter(); this.mF.type = "lowpass"; this.mF.frequency.value = 9000;
    this.mF.connect(this.master);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.05);
  }

  // Loudness leaving the compressor, 0..1. Lets a test see that sound is being made.
  level() {
    if (!this.ctx) return 0;
    const b = new Float32Array(this.an.fftSize);
    this.an.getFloatTimeDomainData(b);
    let s = 0;
    for (const v of b) s += v * v;
    return Math.sqrt(s / b.length);
  }

  update(c: Chem, force = false) {
    const ctx = this.ctx;
    // A suspended clock does not move: scheduling into it would pile up without end.
    if (!ctx || (ctx.state !== "running" && !force)) return;
    const t = ctx.currentTime;
    if (t < this.nextUpdate && !force) return;
    this.nextUpdate = t + 0.03;
    const set = (p: AudioParam, v: number, k = 0.15) => p.setTargetAtTime(v, t, k);
    const tw = 1 - c.mix;

    set(this.dG.gain, tw * (0.05 + 0.17 * c.drive) + 0.03 * c.tunnel);
    set(this.dF.frequency, 110 + 1700 * c.drive ** 2 + 200 * Math.max(0, c.gain - 1));
    set(this.lfo.frequency, c.tempo);
    set(this.riser.frequency, 196 * 2 ** (c.drive * 1.5));
    set(this.rG.gain, tw * 0.03 * c.drive ** 3);

    if (t > this.nextDet) {
      this.nextDet = t + 0.22;
      for (const v of this.voices) v.det = (Math.random() - 0.5) * 0.05 * c.jitter;
    }
    const root = 110 * 2 ** ((-2 * c.warmth) / 12);
    this.voices.forEach((v, i) => {
      set(v.o.frequency, root * RATIOS[i] * (1 + v.det), 0.08);
      set(v.g.gain, smooth(c.breadth * 6.2 - i) * (i < 2 ? 1 : 0.65));
    });
    set(this.padG.gain, (0.03 + 0.09 * c.bright) * (c.mix + tw * c.breadth * 0.6));
    set(this.padF.frequency, 350 + 5200 * c.spectrum * (1 - 0.8 * c.warmth));
    set(this.clash.frequency, root * 2 * 1.059);
    set(this.cG.gain, 0.05 * c.jitter);
    set(this.nG.gain, 0.035 * c.jitter * (0.4 + Math.random()), 0.03);
    set(this.mF.frequency, 900 + 9000 * (1 - c.warmth) ** 2);

    if (this.home && t >= this.nextHome) this.chime(t + 0.06);

    if (c.warmth > 0.25 && t >= this.nextBeat) {
      this.nextBeat = t + 1.05;
      this.thump(t + 0.02, 0.16 * c.warmth);
      this.thump(t + 0.3, 0.1 * c.warmth);
    }
  }

  // Two chemistries over one dial: a fifth when they match, a rub when they do not.
  meet(agree: boolean) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    const t = ctx.currentTime + 0.02;
    this.tone(t, 330, 0.09, 1.6, -0.5, "sine", this.master);
    this.tone(t + 0.12, agree ? 495 : 349, 0.09, 1.6, 0.5, "sine", this.master);
    if (!agree) this.burst(t + 0.12, 0.06, 0.12, "bandpass", 2400, 0);
  }

  private chime(at: number) {
    const ph = PHRASES[this.phrase % PHRASES.length];
    const semi = ph[this.note];
    const last = this.note === ph.length - 1;
    const pan = this.note % 2 ? 0.55 : -0.55;
    const f = 220 * 2 ** (semi / 12);
    this.tone(at, f, last ? 0.17 : 0.13, last ? 2.6 : 1.3, pan, "sine", this.master);
    this.tone(at, f * 2.005, 0.035, last ? 1.6 : 0.7, pan, "sine", this.master);
    this.tone(at + 0.31, f, 0.045, 1.1, -pan, "sine", this.master); // an answer from the other side
    if (this.note === 0) this.tone(at, f / 2, 0.07, 3.2, 0, "triangle", this.master);
    if (last) { this.note = 0; this.phrase++; this.nextHome = at + 2.3; }
    else { this.note++; this.nextHome = at + (this.note === ph.length - 1 ? 0.62 : 0.4); }
  }

  private thump(at: number, gain: number, f0 = 70, f1 = 38, dur = 0.22) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(f1, at + dur);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0005, at + dur);
    o.connect(g).connect(this.master);
    o.start(at); o.stop(at + dur + 0.05);
  }

  private tone(at: number, f: number, gain: number, dur: number, pan = 0, type: OscillatorType = "triangle", out: AudioNode = this.mF) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
    o.type = type; o.frequency.value = f; p.pan.value = pan;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0005, at + dur);
    o.connect(g).connect(p).connect(out);
    o.start(at); o.stop(at + dur + 0.05);
  }

  private burst(at: number, gain: number, dur: number, type: BiquadFilterType, freq: number, pan = 0) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = 1.2;
    const g = ctx.createGain(), p = ctx.createStereoPanner(); p.pan.value = pan;
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0005, at + dur);
    s.connect(f).connect(g).connect(p).connect(this.master);
    s.start(at, Math.random()); s.stop(at + dur + 0.05);
  }

  handle(e: Ev, c: Chem) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    const t = ctx.currentTime + 0.01;
    const pan = (x: number) => (x * 2 - 1) * (0.25 + 0.75 * c.breadth);
    switch (e.t) {
      case "mote": {
        const semi = snap(e.semi * Math.max(c.spectrum, 0.12));
        this.tone(t + e.delay, 220 * 2 ** (semi / 12), 0.13 * e.w, 0.35 + 0.5 * c.breadth, pan(e.x));
        break;
      }
      case "thorn": {
        const th = Math.min(c.threat, 1.3);
        this.burst(t, 0.1 + 0.24 * th, 0.28, "bandpass", 220 + 2600 * th, pan(e.x));
        this.thump(t, 0.25, 90, 40, 0.25);
        break;
      }
      case "bang":
        this.burst(t, 0.5, 0.16, "bandpass", 1400, pan(e.x));
        this.thump(t, 0.55, 140, 38, 0.3);
        break;
      case "sting":
        this.burst(t, 0.12 * c.jitter, 0.07, "highpass", 5200, pan(e.x));
        break;
      case "lure":
        this.tone(t, 880, 0.07, 0.5, 0, "sine", this.master);
        break;
      case "capture":
        this.thump(t, 0.5, 160, 40, 0.4);
        [1, 1.25, 1.5, 2].forEach((r, i) => this.tone(t + i * 0.03, 330 * r, 0.09, 0.9, pan(e.x), "triangle", this.master));
        break;
      case "escape": {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.setValueAtTime(300, t);
        o.frequency.exponentialRampToValueAtTime(70, t + 1.3);
        g.gain.setValueAtTime(0.12, t);
        g.gain.exponentialRampToValueAtTime(0.0005, t + 1.4);
        o.connect(g).connect(this.master); o.start(t); o.stop(t + 1.5);
        break;
      }
    }
  }
}
