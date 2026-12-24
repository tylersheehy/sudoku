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
