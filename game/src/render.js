// All drawing for Lantern Maze: the fog-of-war maze viewport, the keeper's panel with its
// filling minimap and compass, the HUD ledger, and the title / clear / win overlays.
// The stage is a fixed 1280x720 logical canvas; main.js scales it to the window.

import { HUD, LEVELS, PANEL, STAGE, TILE, VIEW, DIFFICULTIES, formatTime } from './config.js';
import { tileHash } from './rng.js';
import { WALL } from './maze.js';

const INK = '#e8ecf8';
const DIM = '#9aa7c7';
const GOLD = '#ffd76a';
const FLAME = '#ffb454';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function mix(hexA, hexB, t) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t);
  const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t);
  const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
  return `rgb(${r},${g},${bl})`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panelBox(ctx, x, y, w, h, fill = 'rgba(13,18,36,0.92)') {
  roundRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = 'rgba(148,170,226,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, { size = 16, color = INK, align = 'left', weight = 600, font = 'system-ui, sans-serif' } = {}) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

/** Clickable regions for the current screen; main.js hit-tests against the same list. */
export function layoutButtons(state) {
  const buttons = [];
  if (state.screen === 'title') {
    DIFFICULTIES.forEach((d, i) => {
      buttons.push({ id: `diff:${i}`, x: 356 + i * 196, y: 428, w: 180, h: 86, label: d.label, sub: d.blurb, active: state.difficulty === i, kind: 'card' });
    });
    buttons.push({ id: 'start', x: 490, y: 544, w: 300, h: 58, label: 'Light the lantern  ▶', kind: 'primary' });
  } else if (state.screen === 'clear') {
    buttons.push({ id: 'next', x: 490, y: 500, w: 300, h: 56, label: 'Descend  ▼', kind: 'primary' });
  } else if (state.screen === 'win') {
    buttons.push({ id: 'again', x: 490, y: 566, w: 300, h: 56, label: 'Play again', kind: 'primary' });
  } else {
    const labels = [
      ['pause', state.paused ? '▶ Resume' : '❚❚ Pause'],
      ['restart', '↺ Restart'],
      ['sound', state.muted ? '♪ Sound off' : '♪ Sound on'],
      ['help', '? Help'],
    ];
    labels.forEach(([id, label], i) => {
      buttons.push({ id, x: 828 + i * 108, y: HUD.y + 12, w: 100, h: 40, label, kind: 'hud' });
    });
    if (state.paused) buttons.push({ id: 'quit', x: 520, y: 430, w: 240, h: 50, label: 'Back to title', kind: 'primary' });
    if (state.help) buttons.push({ id: 'help-close', x: 540, y: 540, w: 200, h: 48, label: 'Close', kind: 'primary' });
  }
  state.buttons = buttons;
  return buttons;
}

function drawButtons(ctx, state) {
  for (const b of state.buttons) {
    const hover = state.hoverId === b.id;
    if (b.kind === 'card') {
      roundRect(ctx, b.x, b.y, b.w, b.h, 12);
      ctx.fillStyle = b.active ? 'rgba(255,180,84,0.20)' : hover ? 'rgba(90,110,180,0.28)' : 'rgba(20,28,54,0.9)';
      ctx.fill();
      ctx.strokeStyle = b.active ? FLAME : 'rgba(148,170,226,0.4)';
      ctx.lineWidth = b.active ? 2.5 : 1.5;
      ctx.stroke();
      text(ctx, b.label, b.x + b.w / 2, b.y + 24, { size: 19, align: 'center', color: b.active ? GOLD : INK });
      // Wrap the blurb by hand into two short lines.
      const words = b.sub.split(' ');
      const lines = ['', ''];
      for (const w of words) {
        const i = lines[0].length < 20 ? 0 : 1;
        lines[i] = lines[i] ? `${lines[i]} ${w}` : w;
      }
      text(ctx, lines[0], b.x + b.w / 2, b.y + 50, { size: 12.5, align: 'center', color: DIM, weight: 500 });
      text(ctx, lines[1], b.x + b.w / 2, b.y + 68, { size: 12.5, align: 'center', color: DIM, weight: 500 });
    } else if (b.kind === 'primary') {
      const grad = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
      grad.addColorStop(0, hover ? '#ffc978' : '#ffb454');
      grad.addColorStop(1, hover ? '#f59a3d' : '#e8852f');
      roundRect(ctx, b.x, b.y, b.w, b.h, 14);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,230,180,0.8)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, { size: 20, align: 'center', color: '#2a1602', weight: 800 });
    } else {
      roundRect(ctx, b.x, b.y, b.w, b.h, 10);
      ctx.fillStyle = hover ? 'rgba(90,110,180,0.4)' : 'rgba(24,33,64,0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148,170,226,0.4)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, { size: 14.5, align: 'center' });
    }
  }
}

