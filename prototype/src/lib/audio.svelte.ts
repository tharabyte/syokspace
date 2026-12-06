// Sound for syokspace. Music is four calm CC0 ambient tracks from OpenGameArt; every effect is
// synthesised here with Web Audio, so there are no sound files to license.

const KEY = 'syok.audio';

interface Settings { music: boolean; effects: boolean; musicVolume: number }
function load(): Settings {
  try { return { music: true, effects: true, musicVolume: 0.5, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; }
  catch { return { music: true, effects: true, musicVolume: 0.5 }; }
}

export const sound = $state({ ...load(), started: false, track: '' });

/** Chosen for no percussion and few sharp notes; `gain` evens out their loudness. */
export const TRACKS = [
  { file: 'drift.m4a', title: 'Calm Ambient 1 (Synthwave 4k)', by: 'The Cynic Project', gain: 0.8 },
  { file: 'contemplation.m4a', title: 'Contemplation', by: 'joth', gain: 1.8 },
  { file: 'lifewave.m4a', title: 'Calm Ambient 3 (Lifewave 2k)', by: 'The Cynic Project', gain: 0.85 },
  { file: 'somnium.m4a', title: 'Somnium', by: 'Adiutorium', gain: 0.55 },
];

let ctx: AudioContext | null = null;
let master: GainNode, musicBus: GainNode, fxBus: GainNode;
let noise: AudioBuffer;
let engine: { gain: GainNode; lp: BiquadFilterNode; air: GainNode; airBp: BiquadFilterNode } | null = null;
const players: HTMLAudioElement[] = [];
let current = -1;
let order: number[] = [];

function persist() {
  localStorage.setItem(KEY, JSON.stringify({ music: sound.music, effects: sound.effects, musicVolume: sound.musicVolume }));
}

/** Browsers only allow sound after a click or key press: call this from one. */
export function startAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 3;
  master.connect(comp).connect(ctx.destination);
  musicBus = ctx.createGain();
  musicBus.gain.value = sound.music ? sound.musicVolume * 0.7 : 0;
  musicBus.connect(master);
  fxBus = ctx.createGain();
  fxBus.gain.value = sound.effects ? 1 : 0;
  fxBus.connect(master);

  // two seconds of pink-ish noise, reused by every whoosh and hit
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noise.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048;
    d[i] = (b0 + b1 + b2 + w * 0.02) * 2.2;
  }

  buildEngine();
  sound.started = true;
  order = shuffle(TRACKS.map((_, i) => i));
  if (sound.music) nextTrack();
}

function shuffle<T>(a: T[]) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function nextTrack() {
  if (!ctx) return;
  current = (current + 1) % order.length;
  const t = TRACKS[order[current]];
  const el = new Audio(`${import.meta.env.BASE_URL}audio/${t.file}`);
  el.crossOrigin = 'anonymous';
  const src = ctx.createMediaElementSource(el);
  const g = ctx.createGain();
  g.gain.value = 0;
  src.connect(g).connect(musicBus);
  const now = ctx.currentTime;
  g.gain.setValueAtTime(0, now);
  g.gain.linearRampToValueAtTime(t.gain, now + 10);
  // fade the previous one out
  for (const p of players.splice(0)) fadeOut(p);
  players.push(el);
  (el as HTMLAudioElement & { _g?: GainNode })._g = g;
  sound.track = `${t.title} · ${t.by}`;
  // start the next one a few seconds before this ends, with a gap of space between
  el.addEventListener('timeupdate', function check() {
    if (el.duration && el.currentTime > el.duration - 8) { el.removeEventListener('timeupdate', check); setTimeout(() => sound.music && nextTrack(), 14000); }
  });
  el.play().catch(() => {});
}

function fadeOut(el: HTMLAudioElement) {
  const g = (el as HTMLAudioElement & { _g?: GainNode })._g;
  if (!g || !ctx) { el.pause(); return; }
  g.gain.cancelScheduledValues(ctx.currentTime);
  g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
  g.gain.linearRampToValueAtTime(0, ctx.currentTime + 8);
  setTimeout(() => el.pause(), 8200);
}

export function setMusic(on: boolean) {
  sound.music = on; persist();
  if (!ctx) return;
  musicBus.gain.setTargetAtTime(on ? sound.musicVolume * 0.7 : 0, ctx.currentTime, 0.4);
  if (on && !players.some((p) => !p.paused)) nextTrack();
  if (!on) setTimeout(() => { if (!sound.music) for (const p of players) p.pause(); }, 1500);
}

export function setEffects(on: boolean) {
  sound.effects = on; persist();
  if (ctx) fxBus.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.15);
}

export function toggleAll() {
  const on = !(sound.music || sound.effects);
  setMusic(on); setEffects(on);
  return on;
}

export function skipTrack() { if (ctx && sound.music) nextTrack(); }

// ---------- the engine ----------

function buildEngine() {
  if (!ctx) return;
  // No tones at all (two low tones beat into a buzz): just soft, deep rumble and air from noise.
  const src = () => { const n = ctx!.createBufferSource(); n.buffer = noise; n.loop = true; n.loopStart = 0; n.loopEnd = noise.duration; n.start(0, Math.random() * noise.duration); return n; };
  const gain = ctx.createGain(); gain.gain.value = 0;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160; lp.Q.value = 0.3;
  const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 400; lp2.Q.value = 0.2;
  src().connect(lp).connect(lp2).connect(gain).connect(fxBus);
  const air = ctx.createGain(); air.gain.value = 0;
  const airBp = ctx.createBiquadFilter(); airBp.type = 'bandpass'; airBp.frequency.value = 400; airBp.Q.value = 0.35;
  const airLp = ctx.createBiquadFilter(); airLp.type = 'lowpass'; airLp.frequency.value = 1800; airLp.Q.value = 0.2;
  src().connect(airBp).connect(airLp).connect(air).connect(fxBus);
  engine = { gain, lp, air, airBp };
}

