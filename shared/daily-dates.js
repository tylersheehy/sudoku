/* Shared: dates for the daily puzzle, and the streak of days it was solved. A day is a number like 20261222, and
   changes at midnight UTC for everyone. The date and streak math lives in rules/dates.cpp (WebAssembly). */
'use strict';

const dayNumber = (date) => rulesWasm._rules_day_number(date.getTime());
const today = () => dayNumber(new Date());
const dayDate = (day) => new Date(Date.UTC(Math.floor(day / 10000), Math.floor(day / 100) % 100 - 1, day % 100));
// 20261222 -> "December 22", in the player's language.
function dayName(day, options = { month: 'long', day: 'numeric' }) {
  return dayDate(day).toLocaleDateString(undefined, { ...options, timeZone: 'UTC' });
}
const dailyLevel = (day) => LEVEL_IDS[rulesWasm._rules_daily_level(day)];
// The seven days of the week a day is in, Monday first.
function weekOf(day) {
  rulesWasm._rules_week_of(day, rulesBuf);
  return rulesInts(7);
}
// Days in a row: { day, count, best }. A streak is alive until a whole day has gone by without a solved puzzle.
const dayBefore = (day) => rulesWasm._rules_day_before(day);
const streakNow = (streak, day = today()) => (streak ? rulesWasm._rules_streak_current(streak.day, streak.count, day) : 0);
function addToStreak(streak, day) {
  if (streak && streak.day >= day) return streak;
  rulesWasm._rules_streak_add(streak?.day || 0, streak?.count || 0, streak?.best || 0, day, rulesBuf);
  const [nextDay, count, best] = rulesInts(3);
  return { day: nextDay, count, best };
}
const msToNextDay = () => rulesWasm._rules_ms_to_next_day(Date.now());
const dailyLink = (diff, day) => `../game/game.html#daily=${day}-${diff}`;
