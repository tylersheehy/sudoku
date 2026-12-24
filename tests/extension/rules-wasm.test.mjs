// Checks the shared C++ rules exported from shared/wasm/sudoku.wasm.
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadEngine } from './load-engine.mjs';

const dec = new TextDecoder();

function readText(m, base, fn) {
  const n = fn(base, 1024);
  assert.ok(n >= 0, `expected non-negative length, got ${n}`);
  return dec.decode(m.HEAPU8.subarray(base, base + n));
}

test('WebAssembly exports shared rules for levels, dates, streaks, ranks, messages and sync', async () => {
  const { m, base } = await loadEngine();

  assert.equal(m._rules_level_total(1, 333), 500);
  assert.equal(m._rules_level_total(99, 100), -1);
  assert.equal(readText(m, base, (p, cap) => m._rules_format_time(75, p, cap)), '01:15');
  assert.equal(readText(m, base, (p, cap) => m._rules_format_time(3725, p, cap)), '1:02:05');

  assert.equal(m._rules_day_before(20270101), 20261231);
  assert.equal(m._rules_day_before(20280301), 20280229);
  assert.equal(m._rules_daily_level(20261221), 0);
  assert.equal(m._rules_daily_level(20261227), 4);
  assert.equal(m._rules_week_of(20261224, base), 7);
  const week = Array.from(new Int32Array(m.HEAPU8.buffer, base, 7));
  assert.deepEqual(week, [20261221, 20261222, 20261223, 20261224, 20261225, 20261226, 20261227]);

  assert.equal(m._rules_streak_add(20261231, 1, 1, 20270101, base), 0);
  assert.deepEqual(Array.from(new Int32Array(m.HEAPU8.buffer, base, 3)), [20270101, 2, 2]);
  assert.equal(m._rules_streak_current(20270101, 2, 20270102), 2);
  assert.equal(m._rules_streak_current(20270101, 2, 20270103), 0);

  assert.equal(m._rules_rank_of(760, base), 0);
  assert.deepEqual(Array.from(new Int32Array(m.HEAPU8.buffer, base, 4)), [2, 1, 60, 1]);
  assert.equal(readText(m, base, (p, cap) => m._rules_rank_name(760, p, cap)), 'Gold II');
  assert.equal(readText(m, base, (p, cap) => m._rules_points_to_next(760, p, cap)), '40 points to Gold III');
  assert.equal(readText(m, base, (p, cap) => m._rules_placement_progress(4, 1, 0, p, cap)), 'game 2 of 5');

  assert.equal(
    readText(m, base, (p, cap) => m._rules_hint_text(10, 4, 0, 255, p, cap)),
    'Naked single: 4 is the only digit that fits in row 2, column 2.',
  );
  assert.equal(
    readText(m, base, (p, cap) => m._rules_solved_text(2, 250, 75, 1, 3, 0, 2, 0, 1, p, cap)),
    'Solved in <b>01:15</b> with 1 mistake. Score: <b>500</b>. That is #2 on your high scores.',
  );

  // Sync decision: first time on a device takes cloud progress (flags: is_progress=2 | has_cloud=8).
  assert.equal(m._rules_choose_sync_copy(10, 0, 0, 5000, 0, 1, 1000, 0, 0), 1);
});

test('WebAssembly exports completion waves, spoiler-free share cards and challenge codes', async () => {
  const { m, base } = await loadEngine();

  // Generate a real daily puzzle through the engine so we test end-to-end WASM integration.
  const cluesPtr = base;
  const solPtr = base + 81;
  const beforePtr = base + 162;
  const hintedPtr = base + 243;
  const metaPtr = base + 324;
  const textPtr = base + 512;
  assert.ok(m._generate_daily(20261224, 0, cluesPtr, solPtr) >= 0);

  const sol = m.HEAPU8.slice(solPtr, solPtr + 81);
  m.HEAPU8.set(sol, beforePtr);
  m.HEAPU8[beforePtr] = 0; // remove cell 0
  const houses = m._rules_completed_houses(beforePtr, solPtr, solPtr);
  const digits = m._rules_completed_digits(beforePtr, solPtr, solPtr);
  assert.ok((houses & (1 << 0)) !== 0, 'row 0 completed');
  assert.ok((houses & (1 << 9)) !== 0, 'col 0 completed');
  assert.ok((houses & (1 << 18)) !== 0, 'box 0 completed');
  assert.ok((digits & (1 << (sol[0] - 1))) !== 0, 'digit completed');
  assert.equal(m._rules_completed_houses(solPtr, solPtr, solPtr), 0);

  m.HEAPU8.fill(0, hintedPtr, hintedPtr + 81);
  const dailyCard = readText(m, textPtr, (p, cap) =>
    m._rules_daily_share_card(20261224, 0, 95, 0, 0, 5, cluesPtr, hintedPtr, p, cap));
  assert.match(dailyCard, /Sudoku for Fun · Daily 2026-12-24 \(Easy\)/);
  assert.match(dailyCard, /Solved in 01:35 · No mistakes · 5-day streak/);
  assert.match(dailyCard, /🟦/);

  const rankedCard = readText(m, textPtr, (p, cap) =>
    m._rules_ranked_share_card(760, 30, 2, 180, 3, 1, 1, p, cap));
  assert.match(rankedCard, /Gold II \(\+30 pts\) · Promoted!/);
  assert.match(rankedCard, /60\/100/);

  const codeLen = m._rules_encode_challenge(0, cluesPtr, 142, textPtr, 128);
  assert.ok(codeLen > 20);
  const code = dec.decode(m.HEAPU8.subarray(textPtr, textPtr + codeLen));
  const outClues = base + 1024;
  const outSol = base + 1105;
  assert.equal(m._rules_decode_challenge(textPtr, codeLen, outClues, outSol, metaPtr), 0);
  assert.deepEqual(Array.from(m.HEAPU8.subarray(outClues, outClues + 81)), Array.from(m.HEAPU8.subarray(cluesPtr, cluesPtr + 81)));
  assert.deepEqual(Array.from(m.HEAPU8.subarray(outSol, outSol + 81)), Array.from(sol));
  assert.deepEqual(Array.from(new Int32Array(m.HEAPU8.buffer, metaPtr, 2)), [0, 142]);

  // Corrupt one byte of the code -> must fail.
  m.HEAPU8[textPtr + Math.floor(codeLen / 2)] = code.charCodeAt(Math.floor(codeLen / 2)) === 65 ? 66 : 65;
  assert.equal(m._rules_decode_challenge(textPtr, codeLen, outClues, outSol, metaPtr), -1);
});
