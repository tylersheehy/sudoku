/* Shared: dates for the daily puzzles. A day is a number like 20261222, and changes at midnight UTC for everyone. */
'use strict';

const dayNumber = (date) => date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
const today = () => dayNumber(new Date());
// 20261222 -> "December 22", in the player's language.
function dayName(day, options = { month: 'long', day: 'numeric' }) {
  const date = new Date(Date.UTC(Math.floor(day / 10000), Math.floor(day / 100) % 100 - 1, day % 100));
  return date.toLocaleDateString(undefined, { ...options, timeZone: 'UTC' });
}
const msToNextDay = () => 86400000 - (Date.now() % 86400000);
const dailyLink = (diff, day) => `../game/game.html#daily=${day}-${diff}`;