/** Every frame: thrust 0..1, visual speed 0..1. Silent at rest; a soft rumble with thrust. */
export function engineSound(thrust: number, speed: number, boost: boolean) {
  if (!ctx || !engine) return;
  const t = ctx.currentTime;
  const k = boost ? 1.3 : 1;
  const th = thrust * thrust;
  engine.gain.gain.setTargetAtTime(th * 0.16 * k, t, 0.6);
  engine.lp.frequency.setTargetAtTime(90 + thrust * 220 * k, t, 0.6);
  engine.air.gain.setTargetAtTime(speed * speed * 0.035, t, 0.8);
  engine.airBp.frequency.setTargetAtTime(250 + speed * 700, t, 0.8);
}

// ---------- one-shots ----------

function out(pan = 0) {
  const p = ctx!.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  p.connect(fxBus);
  return p;
}

function noiseHit(start: number, dur: number, type: BiquadFilterType, f0: number, f1: number, peak: number, dest: AudioNode, q = 0.8) {
  const c = ctx!;
  const s = c.createBufferSource(); s.buffer = noise;
  const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, start);
  f.frequency.exponentialRampToValueAtTime(f1, start + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(peak, start + Math.min(0.02, dur * 0.2));
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  s.connect(f).connect(g).connect(dest);
  s.start(start, Math.random() * 1.2, dur + 0.05);
}

function tone(start: number, freq: number, dur: number, peak: number, dest: AudioNode, type: OscillatorType = 'sine', attack = 0.01, glideTo?: number) {
  const c = ctx!;
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, start);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, start + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(peak, start + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(dest);
  o.start(start); o.stop(start + dur + 0.05);
}

/** Another ship flying past. */
export function whoosh(pan: number, strength: number) {
  if (!ctx || !sound.effects) return;
  const t = ctx.currentTime, d = out(pan);
  const dur = 0.9 + (1 - strength) * 0.8;
  const s = ctx.createBufferSource(); s.buffer = noise;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
  f.frequency.setValueAtTime(260, t);
  f.frequency.exponentialRampToValueAtTime(900 + strength * 1600, t + dur * 0.45);
  f.frequency.exponentialRampToValueAtTime(220, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.05 + strength * 0.3, t + dur * 0.45);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(d);
  s.start(t, Math.random(), dur + 0.1);
}

/** Bumping into another ship: a dull thump, scraping hull and a ringing shield. */
export function impact(strength: number, pan: number) {
  if (!ctx || !sound.effects) return;
  const t = ctx.currentTime, d = out(pan * 0.6);
  tone(t, 85, 0.55, 0.5 * strength + 0.15, d, 'sine', 0.005, 32);
  noiseHit(t, 0.35 + strength * 0.25, 'lowpass', 2400, 180, 0.4 * strength + 0.12, d);
  noiseHit(t + 0.03, 0.5, 'bandpass', 3200, 900, 0.08 * strength + 0.03, d, 2.5);
  for (const [f, a] of [[412, 0.05], [633, 0.04], [987, 0.03], [1460, 0.02]] as const) tone(t + 0.01, f * (0.97 + Math.random() * 0.06), 1.4 + strength, a * (0.5 + strength), d, 'sine', 0.004);
}

/** Selecting something. */
export function tick() {
  if (!ctx || !sound.effects) return;
  const t = ctx.currentTime, d = out();
  tone(t, 1320, 0.09, 0.03, d, 'sine', 0.002);
  tone(t, 2640, 0.05, 0.01, d, 'sine', 0.002);
}

/** Autopilot engaged. */
export function engage() {
  if (!ctx || !sound.effects) return;
  const t = ctx.currentTime, d = out();
  tone(t, 440, 0.25, 0.05, d, 'triangle', 0.01);
  tone(t + 0.11, 660, 0.35, 0.05, d, 'triangle', 0.01);
  noiseHit(t + 0.05, 1.6, 'bandpass', 180, 1400, 0.06, d, 0.9);
}

/** Arrived somewhere. */
export function arrive() {
  if (!ctx || !sound.effects) return;
  const t = ctx.currentTime, d = out();
  for (const [i, f] of [523.25, 659.25, 783.99].entries()) tone(t + i * 0.07, f, 2.2, 0.035, d, 'sine', 0.02);
  noiseHit(t, 1.1, 'lowpass', 1200, 90, 0.08, d);
}

/** Crossing from one galaxy into the space between, or the other way: a slow, soft swell. */
export function crossing(entering: boolean) {
  if (!ctx || !sound.effects) return;
  const t = ctx.currentTime, d = out();
  // wind through the edge: filtered noise rising and falling
  noiseHit(t, 4.2, 'lowpass', 140, entering ? 1100 : 700, 0.16, d, 0.4);
  // an open chord (fifths only, so nothing beats into a buzz), fading in slowly
  const root = entering ? 196 : 174.6;
  for (const [i, m] of [1, 1.5, 2, 3].entries()) tone(t + 0.35 + i * 0.18, root * m, 4.8, 0.03 / (1 + i * 0.4), d, 'sine', 1.1);
}

/** A note left on the sky. */
export function sparkle() {
  if (!ctx || !sound.effects) return;
  const t = ctx.currentTime, d = out();
  for (const [i, f] of [1046.5, 1318.5, 1568, 2093].entries()) tone(t + i * 0.06, f, 1.2, 0.025, d, 'sine', 0.005);
}
