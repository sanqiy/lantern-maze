// Lantern Maze — carry a lantern through five fog-bound mazes, gather the three lost
// flames in each to unchain its golden gate, and chart the keeper's map as you go.
// Keyboard (WASD/arrows, Shift to hurry) and mouse (click a corridor to pathfind) both
// drive the same tile-stepping keeper; gloom wisps wander the dark and dim your flame.

import { DIFFICULTIES, FLAMES_PER_LEVEL, LEVELS, PLAYER_SPEED, SPRINT_SPEED, STAGE, TILE, VIEW, WISP_PENALTY_SECONDS, gradeFor } from './config.js';
import { buildLevel, findPath } from './maze.js';
import { makeRng } from './rng.js';
import { draw } from './render.js';
import { isMuted, setMuted, sfx, unlockAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const baseSeed = params.get('seed') || String(Math.floor(Math.random() * 1e9));

const state = {
  screen: 'title',
  paused: false,
  help: false,
  difficulty: 1,
  levelIdx: 0,
  level: null,
  explored: new Uint8Array(0),
  player: { x: 1, y: 1, tx: 1, ty: 1, facing: 0, moving: false },
  wisps: [],
  particles: [],
  floaters: [],
  path: [],
  keys: new Set(),
  flamesTaken: 0,
  gateOpen: false,
  steps: 0,
  levelTime: 0,
  totalSteps: 0,
  totalTime: 0,
  totalParSteps: 0,
  totalParTime: 0,
  parSteps: 0,
  parTime: 0,
  levelResults: [],
  lastResult: null,
  grade: '',
  fogRadius: DIFFICULTIES[1].fog,
  dimTimer: 0,
  dimFlash: 0,
  wispCooldown: 0,
  message: null,
  compass: { angle: 0, label: '', detail: '' },
  clock: 0,
  buttons: [],
  hoverId: null,
  muted: false,
  camera: { x: 0, y: 0 },
  rng: makeRng(baseSeed),
};

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

function say(text, seconds = 3.2) {
  state.message = { text, t: seconds };
  announce(text);
}

function loadLevel(idx, keepTotals = true) {
  const meta = LEVELS[idx];
  const diff = DIFFICULTIES[state.difficulty];
  state.levelIdx = idx;
  state.level = buildLevel({
    width: meta.width,
    height: meta.height,
    seed: `${baseSeed}:level:${idx}`,
    flameCount: FLAMES_PER_LEVEL,
    wispCount: diff.wisps,
  });
  state.explored = new Uint8Array(meta.width * meta.height);
  state.player = { x: state.level.start.x, y: state.level.start.y, tx: state.level.start.x, ty: state.level.start.y, facing: 0, moving: false };
  state.wisps = state.level.wispSpawns.map((s, i) => ({ x: s.x, y: s.y, tx: s.x, ty: s.y, path: [], repath: i * 0.7, phase: i * 2.4 }));
  state.particles = [];
  state.floaters = [];
  state.path = [];
  state.flamesTaken = 0;
  state.gateOpen = false;
  state.steps = 0;
  state.levelTime = 0;
  state.dimTimer = 0;
  state.dimFlash = 0;
  state.wispCooldown = 0;
  state.parSteps = Math.round(state.level.parSteps * diff.parPad);
  state.parTime = state.parSteps * 0.85;
  if (!keepTotals) {
    state.totalSteps = 0;
    state.totalTime = 0;
    state.totalParSteps = 0;
    state.totalParTime = 0;
    state.levelResults = [];
  }
  updateFog();
  markExplored();
  updateCompass();
}

function updateFog() {
  const base = DIFFICULTIES[state.difficulty].fog;
  state.fogRadius = state.dimTimer > 0 ? base * 0.52 : base;
}

function markExplored() {
  const { level, player } = state;
  const r = Math.ceil(state.fogRadius);
  const cx = Math.round(player.x);
  const cy = Math.round(player.y);
  for (let y = Math.max(0, cy - r); y <= Math.min(level.height - 1, cy + r); y += 1) {
    for (let x = Math.max(0, cx - r); x <= Math.min(level.width - 1, cx + r); x += 1) {
      if (Math.hypot(x - player.x, y - player.y) <= state.fogRadius + 0.4) {
        state.explored[x + y * level.width] = 1;
      }
    }
  }
}

function compassTarget() {
  const { level, player } = state;
  if (state.gateOpen) return { x: level.gate.x, y: level.gate.y, label: 'Golden gate', noun: 'to the gate' };
  let best = null;
  let bestDist = Infinity;
  for (const flame of level.flames) {
    if (flame.taken) continue;
    const d = Math.hypot(flame.x - player.x, flame.y - player.y);
    if (d < bestDist) {
      bestDist = d;
      best = flame;
    }
  }
  return best ? { x: best.x, y: best.y, label: 'Nearest lost flame', noun: 'to the flame' } : { x: level.gate.x, y: level.gate.y, label: 'Golden gate', noun: 'to the gate' };
}

function updateCompass() {
  const target = compassTarget();
  const dx = target.x - state.player.x;
  const dy = target.y - state.player.y;
  state.compass = {
    angle: Math.atan2(dy, dx),
    label: target.label,
    detail: `${Math.max(1, Math.round(Math.hypot(dx, dy)))} paces ${target.noun}`,
  };
}

function burst(x, y, color, count = 22, speed = 2.6) {
  for (let i = 0; i < count; i += 1) {
    const a = state.rng.next() * Math.PI * 2;
    const v = state.rng.range(0.4, 1) * speed;
    state.particles.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 0.7,
      life: state.rng.range(0.55, 1),
      size: state.rng.range(1.6, 3.6),
      color,
    });
  }
}

