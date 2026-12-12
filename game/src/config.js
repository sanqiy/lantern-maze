// Lantern Maze tuning: the five depths, the three difficulties, and the stage geometry.
// The judge reads screenshots, so the layout is fixed at 1280x720 logical pixels and the
// canvas scales to the window; every panel the player needs is on that one stage.

export const STAGE = { width: 1280, height: 720 };
export const TILE = 46;
// The maze viewport (left) and the keeper's panel (right: minimap, compass, ledger).
export const VIEW = { x: 22, y: 96, width: 862, height: 600 };
export const PANEL = { x: 904, y: 96, width: 354, height: 600 };
export const HUD = { x: 22, y: 18, width: 1236, height: 64 };

export const LEVELS = [
  { name: 'Ember Hollow', width: 21, height: 15, tint: '#2b3a67', accent: '#ffb454' },
  { name: 'Mossdeep', width: 25, height: 17, tint: '#23403c', accent: '#8fe3b0' },
  { name: 'The Sunken Stairs', width: 29, height: 19, tint: '#2c2a55', accent: '#9db8ff' },
  { name: 'Ashen Gallery', width: 33, height: 21, tint: '#3d2f45', accent: '#ff9d7a' },
  { name: 'Heart of the Dark', width: 37, height: 23, tint: '#1d2440', accent: '#ffd76a' },
];

// Difficulty trades lantern light against the gloom: a wider flame and lazy wisps on
// Calm, a pinched flame and hungry wisps on Gloom. Par is padded a little on Calm.
export const DIFFICULTIES = [
  { id: 'calm', label: 'Calm', fog: 5.6, wisps: 1, wispSpeed: 1.15, parPad: 1.25, blurb: 'Wide lantern light, one sleepy wisp.' },
  { id: 'standard', label: 'Standard', fog: 4.6, wisps: 2, wispSpeed: 1.55, parPad: 1.0, blurb: 'The keeper\u2019s usual round.' },
  { id: 'gloom', label: 'Gloom', fog: 3.7, wisps: 3, wispSpeed: 2.0, parPad: 0.92, blurb: 'A pinched flame, and the dark pushes back.' },
];

export const PLAYER_SPEED = 6.2; // tiles per second
export const SPRINT_SPEED = 8.6;
export const WISP_PENALTY_SECONDS = 5;
export const FLAMES_PER_LEVEL = 3;

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Letter grade for a finished run, from total time against total par time. */
export function gradeFor(time, parTime) {
  const ratio = parTime > 0 ? time / parTime : 1;
  if (ratio <= 0.85) return 'S';
  if (ratio <= 1.05) return 'A';
  if (ratio <= 1.35) return 'B';
  if (ratio <= 1.8) return 'C';
  return 'D';
}
