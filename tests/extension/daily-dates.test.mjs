// The day's level, the week and the streak (shared/daily-dates.js, backed by shared/wasm/sudoku.wasm).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadEngine } from './load-engine.mjs';

const { m, base } = await loadEngine();
const read = (file) => fs.readFileSync(new URL('../../shared/' + file, import.meta.url), 'utf8');
globalThis._testRulesWasm = m;
globalThis._testRulesBuf = base;
const { dailyLevel, weekOf, streakNow, addToStreak, dayBefore } = vm.runInThisContext(
  `(() => { ${read('rules-wasm.js')}\n${read('levels.js')}\n${read('daily-dates.js')}\nreturn { dailyLevel, weekOf, streakNow, addToStreak, dayBefore }; })()`,
);
delete globalThis._testRulesWasm;
delete globalThis._testRulesBuf;

test('levels rise from Monday to Sunday', () => {
  const week = [20261221, 20261222, 20261223, 20261224, 20261225, 20261226, 20261227];
  for (const day of week) assert.deepEqual(weekOf(day), week);
  assert.deepEqual(week.map(dailyLevel), ['easy', 'easy', 'medium', 'medium', 'hard', 'expert', 'evil']);
  assert.deepEqual(weekOf(20270101), [20261228, 20261229, 20261230, 20261231, 20270101, 20270102, 20270103]);
});

test('the day before crosses months, years and leap days', () => {
  assert.equal(dayBefore(20270101), 20261231);
  assert.equal(dayBefore(20280301), 20280229);
  assert.equal(dayBefore(20270301), 20270228);
});

test('a streak grows by one a day, and lasts until a whole day is missed', () => {
  let s = addToStreak(null, 20261230);
  assert.deepEqual(s, { day: 20261230, count: 1, best: 1 });
  s = addToStreak(addToStreak(s, 20261231), 20270101);
  assert.deepEqual(s, { day: 20270101, count: 3, best: 3 });
  assert.equal(streakNow(s, 20270101), 3);
  assert.equal(streakNow(s, 20270102), 3);
  assert.equal(streakNow(s, 20270103), 0);
  assert.deepEqual(addToStreak(s, 20270103), { day: 20270103, count: 1, best: 3 });
  assert.equal(streakNow(null, 20270103), 0);
});

test('the same day, or an older puzzle finished late, changes nothing', () => {
  const s = { day: 20261223, count: 4, best: 6 };
  assert.equal(addToStreak(s, 20261223), s);
  assert.equal(addToStreak(s, 20261220), s);
});
