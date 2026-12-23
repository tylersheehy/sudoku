/* Shared: dates for the daily puzzle, and the streak of days it was solved. A day is a number like 20261222, and changes at midnight UTC for everyone. */
'use strict';

const dayNumber = (date) => date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
const today = () => dayNumber(new Date());
// 20261222 -> "December 22", in the player's language.
function dayName(day, options = { month: 'long', day: 'numeric' }) {
  return dayDate(day).toLocaleDateString(undefined, { ...options, timeZone: 'UTC' });
}
// The day's puzzle gets harder through the week, from Easy on Monday to Evil on Sunday.
const WEEK_LEVELS = ['evil', 'easy', 'easy', 'medium', 'medium', 'hard', 'expert']; // Sunday first, like getUTCDay()
const dayDate = (day) => new Date(Date.UTC(Math.floor(day / 10000), Math.floor(day / 100) % 100 - 1, day % 100));
const dailyLevel = (day) => WEEK_LEVELS[dayDate(day).getUTCDay()];
// The seven days of the week a day is in, Monday first.
function weekOf(day) {
  const monday = dayDate(day) - (dayDate(day).getUTCDay() + 6) % 7 * 86400000;
  return Array.from({ length: 7 }, (_, i) => dayNumber(new Date(monday + i * 86400000)));
}

// Days in a row: { day, count, best }. A streak is alive until a whole day has gone by without a solved puzzle.
const dayBefore = (day) => dayNumber(new Date(dayDate(day) - 86400000));
const streakNow = (streak, day = today()) => (streak?.day === day || streak?.day === dayBefore(day) ? streak.count : 0);
function addToStreak(streak, day) {
  if (streak && streak.day >= day) return streak; // counted already, or an older puzzle finished late
  const count = streakNow(streak, day) + 1;
  return { day, count, best: Math.max(streak?.best || 0, count) };
}
const msToNextDay = () => 86400000 - (Date.now() % 86400000);
const dailyLink = (diff, day) => `../game/game.html#daily=${day}-${diff}`;
