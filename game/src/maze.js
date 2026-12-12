// Maze carving and pathfinding for Lantern Maze.
//
// A level is a grid of tiles: 1 is stone wall, 0 is open floor. The carver walks the odd
// lattice with a recursive backtracker, then knocks a few extra walls through so the maze
// has loops — a pure tree maze forces tedious backtracking, loops reward route-finding.
// Placement (gate, lost flames, wisps) is driven by breadth-first distances from the start,
// so the goal is always deep in the maze and the flames are spread across its far corners.

import { makeRng } from './rng.js';

export const WALL = 1;
export const FLOOR = 0;

const DIRS = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

export function key(x, y) {
  return `${x},${y}`;
}

/** Breadth-first distances over floor tiles from (sx, sy); -1 where unreachable. */
export function distances(grid, width, height, sx, sy) {
  const dist = new Int32Array(width * height).fill(-1);
  const queue = [sx + sy * width];
  dist[sx + sy * width] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const cur = queue[head];
    const cx = cur % width;
    const cy = Math.floor(cur / width);
    for (const d of DIRS) {
      const nx = cx + d.x;
      const ny = cy + d.y;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const ni = nx + ny * width;
      if (grid[ni] === WALL || dist[ni] !== -1) continue;
      dist[ni] = dist[cur] + 1;
      queue.push(ni);
    }
  }
  return dist;
}

/** Shortest floor path from (sx, sy) to (tx, ty) as a list of tiles, start excluded. */
export function findPath(grid, width, height, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [];
  const prev = new Int32Array(width * height).fill(-2);
  const queue = [sx + sy * width];
  prev[sx + sy * width] = -1;
  for (let head = 0; head < queue.length; head += 1) {
    const cur = queue[head];
    const cx = cur % width;
    const cy = Math.floor(cur / width);
    if (cx === tx && cy === ty) break;
    for (const d of DIRS) {
      const nx = cx + d.x;
      const ny = cy + d.y;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const ni = nx + ny * width;
      if (grid[ni] === WALL || prev[ni] !== -2) continue;
      prev[ni] = cur;
      queue.push(ni);
    }
  }
  const target = tx + ty * width;
  if (prev[target] === -2) return null;
  const path = [];
  for (let cur = target; cur !== -1; cur = prev[cur]) {
    path.push({ x: cur % width, y: Math.floor(cur / width) });
  }
  path.reverse();
  path.shift();
  return path;
}

function carve(width, height, rng, loopChance) {
  const grid = new Uint8Array(width * height).fill(WALL);
  const stack = [{ x: 1, y: 1 }];
  grid[1 + width] = FLOOR;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (const d of DIRS) {
      const nx = cur.x + d.x * 2;
      const ny = cur.y + d.y * 2;
      if (nx > 0 && ny > 0 && nx < width - 1 && ny < height - 1 && grid[nx + ny * width] === WALL) {
        options.push({ nx, ny, wx: cur.x + d.x, wy: cur.y + d.y });
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const step = options[rng.int(options.length)];
    grid[step.wx + step.wy * width] = FLOOR;
    grid[step.nx + step.ny * width] = FLOOR;
    stack.push({ x: step.nx, y: step.ny });
  }
  // Knock loops through interior walls that separate two floors.
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      if (grid[x + y * width] !== WALL) continue;
      const horizontal = grid[x - 1 + y * width] === FLOOR && grid[x + 1 + y * width] === FLOOR;
      const vertical = grid[x + (y - 1) * width] === FLOOR && grid[x + (y + 1) * width] === FLOOR;
      if ((horizontal || vertical) && rng.next() < loopChance) grid[x + y * width] = FLOOR;
    }
  }
  return grid;
}

/**
 * Build one level: grid plus start, gate, flame and wisp-spawn placement, and the par
 * step count (a greedy flame tour to the gate, padded so a careful player can beat it).
 */
export function buildLevel({ width, height, seed, flameCount = 3, wispCount = 2, loopChance = 0.09 }) {
  const rng = makeRng(seed);
  const grid = carve(width, height, rng, loopChance);
  const start = { x: 1, y: 1 };
  const fromStart = distances(grid, width, height, start.x, start.y);

  const floors = [];
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const d = fromStart[x + y * width];
      if (grid[x + y * width] === FLOOR && d > 0) floors.push({ x, y, d });
    }
  }
  floors.sort((a, b) => b.d - a.d);
  const gate = { x: floors[0].x, y: floors[0].y };

  // Flames: greedy maximin over the farther half of the maze, kept apart from each other,
  // from the gate and from the start so the tour crosses the whole map.
  const candidates = floors.filter((f) => f.d >= floors[0].d * 0.42);
  const flames = [];
  const anchors = [start, gate];
  while (flames.length < flameCount && candidates.length > 0) {
    let best = null;
    let bestScore = -1;
    for (const c of candidates) {
      if (anchors.some((a) => a.x === c.x && a.y === c.y)) continue;
      let nearest = Infinity;
      for (const a of anchors) nearest = Math.min(nearest, Math.abs(a.x - c.x) + Math.abs(a.y - c.y));
      const score = nearest * 2 + c.d * 0.35 + rng.next() * 3;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (!best) break;
    flames.push({ x: best.x, y: best.y, taken: false });
    anchors.push(best);
  }

  // Wisps spawn mid-maze: far enough not to ambush the first steps, close enough to matter.
  const wispSpawns = [];
  const mid = floors.filter((f) => f.d > floors[0].d * 0.3 && f.d < floors[0].d * 0.8);
  for (let i = 0; i < wispCount && mid.length > 0; i += 1) {
    const spot = mid[rng.int(mid.length)];
    wispSpawns.push({ x: spot.x, y: spot.y });
  }

  // Par: greedy nearest-flame tour ending at the gate, by true shortest paths.
  let parSteps = 0;
  let at = start;
  const remaining = flames.slice();
  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestLen = Infinity;
    remaining.forEach((f, i) => {
      const p = findPath(grid, width, height, at.x, at.y, f.x, f.y);
      const len = p ? p.length : Infinity;
      if (len < bestLen) {
        bestLen = len;
        bestIdx = i;
      }
    });
    parSteps += bestLen;
    at = remaining.splice(bestIdx, 1)[0];
  }
  const gatePath = findPath(grid, width, height, at.x, at.y, gate.x, gate.y);
  parSteps += gatePath ? gatePath.length : 0;
  parSteps = Math.round(parSteps * 1.18);

  return { grid, width, height, start, gate, flames, wispSpawns, parSteps, rng };
}
