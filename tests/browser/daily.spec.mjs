// The daily puzzle page, and playing a daily puzzle.
import fs from 'node:fs';
import { test, expect, newGame, currentGame, gameReady, gameLoaded, gameSaved, stored, cell, openCells, wrongDigit } from './extension.mjs';

const LEVELS = ['Easy', 'Medium', 'Hard', 'Expert', 'Evil', 'Insane'];
const WEEK = [4, 0, 0, 1, 1, 2, 3]; // level by weekday, Sunday first
const weekday = (day) => new Date(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T12:00:00Z`).getUTCDay();
const card = (page) => page.locator('#today');
async function play(page) {
  await card(page).locator('.btn').click();
  await expect(page).toHaveURL(/#daily=/);
  await gameReady(page);
  return currentGame(page);
}

test('play a daily puzzle offline from start to finish', async ({ open, context, photo }) => {
  await context.setOffline(true);
  const page = await open('home/home.html');
  const normal = await newGame(page, 'medium');
  await gameSaved(page);
  await page.locator('.home-btn[href="../home/home.html"]').click();
  await photo(page, '1 home page');
  await page.locator('a[href="../daily/daily.html"]').click();
  await expect(card(page)).toContainText('Not started');
  await expect(card(page)).toContainText('0 days in a row');
  const level = await page.locator('#level').textContent();
  await photo(page, '2 daily puzzle');
  const g = await play(page);
  await expect(page.locator('#practiceTag')).toContainText(level);
  await expect(page.locator('#newBtn')).toBeHidden();
  await photo(page, '3 playing');
  for (const i of openCells(g)) {
    await cell(page, i).click();
    await page.keyboard.press('Digit' + g.solution[i]);
  }
  await expect(page.locator('#banner')).toContainText('Daily puzzle solved in');
  await photo(page, '4 solved');
  const time = await page.locator('#time').textContent();
  await page.waitForTimeout(1500);
  await expect(page.locator('#time')).toHaveText(time); // the clock stops at the end

  await page.locator('#practiceTag a').click();
  await expect(card(page)).toContainText(`Solved in ${time} · 0 mistakes · 0 hints`);
  await expect(card(page)).toContainText('1 day in a row');
  await expect(card(page).locator('.btn')).toHaveText('View');
  await photo(page, '5 after solving');
  await page.locator('.home-btn[href="../home/home.html"]').click();
  await expect(page.locator('#scoreList')).toContainText('No solved puzzles yet');

  // The game in progress is untouched.
  await page.locator('#continue').click();
  await gameLoaded(page);
  expect((await currentGame(page)).puzzle).toEqual(normal.puzzle);
});

test('the daily clock runs while paused, hidden and closed', async ({ open }) => {
  const page = await open('daily/daily.html');
  const { startedAt } = await play(page);
  await page.keyboard.press('p');
  await expect(page.locator('#veilText')).toContainText('keeps running');
  const time = await page.locator('#time').textContent();
  await expect(page.locator('#time')).not.toHaveText(time);
  await page.keyboard.press('p');
  // Playwright can't hide a tab, so this reports it as hidden.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect((await currentGame(page)).paused).toBe(false);
  await gameSaved(page);
  await page.close();

  const again = await open('daily/daily.html');
  await expect(card(again)).toContainText('In progress');
  const g = await play(again);
  expect(g.startedAt).toBe(startedAt);
  expect(g.seconds).toBeGreaterThanOrEqual(Math.floor((Date.now() - startedAt) / 1000) - 1);
});

test('three mistakes in a daily offer only to keep playing', async ({ open }) => {
  const page = await open('daily/daily.html');
  const g = await play(page);
  for (const i of openCells(g).slice(0, 3)) {
    await cell(page, i).click();
    await page.keyboard.press('Digit' + wrongDigit(g, i));
  }
  await expect(page.locator('#veilTitle')).toHaveText('Three mistakes');
  await expect(page.locator('#veilActions button')).toHaveText(['Keep playing']);
  await page.locator('[data-act="keep"]').click();
  await expect(page.locator('#veil')).toBeHidden();
});

test('dailies match the recorded ones, and an unfinished one survives midnight', async ({ open, context, photo }) => {
  // The same puzzles the engine tests check, so every computer agrees.
  const [day, , clues] = DAILIES.find(([d, level]) => +level === WEEK[weekday(d)]);
  const noon = new Date(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T12:00:00Z`);
  await context.clock.setSystemTime(noon);
  const page = await open('daily/daily.html');
  const g = await play(page);
  expect(g.puzzle.join('')).toBe(clues);
  await gameSaved(page);

  await context.clock.setSystemTime(new Date(+noon + 86400000));
  await page.reload();
  await gameReady(page);
  expect((await currentGame(page)).puzzle).toEqual(g.puzzle);
  const list = await open('daily/daily.html');
  await expect(list.locator('.unfinished')).toContainText("isn't finished");
  await photo(list, 'an unfinished puzzle from yesterday');
  await list.locator('.unfinished a').click();
  await gameReady(list);
  expect((await currentGame(list)).puzzle).toEqual(g.puzzle);
});

