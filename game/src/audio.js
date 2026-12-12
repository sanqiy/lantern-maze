// Synthesized sound for Lantern Maze: no audio files, just a handful of WebAudio voices —
// soft stone steps, a glassy chime per lost flame, a low buzz when a gloom wisp brushes
// the lantern, and a small chord when the golden gate opens. Everything is created lazily
// on the first user gesture, as browsers require, and M mutes it.

let ctx = null;
let master = null;
let muted = false;

function ensure() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return true;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  return true;
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
}

export function isMuted() {
  return muted;
}

/** Call from any click or keypress so the context may start. */
export function unlockAudio() {
  if (!muted) ensure();
}

function tone({ freq, end, type = 'sine', dur = 0.18, gain = 0.16, delay = 0 }) {
  if (muted || !ensure()) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (end) osc.frequency.exponentialRampToValueAtTime(Math.max(30, end), t0 + dur);
  env.gain.setValueAtTime(0, t0);
  env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(env).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export const sfx = {
  step() {
    tone({ freq: 140 + Math.random() * 40, end: 90, type: 'triangle', dur: 0.07, gain: 0.045 });
  },
  bump() {
    tone({ freq: 82, end: 60, type: 'sine', dur: 0.1, gain: 0.08 });
  },
  flame(index) {
    const base = [659.25, 783.99, 1046.5][Math.min(index, 2)];
    tone({ freq: base, dur: 0.5, gain: 0.14 });
    tone({ freq: base * 2, dur: 0.34, gain: 0.05, delay: 0.03 });
  },
  gateOpen() {
    [392, 523.25, 659.25, 783.99].forEach((f, i) => tone({ freq: f, dur: 0.9, gain: 0.11, delay: i * 0.09 }));
  },
  locked() {
    tone({ freq: 196, end: 147, type: 'square', dur: 0.16, gain: 0.05 });
  },
  wisp() {
    tone({ freq: 220, end: 55, type: 'sawtooth', dur: 0.45, gain: 0.09 });
    tone({ freq: 233, end: 58, type: 'sawtooth', dur: 0.45, gain: 0.07, delay: 0.02 });
  },
  levelClear() {
    [523.25, 659.25, 783.99].forEach((f, i) => tone({ freq: f, dur: 0.55, gain: 0.12, delay: i * 0.11 }));
  },
  win() {
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone({ freq: f, dur: 1.1, gain: 0.12, delay: i * 0.14 }));
  },
  click() {
    tone({ freq: 880, end: 660, type: 'triangle', dur: 0.08, gain: 0.07 });
  },
};