function isFloor(x, y) {
  const { level } = state;
  return x >= 0 && y >= 0 && x < level.width && y < level.height && level.grid[x + y * level.width] === 0;
}

function onEnterTile(x, y) {
  state.steps += 1;
  state.totalSteps += 1;
  sfx.step();
  const { level } = state;
  for (const flame of level.flames) {
    if (!flame.taken && flame.x === x && flame.y === y) {
      flame.taken = true;
      state.flamesTaken += 1;
      burst(x, y, '#ffb454', 30, 3);
      burst(x, y, '#ffe9b0', 14, 1.8);
      sfx.flame(state.flamesTaken - 1);
      if (state.flamesTaken >= FLAMES_PER_LEVEL) {
        state.gateOpen = true;
        burst(level.gate.x, level.gate.y, '#ffd76a', 40, 3.4);
        sfx.gateOpen();
        say('All three flames gathered — the golden gate stands open!');
      } else {
        state.floaters.push({ x, y: y - 0.4, text: `Lost flame ${state.flamesTaken} of 3`, life: 1, color: '#ffd76a' });
        say(`Lost flame ${state.flamesTaken} of 3 gathered.`);
      }
    }
  }
  if (x === level.gate.x && y === level.gate.y) {
    if (state.gateOpen) {
      finishLevel();
    } else if (!state.gateWarnedAt || state.levelTime - state.gateWarnedAt > 4) {
      state.gateWarnedAt = state.levelTime;
      sfx.locked();
      say(`The gate is chained. It wants ${FLAMES_PER_LEVEL - state.flamesTaken} more lost flame${FLAMES_PER_LEVEL - state.flamesTaken === 1 ? '' : 's'}.`);
    }
  }
}

function finishLevel() {
  const result = { time: state.levelTime, steps: state.steps, parTime: state.parTime, parSteps: state.parSteps };
  state.lastResult = result;
  state.levelResults[state.levelIdx] = result;
  state.totalParSteps += state.parSteps;
  state.totalParTime += state.parTime;
  burst(state.level.gate.x, state.level.gate.y, '#ffd76a', 46, 3.6);
  if (state.levelIdx >= LEVELS.length - 1) {
    state.grade = gradeFor(state.totalTime, state.totalParTime);
    state.screen = 'win';
    sfx.win();
    announce(`You lit all five depths in ${Math.round(state.totalTime)} seconds. Grade ${state.grade}.`);
  } else {
    state.screen = 'clear';
    sfx.levelClear();
    announce(`${LEVELS[state.levelIdx].name} complete.`);
  }
}

function desiredDirection() {
  const k = state.keys;
  if (k.has('left')) return { x: -1, y: 0 };
  if (k.has('right')) return { x: 1, y: 0 };
  if (k.has('up')) return { x: 0, y: -1 };
  if (k.has('down')) return { x: 0, y: 1 };
  return null;
}

