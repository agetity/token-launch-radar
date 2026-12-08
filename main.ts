// Token Radar entrypoint (Node 22, standard library only).
//
// Reads the sealed snapshot, ranks the pre-token protocols, and writes:
//   <output>/board.json        ranked board with a farm plan per row
//   <output>/dashboard/        static page (copied) plus generated data.js
//   <output>/screenshots/      copied from the repository
//   <output>/dossier.json      buildDossier from vendor/makefun-board.ts
//
// Usage: node main.ts [--input <snapshot.json>] [--output <dir>]
// Defaults match the grader: /input/snapshot.json and /output.
// MAKEFUN_OUTPUT_DIR overrides the output directory for local runs.
// Every run writes identical bytes for identical input: no clock, no random.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBoard, type Snapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));

function argValue(flag: string): string | null {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null;
}

function copyTree(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const src = join(from, entry.name);
    const dst = join(to, entry.name);
    if (entry.isDirectory()) copyTree(src, dst);
    else if (entry.isFile()) copyFileSync(src, dst);
  }
}

function main(): void {
  const inputPath = resolve(argValue('--input') ?? '/input/snapshot.json');
  const outputDir = resolve(argValue('--output') ?? process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

  const snapshot = JSON.parse(readFileSync(inputPath, 'utf8')) as Snapshot;
  const board = buildBoard(snapshot, 160);

  if (existsSync(outputDir) && statSync(outputDir).isDirectory()) {
    for (const name of ['board.json', 'dossier.json', 'dashboard', 'screenshots']) {
      rmSync(join(outputDir, name), { recursive: true, force: true });
    }
  }
  mkdirSync(outputDir, { recursive: true });

  // The board: full rows including farm steps, plus the model statement so a
  // reader can see exactly what the implied values claim and do not claim.
  const boardDoc = {
    title: 'Token Radar',
    as_of: board.stats.as_of,
    source: board.stats.source,
    model:
      'implied_value_usd = tvl_usd x peer_multiple x momentum_factor x endurance_factor x reach_factor. ' +
      'peer_multiple is the median market-cap/TVL of tokenised protocols in the same category in this snapshot, ' +
      'shrunk toward the all-category median for thin categories. Momentum uses the 7-day TVL change (max +/-25%), ' +
      'endurance rewards time tracked with no token recorded (max +30%), reach adds 2% per extra chain (max +16%). ' +
      'It is a claim about what a launch could be worth if the record stayed as it is, not a prediction of a token.',
    stats: board.stats,
    rows: board.rows,
  };
  writeFileSync(join(outputDir, 'board.json'), `${JSON.stringify(boardDoc, null, 2)}\n`);

  // The dashboard: static source copied from the repository, data generated
  // beside it. Rows are compact arrays; app.js expands them and rebuilds the
  // farm steps from the same category playbooks the board carries in full.
  copyTree(join(repoRoot, 'dashboard'), join(outputDir, 'dashboard'));
  copyTree(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'));

  const compact = board.rows.map((r) => [
    r.rank,
    r.slug,
    r.name,
    r.category,
    r.chains.join(','),
    r.tvl_usd,
    r.change_7d,
    r.age_days,
    r.watchlist ? 1 : 0,
    r.implied_value_usd,
    r.peer_multiple,
    r.peer_count,
    r.momentum_factor,
    r.endurance_factor,
    r.reach_factor,
    r.score,
    r.tier,
  ]);
  const data = { stats: board.stats, rows: compact };
  writeFileSync(join(outputDir, 'dashboard', 'data.js'), `window.RADAR=${JSON.stringify(data)};\n`);

  const dossier = buildDossier(outputDir, { text_max_bytes: 65536 });
  writeFileSync(join(outputDir, 'dossier.json'), dossier);

  console.log(
    `token-radar: ${board.rows.length} rows, watchlist ${board.stats.watchlist_covered}/${board.stats.watchlist_total}, ` +
      `top ${board.rows[0].name} $${board.rows[0].implied_value_usd.toLocaleString('en-US')}`,
  );
}

main();
