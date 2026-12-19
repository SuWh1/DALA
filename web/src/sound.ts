import { local, saveLocal } from './local.js';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function audio(): AudioContext | null {
  if (local().muted) return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** Karplus-Strong string: a noise burst circling through a short damped delay, close to a plucked dombra. */
export function pluck(freq: number, when = 0, gain = 0.6): void {
  const a = audio();
  if (!a || !master) return;
  const t = a.currentTime + when;
  const burst = a.createBuffer(1, Math.floor(a.sampleRate * 0.02), a.sampleRate);
  const data = burst.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = burst;
  const delay = a.createDelay(0.05);
  delay.delayTime.value = 1 / freq;
  const feedback = a.createGain();
  feedback.gain.value = 0.985;
  const damp = a.createBiquadFilter();
  damp.type = 'lowpass';
  damp.frequency.value = 2600;
  const out = a.createGain();
  out.gain.setValueAtTime(gain, t);
  out.gain.exponentialRampToValueAtTime(0.001, t + 2.2);
  src.connect(delay);
  delay.connect(damp);
  damp.connect(feedback);
  feedback.connect(delay);
  damp.connect(out);
  out.connect(master);
  src.start(t);
  src.stop(t + 0.02);
  setTimeout(() => out.disconnect(), (when + 2.4) * 1000);
}

export function clink(when = 0): void {
  const a = audio();
  if (!a || !master) return;
  const t = a.currentTime + when;
  for (const [f, g] of [[2380, 0.12], [3710, 0.07], [5230, 0.04]] as const) {
    const o = a.createOscillator();
    const e = a.createGain();
    o.frequency.value = f * (0.97 + Math.random() * 0.06);
    e.gain.setValueAtTime(g, t);
    e.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(e);
    e.connect(master);
    o.start(t);
    o.stop(t + 0.4);
  }
}

export function bell(): void {
  pluck(73.4, 0, 0.7);
  pluck(110, 0.03, 0.5);
  pluck(146.8, 0.09, 0.35);
}

export function tick(): void {
  pluck(587, 0, 0.15);
}

export function toggleMute(): boolean {
  const muted = !local().muted;
  saveLocal({ muted });
  if (muted) void ctx?.suspend();
  else audio();
  return muted;
}
