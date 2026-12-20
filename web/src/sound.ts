import { local, saveLocal } from './local.js';

export type Cue = 'select' | 'coin-up' | 'coin-down' | 'plant' | 'tick' | 'bell' | 'open' | 'capture' | 'win' | 'lose' | 'all-in' | 'final';

const CUES: readonly Cue[] = ['select', 'coin-up', 'coin-down', 'plant', 'tick', 'bell', 'open', 'capture', 'win', 'lose', 'all-in', 'final'];
const VOLUME: Record<Cue, number> = { select: 0.35, 'coin-up': 0.45, 'coin-down': 0.4, plant: 0.55, tick: 0.25, bell: 0.7, open: 0.35, capture: 0.45, win: 0.6, lose: 0.45, 'all-in': 0.5, final: 0.6 };

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let loading: Promise<void> | null = null;
const buffers = new Map<Cue, AudioBuffer>();

async function load(a: AudioContext): Promise<void> {
  await Promise.all(
    CUES.map(async (cue) => {
      try {
        const res = await fetch(`/sfx/${cue}.mp3`);
        if (res.ok) buffers.set(cue, await a.decodeAudioData(await res.arrayBuffer()));
      } catch {
        // a missing sound just stays quiet
      }
    }),
  );
}

function audio(): AudioContext | null {
  if (local().muted || typeof AudioContext === 'undefined') return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(ctx.destination);
  }
  loading ??= load(ctx);
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** Browsers start audio only after a user gesture, so the first tap wakes it and fetches the sounds. */
export const wakeAudio = (): void => void audio();

export function play(cue: Cue, delaySec = 0): void {
  const a = audio();
  const buffer = buffers.get(cue);
  if (!a || !master || !buffer) return;
  const src = a.createBufferSource();
  const gain = a.createGain();
  gain.gain.value = VOLUME[cue];
  src.buffer = buffer;
  src.connect(gain);
  gain.connect(master);
  src.start(a.currentTime + delaySec);
}

export function toggleMute(): boolean {
  const muted = !local().muted;
  saveLocal({ muted });
  if (muted) void ctx?.suspend();
  else audio();
  return muted;
}