test('a future daily cannot be opened early', async ({ open }) => {
  const page = await open('game/game.html#daily=20991231-easy');
  await expect(page).toHaveURL(/daily\/daily\.html$/);
  expect(await stored(page, 'sudoku.daily.v1.easy')).toBeUndefined();
});

test('the week rises from Easy on Monday to Evil on Sunday, with today marked', async ({ open, context }) => {
  await context.clock.setSystemTime(new Date('2026-12-23T21:15:00Z')); // a Wednesday
  const page = await open('daily/daily.html');
  await expect(page.locator('.week .week-level')).toHaveText([1, 2, 3, 4, 5, 6, 0].map((d) => LEVELS[WEEK[d]]));
  await expect(page.locator('.week [aria-current="date"]')).toHaveText('Wed Medium');
  await expect(page.locator('#level')).toHaveText('Medium');
  await expect(page.locator('#nextIn')).toHaveText('Next puzzle in 2 h 45 min');
  await expect(page.locator('#week li')).toHaveCount(7);
});

test("only today's own level replaces an unfinished puzzle, and the page changes at midnight", async ({ open, context, photo }) => {
  await context.clock.setSystemTime(new Date('2026-12-21T12:00:00Z')); // a Monday; Tuesday is Easy too
  const page = await open('daily/daily.html');
  await play(page);
  await gameSaved(page);
  // Version 1.1 had a puzzle for every level each day.
  const older = await open('game/game.html#daily=20261221-hard');
  await gameReady(older);
  await gameSaved(older);
  const list = await open('daily/daily.html');
  await expect(card(list)).toContainText('In progress');
  await expect(list.locator('.unfinished')).toHaveText(["Your Hard puzzle from today isn't finished. Finish it"]);

  await context.clock.setSystemTime(new Date('2026-12-22T12:00:00Z'));
  await expect(card(list)).toContainText('Not started', { timeout: 15_000 });
  await expect(list.locator('.unfinished')).toHaveText([
    "Your Easy puzzle from December 21 isn't finished. Starting today's replaces it. Finish it",
    "Your Hard puzzle from December 21 isn't finished. Finish it",
  ]);
  await photo(list, 'two unfinished puzzles');
});

test('the streak shows while it is alive', async ({ open, context }) => {
  await context.clock.setSystemTime(new Date('2026-12-23T12:00:00Z'));
  const page = await open('daily/daily.html');
  const save = (streak) => page.evaluate((s) => chrome.storage.local.set({ 'sudoku.daily-streak.v1': s }), streak);
  await expect(card(page)).toContainText('to start a streak');
  await expect(page.locator('#streakBest')).toBeHidden();
  await save({ day: 20261222, count: 4, best: 9 });
  await expect(card(page)).toContainText('4 days in a row');
  await expect(card(page)).toContainText("Solve today's puzzle to make it 5.");
  await expect(card(page)).toContainText('Best: 9 days');
  await save({ day: 20261223, count: 5, best: 9 });
  await expect(card(page)).toContainText('Come back tomorrow to make it 6.');
  await save({ day: 20261221, count: 4, best: 9 });
  await expect(card(page)).toContainText('0 days in a row');
  await expect(card(page)).toContainText('Best: 9 days');
});

const DAILIES = fs.readFileSync(new URL('../fixtures/dailies.txt', import.meta.url), 'utf8').trim().split('\n').map((l) => l.split(' '));
