// The daily puzzles page, and playing a daily puzzle.
import fs from 'node:fs';
import { test, expect, newGame, currentGame, gameReady, gameLoaded, gameSaved, stored, cell, openCells, wrongDigit } from './extension.mjs';

const row = (page, level) => page.locator(`.daily[data-level="${level}"]`);
async function play(page, level) {
  await row(page, level).locator('.btn').click();
  await expect(page).toHaveURL(/#daily=/);
  await gameReady(page);
  return currentGame(page);
}

test('play a daily puzzle offline from start to finish', async ({ open, context, photo }) => {
  await context.setOffline(true);
  const page = await open('home/home.html');
  const normal = await newGame(page, 'medium');
  await gameSaved(page);
  await page.locator('.home-btn').click();
  await photo(page, '1 home page');
  await page.locator('a[href="../daily/daily.html"]').click();
  await expect(page.locator('.daily')).toHaveCount(6);
  await photo(page, '2 daily puzzles');
  const g = await play(page, 'easy');
  await expect(page.locator('#practiceTag')).toContainText('Daily puzzle: Easy');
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
  await expect(row(page, 'easy')).toContainText('Solved in');
  await expect(row(page, 'hard')).toContainText('Not started');
  await photo(page, '5 after solving');
  await page.locator('.home-btn').click();
  await expect(page.locator('#dailyInfo')).toHaveText('1 of 6 solved today.');
  await expect(page.locator('#scoreList')).toContainText('No solved puzzles yet');

  // The game in progress is untouched.
  await page.locator('#continue').click();
  await gameLoaded(page);
  expect((await currentGame(page)).puzzle).toEqual(normal.puzzle);
});

test('the daily clock runs while paused, hidden and closed', async ({ open }) => {
  const page = await open('daily/daily.html');
  const { startedAt } = await play(page, 'medium');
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
  await expect(row(again, 'medium')).toContainText('In progress');
  const g = await play(again, 'medium');
  expect(g.startedAt).toBe(startedAt);
  expect(g.seconds).toBeGreaterThanOrEqual(Math.floor((Date.now() - startedAt) / 1000) - 1);
});

test('three mistakes in a daily offer only to keep playing', async ({ open }) => {
  const page = await open('daily/daily.html');
  const g = await play(page, 'easy');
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
  const [day, , clues] = DAILIES.find(([, level]) => level === '0');
  const noon = new Date(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T12:00:00Z`);
  await context.clock.setSystemTime(noon);
  const page = await open('daily/daily.html');
  const g = await play(page, 'easy');
  expect(g.puzzle.join('')).toBe(clues);
  await gameSaved(page);

  await context.clock.setSystemTime(new Date(+noon + 86400000));
  await page.reload();
  await gameReady(page);
  expect((await currentGame(page)).puzzle).toEqual(g.puzzle);
  const list = await open('daily/daily.html');
  await expect(row(list, 'easy')).toContainText("isn't finished");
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

const DAILIES = fs.readFileSync(new URL('../fixtures/dailies.txt', import.meta.url), 'utf8').trim().split('\n').map((l) => l.split(' '));