function drawFlameIcon(ctx, x, y, scale, lit, clock, phase = 0) {
  const flicker = 1 + Math.sin(clock * 9 + phase) * 0.09 + Math.sin(clock * 23 + phase * 2) * 0.05;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale * flicker);
  if (lit) {
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
    glow.addColorStop(0, 'rgba(255,190,90,0.55)');
    glow.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.bezierCurveTo(9, -8, 12, 2, 8, 10);
  ctx.bezierCurveTo(5, 17, -5, 17, -8, 10);
  ctx.bezierCurveTo(-12, 2, -8, -9, 0, -20);
  ctx.fillStyle = lit ? '#ff9a3d' : 'rgba(120,132,170,0.45)';
  ctx.fill();
  if (lit) {
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.bezierCurveTo(5, -3, 6, 4, 3.5, 9);
    ctx.bezierCurveTo(1.5, 13, -3.5, 12, -4.5, 8);
    ctx.bezierCurveTo(-6, 3, -4, -4, 0, -10);
    ctx.fillStyle = '#ffe9b0';
    ctx.fill();
  }
  ctx.restore();
}

function drawMaze(ctx, state) {
  const { level, player } = state;
  const meta = LEVELS[state.levelIdx];
  // Camera: keep the keeper centred, clamped so the maze edge does not drift past the frame.
  const camX = level.width * TILE <= VIEW.width
    ? (level.width * TILE - VIEW.width) / 2
    : clamp(player.x * TILE + TILE / 2 - VIEW.width / 2, 0, level.width * TILE - VIEW.width);
  const camY = level.height * TILE <= VIEW.height
    ? (level.height * TILE - VIEW.height) / 2
    : clamp(player.y * TILE + TILE / 2 - VIEW.height / 2, 0, level.height * TILE - VIEW.height);
  state.camera = { x: camX, y: camY };

  ctx.save();
  roundRect(ctx, VIEW.x, VIEW.y, VIEW.width, VIEW.height, 14);
  ctx.clip();
  const bg = ctx.createLinearGradient(0, VIEW.y, 0, VIEW.y + VIEW.height);
  bg.addColorStop(0, '#0a0f22');
  bg.addColorStop(1, '#060912');
  ctx.fillStyle = bg;
  ctx.fillRect(VIEW.x, VIEW.y, VIEW.width, VIEW.height);

  const fog = state.fogRadius;
  const x0 = Math.max(0, Math.floor(camX / TILE));
  const y0 = Math.max(0, Math.floor(camY / TILE));
  const x1 = Math.min(level.width - 1, Math.ceil((camX + VIEW.width) / TILE));
  const y1 = Math.min(level.height - 1, Math.ceil((camY + VIEW.height) / TILE));

  for (let ty = y0; ty <= y1; ty += 1) {
    for (let tx = x0; tx <= x1; tx += 1) {
      const dist = Math.hypot(tx - player.x, ty - player.y);
      let bright = clamp(1.18 - dist / fog, 0, 1);
      const explored = state.explored[tx + ty * level.width] === 1;
      if (explored) bright = Math.max(bright, 0.46);
      if (bright <= 0.012) continue;
      const sx = VIEW.x + tx * TILE - camX;
      const sy = VIEW.y + ty * TILE - camY;
      const isWall = level.grid[tx + ty * level.width] === WALL;
      const h = tileHash(tx, ty, state.levelIdx);
      if (isWall) {
        const base = mix('#6a7db8', meta.tint, 0.38 + h * 0.3);
        ctx.fillStyle = base;
        ctx.fillRect(sx, sy, TILE, TILE);
        // Lit top face and a shadowed foot give the stone its blocky read.
        ctx.fillStyle = mix('#93a7d8', meta.tint, 0.22);
        ctx.fillRect(sx + 2, sy + 2, TILE - 4, 11);
        ctx.fillStyle = 'rgba(8,10,24,0.55)';
        ctx.fillRect(sx, sy + TILE - 7, TILE, 7);
        ctx.strokeStyle = 'rgba(10,13,30,0.65)';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(sx + 0.7, sy + 0.7, TILE - 1.4, TILE - 1.4);
        if (h > 0.78) { // moss creeping over the stone
          ctx.fillStyle = 'rgba(96,168,110,0.5)';
          ctx.beginPath();
          ctx.ellipse(sx + 10 + h * 22, sy + 9, 7, 3.6, 0.4, 0, Math.PI * 2);
          ctx.fill();
        }
        if (h < 0.16) { // a crack
          ctx.strokeStyle = 'rgba(12,15,34,0.7)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(sx + 8 + h * 60, sy + 14);
          ctx.lineTo(sx + 16 + h * 60, sy + 26);
          ctx.lineTo(sx + 12 + h * 60, sy + 38);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = (tx + ty) % 2 === 0 ? '#333f6e' : '#2d3863';
        ctx.fillRect(sx, sy, TILE, TILE);
        ctx.strokeStyle = 'rgba(10,13,30,0.5)';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx + 0.5, sy + 0.5, TILE - 1, TILE - 1);
        if (h > 0.55) { // flagstone speckle
          ctx.fillStyle = 'rgba(170,188,235,0.20)';
          ctx.beginPath();
          ctx.arc(sx + 8 + h * 30, sy + 10 + tileHash(ty, tx, 3) * 26, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (bright < 1) {
        ctx.fillStyle = `rgba(4,6,16,${(1 - bright) * 0.80})`;
        ctx.fillRect(sx, sy, TILE, TILE);
      }
    }
  }

  const toScreen = (tx, ty) => ({ x: VIEW.x + tx * TILE + TILE / 2 - camX, y: VIEW.y + ty * TILE + TILE / 2 - camY });
  const seen = (tx, ty) => Math.hypot(tx - player.x, ty - player.y) <= fog + 0.6;

  // The golden gate.
  if (seen(level.gate.x, level.gate.y)) {
    const g = toScreen(level.gate.x, level.gate.y);
    drawGate(ctx, g.x, g.y, state);
  }
  // Lost flames on their stone cups.
  level.flames.forEach((flame, i) => {
    if (flame.taken || !seen(flame.x, flame.y)) return;
    const p = toScreen(flame.x, flame.y);
    ctx.fillStyle = '#39466e';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 15, 13, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    drawFlameIcon(ctx, p.x, p.y - 2, 1.05, true, state.clock, i * 2.1);
  });
  // Gloom wisps.
  for (const wisp of state.wisps) {
    if (!seen(wisp.x, wisp.y)) continue;
    const p = toScreen(wisp.x, wisp.y);
    drawWisp(ctx, p.x, p.y, state.clock, wisp.phase);
  }
  // Click-to-walk path dots.
  if (state.path && state.path.length > 0) {
    ctx.fillStyle = 'rgba(255,215,106,0.75)';
    for (const step of state.path) {
      const p = toScreen(step.x, step.y);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Particles and floating labels.
  for (const particle of state.particles) {
    const p = toScreen(particle.x, particle.y);
    ctx.globalAlpha = clamp(particle.life, 0, 1);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, particle.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  drawKeeper(ctx, state, toScreen(player.x, player.y));

  for (const floater of state.floaters) {
    const p = toScreen(floater.x, floater.y);
    ctx.globalAlpha = clamp(floater.life, 0, 1);
    text(ctx, floater.text, p.x, p.y - (1 - floater.life) * 34, { size: 17, align: 'center', color: floater.color, weight: 800 });
  }
  ctx.globalAlpha = 1;

  // Lantern light: a warm pool around the keeper, darkness beyond.
  const pp = toScreen(player.x, player.y);
  const radius = fog * TILE * 1.12;
  const light = ctx.createRadialGradient(pp.x, pp.y, radius * 0.12, pp.x, pp.y, radius);
  light.addColorStop(0, 'rgba(255,186,92,0.10)');
  light.addColorStop(0.55, 'rgba(255,160,70,0.015)');
  light.addColorStop(1, 'rgba(3,5,14,0.16)');
  ctx.fillStyle = light;
  ctx.fillRect(VIEW.x, VIEW.y, VIEW.width, VIEW.height);
  if (state.dimFlash > 0) {
    ctx.fillStyle = `rgba(70,40,130,${state.dimFlash * 0.35})`;
    ctx.fillRect(VIEW.x, VIEW.y, VIEW.width, VIEW.height);
  }
  ctx.restore();

  roundRect(ctx, VIEW.x, VIEW.y, VIEW.width, VIEW.height, 14);
  ctx.strokeStyle = 'rgba(148,170,226,0.4)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function drawGate(ctx, x, y, state) {
  const open = state.gateOpen;
  ctx.save();
  ctx.translate(x, y);
  if (open) {
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 62);
    glow.addColorStop(0, 'rgba(255,215,106,0.65)');
    glow.addColorStop(1, 'rgba(255,180,60,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 62, 0, Math.PI * 2);
    ctx.fill();
  }
  // Stone arch.
  ctx.fillStyle = '#55639a';
  ctx.beginPath();
  ctx.moveTo(-21, 21);
  ctx.lineTo(-21, -6);
  ctx.quadraticCurveTo(-21, -24, 0, -24);
  ctx.quadraticCurveTo(21, -24, 21, -6);
  ctx.lineTo(21, 21);
  ctx.lineTo(14, 21);
  ctx.lineTo(14, -5);
  ctx.quadraticCurveTo(14, -17, 0, -17);
  ctx.quadraticCurveTo(-14, -17, -14, -5);
  ctx.lineTo(-14, 21);
  ctx.closePath();
  ctx.fill();
  // Doors: shut and chained, or swung wide with light pouring through.
  if (open) {
    const grad = ctx.createLinearGradient(0, -18, 0, 21);
    grad.addColorStop(0, '#fff3c4');
    grad.addColorStop(1, '#ffb454');
    ctx.fillStyle = grad;
    ctx.fillRect(-13, -16, 26, 37);
    ctx.fillStyle = '#8a5a1d';
    ctx.fillRect(-21, -14, 7, 35);
    ctx.fillRect(14, -14, 7, 35);
  } else {
    ctx.fillStyle = '#6e4f22';
    ctx.fillRect(-13, -16, 12.5, 37);
    ctx.fillRect(0.5, -16, 12.5, 37);
    ctx.strokeStyle = '#caa14f';
    ctx.lineWidth = 2;
    ctx.strokeRect(-13, -16, 26, 37);
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(0, 21);
    ctx.stroke();
    // Chain and padlock: the flames are the key.
    ctx.strokeStyle = '#d7deef';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-13, -2);
    ctx.quadraticCurveTo(0, 6, 13, -2);
    ctx.stroke();
    ctx.fillStyle = '#e8ecf8';
    roundRect(ctx, -6, 2, 12, 11, 2.5);
    ctx.fill();
    ctx.strokeStyle = '#e8ecf8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 2, 4.6, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#2a1602';
    ctx.beginPath();
    ctx.arc(0, 7.5, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Gold-trimmed arch frame over the doors, so the gate reads as a gate, not a doorway.
  ctx.strokeStyle = '#caa14f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-17.5, 21);
  ctx.lineTo(-17.5, -6);
  ctx.quadraticCurveTo(-17.5, -20.5, 0, -20.5);
  ctx.quadraticCurveTo(17.5, -20.5, 17.5, -6);
  ctx.lineTo(17.5, 21);
  ctx.stroke();
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath();
  ctx.arc(0, -20.5, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawWisp(ctx, x, y, clock, phase) {
  const bob = Math.sin(clock * 2.6 + phase) * 3.5;
  ctx.save();
  ctx.translate(x, y + bob);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 40);
  glow.addColorStop(0, 'rgba(150,110,255,0.40)');
  glow.addColorStop(1, 'rgba(90,60,200,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 40, 0, Math.PI * 2);
  ctx.fill();
  // Smoky body with a trailing tail.
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.bezierCurveTo(13, -14, 16, -2, 11, 7);
  ctx.bezierCurveTo(8, 13, 4, 10, 2, 17);
  ctx.bezierCurveTo(0, 11, -4, 15, -6, 9);
  ctx.bezierCurveTo(-13, 4, -15, -8, -8, -14);
  ctx.bezierCurveTo(-5, -16.5, -2, -16.5, 0, -16);
  ctx.fillStyle = 'rgba(46,32,86,0.94)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(178,150,255,0.65)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Pale eyes that track nothing in particular.
  const look = Math.sin(clock * 1.7 + phase) * 2.2;
  ctx.fillStyle = '#d9ccff';
  ctx.beginPath();
  ctx.ellipse(-5 + look, -4, 2.6, 3.6, 0, 0, Math.PI * 2);
  ctx.ellipse(5 + look, -4, 2.6, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawKeeper(ctx, state, p) {
  const { player } = state;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(1.18, 1.18);
  ctx.translate(-p.x, -p.y);
  const bob = player.moving ? Math.abs(Math.sin(state.clock * 11)) * 2.4 : Math.sin(state.clock * 2.2) * 0.8;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.ellipse(0, 17, 15, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(0, -bob);
  // Cloak.
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.bezierCurveTo(12, -15, 15, 2, 14, 16);
  ctx.quadraticCurveTo(7, 19, 0, 17.5);
  ctx.quadraticCurveTo(-7, 19, -14, 16);
  ctx.bezierCurveTo(-15, 2, -12, -15, 0, -17);
  const cloak = ctx.createLinearGradient(0, -17, 0, 18);
  cloak.addColorStop(0, '#2e7f86');
  cloak.addColorStop(1, '#1c4d5c');
  ctx.fillStyle = cloak;
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,230,225,0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Hood and face.
  ctx.beginPath();
  ctx.arc(0, -11, 9.5, 0, Math.PI * 2);
  ctx.fillStyle = '#256a72';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -9.5, 6.4, 0, Math.PI * 2);
  ctx.fillStyle = '#f2c79b';
  ctx.fill();
  const lookX = Math.cos(player.facing) * 1.8;
  const lookY = Math.sin(player.facing) * 1.2;
  ctx.fillStyle = '#26304d';
  ctx.beginPath();
  ctx.arc(-2.4 + lookX, -9.5 + lookY, 1.15, 0, Math.PI * 2);
  ctx.arc(2.4 + lookX, -9.5 + lookY, 1.15, 0, Math.PI * 2);
  ctx.fill();
  // Scarf in the level accent.
  ctx.fillStyle = LEVELS[state.levelIdx].accent;
  roundRect(ctx, -7, -4.5, 14, 4.6, 2.3);
  ctx.fill();
  // The lantern, held out toward the facing side.
  const lx = Math.cos(player.facing) * 17;
  const ly = 4 + Math.sin(player.facing) * 6 + Math.sin(state.clock * 3.1) * 1.4;
  const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 34);
  glow.addColorStop(0, 'rgba(255,205,110,0.75)');
  glow.addColorStop(1, 'rgba(255,160,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(lx, ly, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3a2c14';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(lx * 0.45, 0);
  ctx.lineTo(lx, ly - 9);
  ctx.stroke();
  ctx.fillStyle = '#4a3517';
  roundRect(ctx, lx - 6, ly - 9, 12, 4, 1.6);
  ctx.fill();
  roundRect(ctx, lx - 6, ly + 6, 12, 4, 1.6);
  ctx.fill();
  ctx.fillStyle = '#ffd76a';
  roundRect(ctx, lx - 4.6, ly - 5.5, 9.2, 12, 2.5);
  ctx.fill();
  drawFlameIcon(ctx, lx, ly + 1.5, 0.34, true, state.clock, 1.3);
  ctx.restore();
  ctx.restore();
}

function drawPanel(ctx, state) {
  const { level } = state;
  panelBox(ctx, PANEL.x, PANEL.y, PANEL.width, PANEL.height);
  text(ctx, 'KEEPER\u2019S MAP', PANEL.x + 20, PANEL.y + 28, { size: 14, color: DIM, weight: 800 });
  const exploredCount = state.explored.reduce((a, b) => a + b, 0);
  const pct = Math.round((exploredCount / (level.width * level.height)) * 100);
  text(ctx, `${pct}% charted`, PANEL.x + PANEL.width - 20, PANEL.y + 28, { size: 14, color: DIM, align: 'right', weight: 700 });

  // Minimap: only what the lantern has seen, filling in as you walk.
  const mapX = PANEL.x + 18;
  const mapY = PANEL.y + 48;
  const mapW = PANEL.width - 36;
  const mapH = 238;
  roundRect(ctx, mapX - 4, mapY - 4, mapW + 8, mapH + 8, 10);
  ctx.fillStyle = '#080c1a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148,170,226,0.3)';
  ctx.stroke();
  const cell = Math.min(mapW / level.width, mapH / level.height);
  const ox = mapX + (mapW - cell * level.width) / 2;
  const oy = mapY + (mapH - cell * level.height) / 2;
  for (let ty = 0; ty < level.height; ty += 1) {
    for (let tx = 0; tx < level.width; tx += 1) {
      if (state.explored[tx + ty * level.width] !== 1) continue;
      ctx.fillStyle = level.grid[tx + ty * level.width] === WALL ? '#4a5a94' : '#232f57';
      ctx.fillRect(ox + tx * cell, oy + ty * cell, Math.ceil(cell), Math.ceil(cell));
    }
  }
  const dot = (tx, ty, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (tx + 0.5) * cell, oy + (ty + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  if (state.explored[level.gate.x + level.gate.y * level.width] === 1) {
    ctx.fillStyle = GOLD;
    ctx.fillRect(ox + level.gate.x * cell - 1, oy + level.gate.y * cell - 1, cell + 2, cell + 2);
  }
  for (const flame of level.flames) {
    if (!flame.taken && state.explored[flame.x + flame.y * level.width] === 1) dot(flame.x, flame.y, FLAME, Math.max(3, cell * 0.42));
  }
  for (const wisp of state.wisps) {
    const wx = Math.round(wisp.x);
    const wy = Math.round(wisp.y);
    if (state.explored[wx + wy * level.width] === 1) dot(wx, wy, '#b296ff', Math.max(2.6, cell * 0.36));
  }
  dot(state.player.x, state.player.y, '#ffffff', Math.max(3.4, cell * 0.48));
  ctx.strokeStyle = FLAME;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(ox + (state.player.x + 0.5) * cell, oy + (state.player.y + 0.5) * cell, Math.max(5.4, cell * 0.72), 0, Math.PI * 2);
  ctx.stroke();

  // Compass to the nearest lost flame, or to the gate once it stands open.
  const cx = PANEL.x + 86;
  const cy = PANEL.y + 392;
  text(ctx, 'COMPASS', PANEL.x + 20, PANEL.y + 318, { size: 14, color: DIM, weight: 800 });
  ctx.beginPath();
  ctx.arc(cx, cy, 52, 0, Math.PI * 2);
  ctx.fillStyle = '#101830';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,215,106,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4;
    ctx.strokeStyle = 'rgba(154,167,199,0.6)';
    ctx.lineWidth = i % 2 === 0 ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 43, cy + Math.sin(a) * 43);
    ctx.lineTo(cx + Math.cos(a) * 49, cy + Math.sin(a) * 49);
    ctx.stroke();
  }
  text(ctx, 'N', cx, cy - 36, { size: 13, align: 'center', color: DIM, weight: 800 });
  const angle = state.compass.angle;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(38, 0);
  ctx.lineTo(-8, -8);
  ctx.lineTo(-3, 0);
  ctx.lineTo(-8, 8);
  ctx.closePath();
  ctx.fillStyle = state.gateOpen ? GOLD : FLAME;
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  text(ctx, state.compass.label, PANEL.x + 158, cy - 16, { size: 16.5, weight: 700 });
  text(ctx, state.compass.detail, PANEL.x + 158, cy + 10, { size: 14, color: DIM, weight: 500 });

  // Ledger: flames, steps against par, time against par.
  const ly = PANEL.y + 478;
  text(ctx, 'LEDGER', PANEL.x + 20, ly, { size: 14, color: DIM, weight: 800 });
  for (let i = 0; i < 3; i += 1) {
    drawFlameIcon(ctx, PANEL.x + 44 + i * 44, ly + 36, 0.85, i < state.flamesTaken, state.clock, i * 1.7);
  }
  text(ctx, state.gateOpen ? 'The gate stands open!' : `${3 - state.flamesTaken} lost flame${3 - state.flamesTaken === 1 ? '' : 's'} to find`, PANEL.x + 178, ly + 36, { size: 15, color: state.gateOpen ? GOLD : INK, weight: 700 });
  const bar = (y, label, value, par, format) => {
    text(ctx, label, PANEL.x + 20, y, { size: 14.5, color: DIM, weight: 700 });
    text(ctx, `${format(value)}  /  par ${format(par)}`, PANEL.x + PANEL.width - 20, y, { size: 14.5, align: 'right', weight: 700, color: value <= par ? '#8fe3b0' : '#ff9d7a' });
    roundRect(ctx, PANEL.x + 20, y + 13, PANEL.width - 40, 9, 4.5);
    ctx.fillStyle = 'rgba(90,110,180,0.3)';
    ctx.fill();
    const frac = clamp(value / Math.max(1, par * 1.4), 0, 1);
    roundRect(ctx, PANEL.x + 20, y + 13, (PANEL.width - 40) * frac, 9, 4.5);
    ctx.fillStyle = value <= par ? '#57c98a' : '#e8852f';
    ctx.fill();
    const parX = PANEL.x + 20 + (PANEL.width - 40) * (1 / 1.4);
    ctx.fillStyle = INK;
    ctx.fillRect(parX - 1, y + 10, 2, 15);
  };
  bar(ly + 72, 'Steps', state.steps, state.parSteps, (v) => String(Math.round(v)));
  bar(ly + 108, 'Time', state.levelTime, state.parTime, formatTime);
}

function drawHud(ctx, state) {
  panelBox(ctx, HUD.x, HUD.y, HUD.width, HUD.height);
  drawFlameIcon(ctx, HUD.x + 34, HUD.y + 33, 0.8, true, state.clock, 0.4);
  text(ctx, 'LANTERN MAZE', HUD.x + 58, HUD.y + 33, { size: 21, weight: 800, font: 'Georgia, serif' });
  const meta = LEVELS[state.levelIdx];
  text(ctx, `Depth ${state.levelIdx + 1} of 5 · ${meta.name}`, HUD.x + 262, HUD.y + 33, { size: 16.5, color: meta.accent, weight: 700 });
  text(ctx, `⏱ ${formatTime(state.totalTime)}`, HUD.x + 560, HUD.y + 33, { size: 17, weight: 700 });
  text(ctx, `👣 ${state.totalSteps} steps`, HUD.x + 664, HUD.y + 33, { size: 17, weight: 700 });
}

function overlayShade(ctx, alpha = 0.62) {
  ctx.fillStyle = `rgba(5,8,20,${alpha})`;
  ctx.fillRect(0, 0, STAGE.width, STAGE.height);
}

function drawTitle(ctx, state) {
  overlayShade(ctx, 0.55);
  panelBox(ctx, 300, 92, 680, 556, 'rgba(10,15,34,0.94)');
  drawFlameIcon(ctx, 640, 168, 1.7, true, state.clock, 0.2);
  text(ctx, 'LANTERN MAZE', 640, 238, { size: 58, align: 'center', weight: 800, font: 'Georgia, serif', color: GOLD });
  text(ctx, 'Five dark mazes. Three lost flames in each. One golden gate.', 640, 282, { size: 18, align: 'center', color: INK, weight: 600 });
  text(ctx, 'Carry your lantern through the fog, chart the map as you walk,', 640, 316, { size: 15.5, align: 'center', color: DIM, weight: 500 });
  text(ctx, 'and mind the gloom wisps — their touch dims your flame (+5s).', 640, 340, { size: 15.5, align: 'center', color: DIM, weight: 500 });
  text(ctx, 'WASD / arrows to walk · click a corridor to pathfind · Shift to hurry', 640, 376, { size: 14.5, align: 'center', color: DIM, weight: 600 });
  text(ctx, 'Choose your darkness', 640, 406, { size: 14, align: 'center', color: DIM, weight: 800 });
}

function drawClear(ctx, state) {
  overlayShade(ctx, 0.58);
  panelBox(ctx, 390, 170, 500, 410, 'rgba(10,15,34,0.95)');
  const meta = LEVELS[state.levelIdx];
  drawFlameIcon(ctx, 640, 232, 1.25, true, state.clock, 0.8);
  text(ctx, `${meta.name} — lit!`, 640, 292, { size: 33, align: 'center', weight: 800, font: 'Georgia, serif', color: GOLD });
  const r = state.lastResult;
  if (r) {
    text(ctx, `Time  ${formatTime(r.time)}   (par ${formatTime(r.parTime)})`, 640, 348, { size: 19, align: 'center' });
    text(ctx, `Steps  ${r.steps}   (par ${r.parSteps})`, 640, 384, { size: 19, align: 'center' });
    text(ctx, r.time <= r.parTime && r.steps <= r.parSteps ? 'Under par on both counts. The dark approves.' : 'The next depth is darker still.', 640, 430, { size: 15.5, align: 'center', color: DIM, weight: 500 });
  }
}

function drawWin(ctx, state) {
  overlayShade(ctx, 0.6);
  panelBox(ctx, 360, 92, 560, 556, 'rgba(10,15,34,0.95)');
  drawFlameIcon(ctx, 640, 152, 1.45, true, state.clock, 0.5);
  text(ctx, 'THE DARK IS LIT', 640, 214, { size: 42, align: 'center', weight: 800, font: 'Georgia, serif', color: GOLD });
  text(ctx, `All five depths charted on ${DIFFICULTIES[state.difficulty].label}.`, 640, 252, { size: 16, align: 'center', color: DIM, weight: 500 });
  // Grade medallion.
  ctx.beginPath();
  ctx.arc(640, 330, 44, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,180,84,0.18)';
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, state.grade || 'A', 640, 332, { size: 52, align: 'center', weight: 800, font: 'Georgia, serif', color: GOLD });
  text(ctx, `Total time  ${formatTime(state.totalTime)}   (par ${formatTime(state.totalParTime)})`, 640, 400, { size: 19, align: 'center' });
  text(ctx, `Total steps  ${state.totalSteps}   (par ${state.totalParSteps})`, 640, 430, { size: 19, align: 'center' });
  state.levelResults.forEach((r, i) => {
    text(ctx, `${i + 1}. ${LEVELS[i].name} — ${formatTime(r.time)} · ${r.steps} steps`, 640, 464 + i * 19, { size: 14, align: 'center', color: DIM, weight: 500 });
  });
}

function drawPauseHelp(ctx, state) {
  if (state.help) {
    overlayShade(ctx, 0.66);
    panelBox(ctx, 360, 130, 560, 470, 'rgba(10,15,34,0.96)');
    text(ctx, 'How to keep the light', 640, 182, { size: 30, align: 'center', weight: 800, font: 'Georgia, serif', color: GOLD });
    const lines = [
      ['Walk', 'WASD or arrow keys. Hold Shift to hurry.'],
      ['Pathfind', 'Click any corridor you can see and the keeper'],
      ['', 'walks the shortest way there. Keys take over.'],
      ['Lost flames', 'Gather all 3 in a maze to unchain the golden gate.'],
      ['Compass', 'The needle points to the nearest flame, then the gate.'],
      ['Map', 'The keeper\u2019s map fills in wherever your light has been.'],
      ['Gloom wisps', 'Their touch dims your lantern and costs +5 seconds.'],
      ['Par', 'Beat the par time and steps for a better grade.'],
      ['Keys', 'P pause · R restart depth · M sound · H help'],
    ];
    lines.forEach(([head, body], i) => {
      text(ctx, head, 420, 232 + i * 34, { size: 16, color: FLAME, weight: 800 });
      text(ctx, body, 560, 232 + i * 34, { size: 15.5, color: INK, weight: 500 });
    });
  } else if (state.paused) {
    overlayShade(ctx, 0.55);
    panelBox(ctx, 440, 240, 400, 260, 'rgba(10,15,34,0.95)');
    text(ctx, 'Paused', 640, 312, { size: 38, align: 'center', weight: 800, font: 'Georgia, serif', color: GOLD });
    text(ctx, 'The lantern waits, patiently.', 640, 356, { size: 15.5, align: 'center', color: DIM, weight: 500 });
  }
}

export function draw(ctx, state) {
  layoutButtons(state);
  const bg = ctx.createLinearGradient(0, 0, 0, STAGE.height);
  bg.addColorStop(0, '#0d1330');
  bg.addColorStop(1, '#070b1c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, STAGE.width, STAGE.height);
  // Faint stars over the whole stage.
  ctx.fillStyle = 'rgba(200,214,255,0.5)';
  for (let i = 0; i < 70; i += 1) {
    const sx = tileHash(i, 3, 11) * STAGE.width;
    const sy = tileHash(5, i, 13) * STAGE.height;
    ctx.globalAlpha = 0.12 + tileHash(i, i, 17) * 0.3;
    ctx.fillRect(sx, sy, 1.6, 1.6);
  }
  ctx.globalAlpha = 1;

  drawHud(ctx, state);
  drawMaze(ctx, state);
  drawPanel(ctx, state);

  if (state.message && state.message.t > 0) {
    const alpha = clamp(state.message.t, 0, 1);
    ctx.globalAlpha = alpha;
    panelBox(ctx, VIEW.x + VIEW.width / 2 - 320, VIEW.y + VIEW.height - 62, 640, 46, 'rgba(10,15,34,0.92)');
    text(ctx, state.message.text, VIEW.x + VIEW.width / 2, VIEW.y + VIEW.height - 38, { size: 16.5, align: 'center', color: GOLD, weight: 700 });
    ctx.globalAlpha = 1;
  }

  if (state.screen === 'title') drawTitle(ctx, state);
  else if (state.screen === 'clear') drawClear(ctx, state);
  else if (state.screen === 'win') drawWin(ctx, state);
  else drawPauseHelp(ctx, state);

  drawButtons(ctx, state);
}
