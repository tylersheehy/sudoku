// Records what the original JavaScript solver and game rules do, so the C++ engine can be checked against them.
//   node tools/export-fixtures.mjs            write tests/fixtures/
//   node tools/export-fixtures.mjs --check    regenerate and fail if anything differs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import * as jobs from './fixtures/jobs.mjs';
import { TYPES } from './fixtures/reference.mjs';

const self = fileURLToPath(import.meta.url);
const outDir = path.resolve(path.dirname(self), '../tests/fixtures');

// [file, job, options]. Expert boards are rare, so they are split into small pieces.
function plan() {
  const list = [];
  const split = (level, total, size) => {
    for (let from = 0; from < total; from += size) list.push(['boards.txt', 'boards', { level, from, to: Math.min(total, from + size) }]);
  };
  split(0, 1000, 500); split(1, 1000, 500); split(2, 1000, 250); split(3, 200, 10); split(4, 1000, 100); split(5, 1000, 250);
  list.push(['boards.txt', 'fallbacks', { count: 25 }]);
  for (const type of TYPES) for (let index = 0; index < 3; index++) list.push(['boards.txt', 'practice', { type, index, limit: 4096 }]);
  list.push(['dailies.txt', 'dailies', { days: [20260101, 20261231, 20270228] }]);
  list.push(['dailies.txt', 'dailies', { days: [20280229, 20281231, 20300615] }]);
  list.push(['grids.txt', 'grids', { count: 300 }]);
  list.push(['games.txt', 'games', { count: 60, movesPerGame: 120 }]);
  return list;
}

if (!isMainThread) {
  parentPort.on('message', ({ id, job, options }) => parentPort.postMessage({ id, lines: jobs[job](options) }));
} else {
  const work = plan(), results = new Array(work.length);
  // Longest jobs first, and two processors left free for everything else (none on GitHub).
  const cost = ([, job, o]) => (job === 'practice' ? 3 : (job === 'boards' && o.level === 3) || job === 'dailies' ? 2 : 1);
  const queue = work.map((w, id) => id).sort((a, b) => cost(work[b]) - cost(work[a]));
  const threads = Math.max(1, Math.min(8, os.availableParallelism() - (process.env.CI ? 0 : 2)));
  await Promise.all(Array.from({ length: threads }, () => new Promise((resolve, reject) => {
    const w = new Worker(self);
    const next = () => {
      const id = queue.shift();
      if (id === undefined) { w.terminate(); resolve(); return; }
      w.postMessage({ id, job: work[id][1], options: work[id][2] });
    };
    w.on('message', ({ id, lines }) => { results[id] = lines; next(); });
    w.on('error', reject);
    next();
  })));

  const files = {};
  work.forEach(([file], id) => { (files[file] ||= []).push(...results[id]); });
  let bad = 0;
  if (!process.argv.includes('--check')) fs.mkdirSync(outDir, { recursive: true });
  for (const [file, lines] of Object.entries(files)) {
    const target = path.join(outDir, file), body = lines.join('\n') + '\n';
    if (process.argv.includes('--check')) {
      const same = fs.existsSync(target) && fs.readFileSync(target, 'utf8') === body;
      if (!same) bad++;
      console.log(`${same ? 'ok     ' : 'DIFFERS'} ${file} (${lines.length} lines)`);
    } else {
      fs.writeFileSync(target, body);
      console.log(`wrote ${file} (${lines.length} lines, ${Math.round(body.length / 1024)} KB)`);
    }
  }
  process.exitCode = bad ? 1 : 0;
}