function stepPlayer(dt) {
  const player = state.player;
  const sprint = state.keys.has('sprint');
  let budget = (sprint ? SPRINT_SPEED : PLAYER_SPEED) * dt;
  player.moving = false;
  let guard = 0;
  while (budget > 0 && guard < 6) {
    guard += 1;
    if (player.x === player.tx && player.y === player.ty) {
      const dir = desiredDirection();
      if (dir) {
        state.path = [];
        const nx = player.tx + dir.x;
        const ny = player.ty + dir.y;
        player.facing = Math.atan2(dir.y, dir.x);
        if (isFloor(nx, ny)) {
          player.tx = nx;
          player.ty = ny;
        } else {
          if (!state.bumpAt || state.clock - state.bumpAt > 0.35) {
            state.bumpAt = state.clock;
            sfx.bump();
          }
          break;
        }
      } else if (state.path.length > 0) {
        const next = state.path.shift();
        player.facing = Math.atan2(next.y - player.ty, next.x - player.tx);
        player.tx = next.x;
        player.ty = next.y;
      } else {
        break;
      }
    }
    const dx = player.tx - player.x;
    const dy = player.ty - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= budget) {
      player.x = player.tx;
      player.y = player.ty;
      budget -= dist;
      player.moving = true;
      onEnterTile(player.tx, player.ty);
      if (state.screen !== 'play') return;
    } else {
      player.x += (dx / dist) * budget;
      player.y += (dy / dist) * budget;
      player.moving = true;
      budget = 0;
    }
  }
}

function stepWisps(dt) {
  const diff = DIFFICULTIES[state.difficulty];
  const { level, player } = state;
  for (const wisp of state.wisps) {
    wisp.repath -= dt;
    if (wisp.x === wisp.tx && wisp.y === wisp.ty) {
      if (wisp.path.length === 0 || wisp.repath <= 0) {
        // Drift toward a random floor near the keeper's half of the maze: wisps haunt,
        // they do not hunt — but on Gloom they drift closer and faster.
        const near = state.difficulty === 2 ? 9 : 13;
        let target = null;
        for (let tries = 0; tries < 14 && !target; tries += 1) {
          const tx = Math.round(player.x + state.rng.range(-near, near));
          const ty = Math.round(player.y + state.rng.range(-near, near));
          if (isFloor(tx, ty) && Math.hypot(tx - player.x, ty - player.y) > 3.5) target = { x: tx, y: ty };
        }
        if (target) {
          const path = findPath(level.grid, level.width, level.height, wisp.tx, wisp.ty, target.x, target.y);
          if (path) wisp.path = path;
        }
        wisp.repath = state.rng.range(2.5, 5);
      }
      const next = wisp.path.shift();
      if (next) {
        wisp.tx = next.x;
        wisp.ty = next.y;
      }
    }
    const dx = wisp.tx - wisp.x;
    const dy = wisp.ty - wisp.y;
    const dist = Math.hypot(dx, dy);
    const move = diff.wispSpeed * dt;
    if (dist > 0) {
      const step = Math.min(move, dist);
      wisp.x += (dx / dist) * step;
      wisp.y += (dy / dist) * step;
    }
    if (state.wispCooldown <= 0 && Math.hypot(wisp.x - player.x, wisp.y - player.y) < 0.62) {
      state.wispCooldown = 2.6;
      state.dimTimer = 3.2;
      state.dimFlash = 1;
      state.levelTime += WISP_PENALTY_SECONDS;
      state.totalTime += WISP_PENALTY_SECONDS;
      burst(player.x, player.y, '#b296ff', 26, 2.8);
      state.floaters.push({ x: player.x, y: player.y - 0.6, text: `Gloom wisp! +${WISP_PENALTY_SECONDS}s`, life: 1, color: '#c9b3ff' });
      sfx.wisp();
      say('A gloom wisp brushes your lantern — the flame gutters!');
      // The wisp spends itself and reforms far away.
      const spot = level.wispSpawns[state.rng.int(level.wispSpawns.length)] || level.start;
      wisp.x = wisp.tx = spot.x;
      wisp.y = wisp.ty = spot.y;
      wisp.path = [];
    }
  }
}

function update(dt) {
  state.clock += dt;
  if (state.message) state.message.t -= dt;
  state.dimFlash = Math.max(0, state.dimFlash - dt * 1.6);
  for (const particle of state.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy -= 1.1 * dt;
    particle.life -= dt * 1.15;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const floater of state.floaters) floater.life -= dt * 0.55;
  state.floaters = state.floaters.filter((f) => f.life > 0);

  if (state.screen !== 'play' || state.paused || state.help) return;
  state.levelTime += dt;
  state.totalTime += dt;
  state.wispCooldown = Math.max(0, state.wispCooldown - dt);
  if (state.dimTimer > 0) state.dimTimer = Math.max(0, state.dimTimer - dt);
  updateFog();
  stepPlayer(dt);
  if (state.screen === 'play') {
    stepWisps(dt);
    markExplored();
    updateCompass();
  }
}

