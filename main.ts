// Lantern Maze — entry program (Node 22, standard library only).
//
// The game itself is the static site in game/: five fog-of-war mazes played with keyboard
// and mouse, three lost flames per depth to unchain the golden gate, a keeper's map that
// fills in as you walk, a compass, gloom wisps, and a time/steps ledger against par.
// This program hands the entry in: it copies game/ and screenshots/ beside this file into
// the output directory and writes dossier.json there with the vendored make.fun library,
// which is the summary the judge reads.
//
// Run it the way the grader does (MAKEFUN_OUTPUT_DIR stands in for /output locally):
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it by serving game/ with any static server, or just open game/index.html.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The dossier caps the scorer enforces: at most 4 screenshots of 256 KiB each, a bounded
// game tree, and a text budget for the source outline the judge compares.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyEntry(): void {
  mkdirSync(out, { recursive: true });
  cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  if (existsSync(join(here, 'screenshots'))) {
    cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  }
}

function main(): void {
  copyEntry();
  try {
    const dossier = buildDossier(out, caps);
    writeFileSync(join(out, 'dossier.json'), dossier);
    console.log(`Lantern Maze: game, screenshots and dossier.json written to ${out}`);
  } catch (err) {
    if (err instanceof DossierError) {
      // The grader keeps a run's output from the entrant, so a local run is where a
      // refusal has to be read and fixed before submitting.
      console.error(`Lantern Maze: dossier refused: ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

main();
