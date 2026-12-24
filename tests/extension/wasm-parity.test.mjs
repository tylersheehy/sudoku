// The shipped WebAssembly engine must give the same answers as the original JavaScript (tests/fixtures) and,
// for every daily from 2026 to 2028, the same as the native engine (months.txt).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { crc32 } from 'node:zlib';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { loadEngine } from './load-engine.mjs';

const hex = (bytes) => crc32(bytes).toString(16).padStart(8, '0');
const text = (g) => g.join('');
const digits = (s) => Uint8Array.from(s, Number);

function checks({ m, base, SIZE, read, write }) {
  const STEPS = 200;
  const steps = () => {
    const n = m._rate_steps(base, base + STEPS, SIZE - STEPS);
    assert.ok(n > 0, 'rate_steps failed: ' + n);
    return read(STEPS, n);
  };
  return {
    boards(line) {
      const f = line.split(' '), seed = BigInt(f[0]);
      const hit = m._generate_puzzle(Number(seed & 0xFFFFFFFFn), Number(seed >> 32n), +f[1], +f[2], +f[3], base, base + 81, base + 162);
      const [metaHit, level, hardest, clues] = read(162, 4), grid = read(0, 81);
      assert.equal(clues, grid.filter(Boolean).length);
      assert.equal(metaHit, hit);
      // The engine doesn't report the attempt number or list of techniques; the checksum covers the latter.
      return [...f.slice(0, 5), hit, text(grid), text(read(81, 81)), level, hardest, f[10], hex(steps())].join(' ');
    },
    months(line) {
      const month = +line.slice(0, 6), parts = [];
      for (let day = month * 100 + 1; m._generate_daily(day, 0, base, base + 81) >= 0; day++) {
        for (let level = 0; level < 6; level++) {
          if (level) m._generate_daily(day, level, base, base + 81);
          parts.push(read(0, 162));
        }
      }
      return month + ' ' + hex(Buffer.concat(parts));
    },
    grids(line) {
      const f = line.split(' ');
      write(0, digits(f[0]));
      return [...f.slice(0, 4), hex(steps())].join(' ');
    },
    games(line) {
      const [level, clues, solution, moves] = line.split(' ');
      write(0, digits(clues)); write(81, digits(solution));
      assert.equal(m._game_new(base, base + 81, +level, 0, -1, 0, 0), 0);
      const ACTIONS = { e: 1, n: 2, x: 3, u: 4, h: 5, k: 6, g: 7 };
      const out = moves.split(',').map((move) => {
        const [act, cell, digit] = move.split(':');
        m._game_action(ACTIONS[act], +cell, +digit, 0);
        assert.equal(m._game_view(base, SIZE), 781);
        const v = read(0, 781), at = (k) => v.subarray(52 + 81 * k, 52 + 81 * (k + 1));
        const state = Buffer.concat([at(2), v.subarray(619), at(3), at(4), at(5), at(6), v.subarray(36, 41),
          Buffer.of(v[7], (v[5] >> 1) & 1), v.subarray(42, 44)]);
        return [act, cell, digit, hex(state)].join(':');
      });
      return [level, clues, solution, out.join(',')].join(' ');
    },
  };
}

if (!isMainThread) {
  const check = checks(await loadEngine())[workerData.kind];
  let failed = 0, first = '';
  for (const line of workerData.lines) {
    const got = check(line);
    if (got !== line && !failed++) first = `expected ${line}\n     got ${got}`;
  }
  parentPort.postMessage({ checked: workerData.lines.length, failed, first });
} else {
  // Each file is dealt out to several threads, two processors are left free (none on GitHub), and files run one after another.
  const threads = Math.max(1, Math.min(8, os.availableParallelism() - (process.env.CI ? 0 : 2)));
  for (const kind of ['games', 'grids', 'boards', 'months']) {
    test(`WebAssembly matches ${kind}.txt`, async () => {
      const lines = fs.readFileSync(new URL(`../fixtures/${kind}.txt`, import.meta.url), 'utf8').trim().split('\n');
      const parts = Array.from({ length: threads }, (_, t) => lines.filter((_, i) => i % threads === t));
      const results = await Promise.all(parts.filter((p) => p.length).map((part) => new Promise((resolve, reject) => {
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: { kind, lines: part } });
        w.on('message', resolve);
        w.on('error', reject);
      })));
      assert.equal(results.reduce((n, r) => n + r.checked, 0), lines.length);
      const bad = results.filter((r) => r.failed);
      assert.equal(bad.length, 0, bad[0]?.first);
    });
  }
}