// ---------- input ----------
const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ShiftLeft: 'sprint', ShiftRight: 'sprint',
};

window.addEventListener('keydown', (event) => {
  unlockAudio();
  const mapped = KEYMAP[event.code];
  if (mapped) {
    state.keys.add(mapped);
    if (state.screen === 'play') event.preventDefault();
    return;
  }
  if (event.repeat) return;
  if (event.code === 'KeyP' || event.code === 'Escape') {
    if (state.help) state.help = false;
    else if (state.screen === 'play') state.paused = !state.paused;
  } else if (event.code === 'KeyH') {
    if (state.screen === 'play') state.help = !state.help;
  } else if (event.code === 'KeyM') {
    toggleSound();
  } else if (event.code === 'KeyR') {
    if (state.screen === 'play') restartLevel();
  } else if (event.code === 'Enter' || event.code === 'Space') {
    if (state.screen === 'title') startRun();
    else if (state.screen === 'clear') nextLevel();
    else if (state.screen === 'win') startRun();
  } else if (state.screen === 'title' && ['Digit1', 'Digit2', 'Digit3'].includes(event.code)) {
    state.difficulty = Number(event.code.slice(-1)) - 1;
    loadLevel(0, false);
  }
});
window.addEventListener('keyup', (event) => {
  const mapped = KEYMAP[event.code];
  if (mapped) state.keys.delete(mapped);
});

function stagePoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * STAGE.width,
    y: ((event.clientY - rect.top) / rect.height) * STAGE.height,
  };
}

canvas.addEventListener('pointermove', (event) => {
  const p = stagePoint(event);
  const hit = state.buttons.find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
  state.hoverId = hit ? hit.id : null;
  canvas.style.cursor = hit || state.screen === 'play' ? 'pointer' : 'default';
});

canvas.addEventListener('pointerdown', (event) => {
  unlockAudio();
  const p = stagePoint(event);
  const hit = state.buttons.find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
  if (hit) {
    pressButton(hit.id);
    return;
  }
  if (state.screen !== 'play' || state.paused || state.help) return;
  // Click a corridor: pathfind there through floor the keeper could walk.
  if (p.x < VIEW.x || p.x > VIEW.x + VIEW.width || p.y < VIEW.y || p.y > VIEW.y + VIEW.height) return;
  const tx = Math.floor((p.x - VIEW.x + state.camera.x) / TILE);
  const ty = Math.floor((p.y - VIEW.y + state.camera.y) / TILE);
  if (!isFloor(tx, ty)) return;
  const fromX = state.player.tx;
  const fromY = state.player.ty;
  const path = findPath(state.level.grid, state.level.width, state.level.height, fromX, fromY, tx, ty);
  if (path && path.length > 0) {
    state.path = path;
    burst(tx, ty, '#ffd76a', 8, 1.4);
    sfx.click();
  }
});

function toggleSound() {
  state.muted = !isMuted();
  setMuted(state.muted);
}

function startRun() {
  loadLevel(0, false);
  state.screen = 'play';
  state.paused = false;
  state.help = false;
  sfx.click();
  say(`${LEVELS[0].name}: find 3 lost flames to unchain the golden gate.`);
}

function nextLevel() {
  loadLevel(state.levelIdx + 1, true);
  state.screen = 'play';
  sfx.click();
  say(`${LEVELS[state.levelIdx].name}: deeper, darker. Three more flames.`);
}

function restartLevel() {
  state.totalSteps -= state.steps;
  state.totalTime -= state.levelTime;
  const idx = state.levelIdx;
  loadLevel(idx, true);
  state.screen = 'play';
  state.paused = false;
  say(`${LEVELS[idx].name} again, from the top.`);
}

function pressButton(id) {
  sfx.click();
  if (id.startsWith('diff:')) {
    state.difficulty = Number(id.slice(5));
    loadLevel(0, false);
  } else if (id === 'start' || id === 'again') startRun();
  else if (id === 'next') nextLevel();
  else if (id === 'pause') state.paused = !state.paused;
  else if (id === 'restart') restartLevel();
  else if (id === 'sound') toggleSound();
  else if (id === 'help') state.help = true;
  else if (id === 'help-close') state.help = false;
  else if (id === 'quit') {
    state.screen = 'title';
    state.paused = false;
    loadLevel(0, false);
  }
}

// ---------- screenshot scenes ----------
// ?shot=title|play|gate|win stages a real run deterministically: the keeper is walked
// along true shortest paths (collecting flames on the way), the map fills exactly as it
// would in play, and the clock is frozen so the same seed always renders the same frame.
function walkTo(tx, ty) {
  const path = findPath(state.level.grid, state.level.width, state.level.height, state.player.tx, state.player.ty, tx, ty);
  if (!path) return;
  for (const step of path) {
    state.player.x = state.player.tx = step.x;
    state.player.y = state.player.ty = step.y;
    state.steps += 1;
    state.totalSteps += 1;
    markExplored();
    for (const flame of state.level.flames) {
      if (!flame.taken && flame.x === step.x && flame.y === step.y) {
        flame.taken = true;
        state.flamesTaken += 1;
      }
    }
  }
  if (state.flamesTaken >= FLAMES_PER_LEVEL) state.gateOpen = true;
  updateCompass();
}

function stageShot(name) {
  state.difficulty = 1;
  if (name === 'title') {
    loadLevel(0, false);
    // A half-charted maze smoulders behind the title card; the ledger still reads fresh.
    walkTo(state.level.flames[0].x, state.level.flames[0].y);
    state.steps = 0;
    state.totalSteps = 0;
    state.flamesTaken = 0;
    for (const flame of state.level.flames) flame.taken = false;
    updateCompass();
    state.screen = 'title';
    state.clock = 2.4;
    return;
  }
  if (name === 'play') {
    loadLevel(1, false);
    state.screen = 'play';
    walkTo(state.level.flames[0].x, state.level.flames[0].y);
    const next = state.level.flames.find((f) => !f.taken);
    const path = findPath(state.level.grid, state.level.width, state.level.height, state.player.tx, state.player.ty, next.x, next.y);
    const halfway = path[Math.floor(path.length * 0.55)];
    walkTo(halfway.x, halfway.y);
    state.levelTime = 74;
    state.totalTime = 74;
    state.clock = 5.1;
    say('Lost flame 1 of 3 gathered.', 99);
    return;
  }
  if (name === 'gate') {
    loadLevel(2, false);
    state.screen = 'play';
    for (const flame of state.level.flames.slice()) walkTo(flame.x, flame.y);
    const path = findPath(state.level.grid, state.level.width, state.level.height, state.player.tx, state.player.ty, state.level.gate.x, state.level.gate.y);
    const near = path[Math.max(0, path.length - 4)];
    walkTo(near.x, near.y);
    state.levelTime = 104;
    state.totalTime = 104;
    state.clock = 8.3;
    say('All three flames gathered — the golden gate stands open!', 99);
    return;
  }
  if (name === 'win') {
    loadLevel(4, false);
    state.screen = 'play';
    for (const flame of state.level.flames.slice()) walkTo(flame.x, flame.y);
    walkTo(state.level.gate.x, state.level.gate.y);
    // Plausible finished ledger for the four depths above, from their pars.
    state.levelResults = LEVELS.map((meta, i) => {
      const probe = buildLevel({ width: meta.width, height: meta.height, seed: `${baseSeed}:level:${i}`, flameCount: FLAMES_PER_LEVEL, wispCount: 2 });
      const parSteps = probe.parSteps;
      return { time: parSteps * 0.72, steps: Math.round(parSteps * 0.94), parTime: parSteps * 0.85, parSteps };
    });
    state.totalSteps = state.levelResults.reduce((a, r) => a + r.steps, 0);
    state.totalTime = state.levelResults.reduce((a, r) => a + r.time, 0);
    state.totalParSteps = state.levelResults.reduce((a, r) => a + r.parSteps, 0);
    state.totalParTime = state.levelResults.reduce((a, r) => a + r.parTime, 0);
    state.grade = gradeFor(state.totalTime, state.totalParTime);
    state.screen = 'win';
    state.clock = 3.7;
  }
}

// ---------- boot & loop ----------
function fitCanvas() {
  const scale = Math.min(window.innerWidth / STAGE.width, window.innerHeight / STAGE.height);
  canvas.width = STAGE.width;
  canvas.height = STAGE.height;
  canvas.style.width = `${Math.floor(STAGE.width * scale)}px`;
  canvas.style.height = `${Math.floor(STAGE.height * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

loadLevel(0, false);
if (shot) {
  stageShot(shot);
  draw(ctx, state);
  document.title = `Lantern Maze — ${shot}`;
} else {
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    draw(ctx, state);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
