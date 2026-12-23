// Playing the game in the real extension.
import { test, expect, newGame, savedGame, cell, openCells, wrongDigit } from './extension.mjs';

test('play a whole game, then see it in the scores and statistics', async ({ open, photo }) => {
  const page = await open('home/home.html');
  await photo(page, '1 home page');
  const g = await newGame(page, 'easy');
  await photo(page, '2 new game');
  for (const i of openCells(g)) {
    await cell(page, i).click();
    await page.keyboard.press('Digit' + g.solution[i]);
  }
  await expect(page.locator('#banner')).toContainText('Solved in');
  await expect(page.locator('#score')).toHaveText(String(openCells(g).length * 10));
  await photo(page, '3 solved');

  await page.locator('#homeLink').click();
  await expect(page.locator('#scoreList li')).toHaveCount(1);
  await expect(page.locator('#scoreList')).toContainText('Easy');
  await expect(page.locator('#continue')).toBeHidden();
  await photo(page, '4 home page with a score');
  await page.locator('a[href="../stats/stats.html"]').click();
  await expect(page.locator('#tiles')).toContainText('100%');
  await photo(page, '5 statistics');
});

test('every level starts a game', async ({ open, photo }) => {
  for (const level of ['easy', 'medium', 'hard', 'expert', 'evil', 'insane']) {
    const page = await open('home/home.html');
    const g = await newGame(page, level);
    expect(g.diff).toBe(level);
    await expect(page.locator(`#seg [data-d="${level}"]`)).toHaveAttribute('aria-checked', 'true');
    if (level === 'insane') await photo(page, 'an Insane puzzle');
    await page.close();
  }
});

test('a game survives closing and reopening the page', async ({ open, photo }) => {
  const page = await open('home/home.html');
  const g = await newGame(page, 'medium');
  const [a, b] = openCells(g);
  await cell(page, a).click();
  await page.keyboard.press('Digit' + g.solution[a]);
  await cell(page, b).click();
  await page.keyboard.press('Shift+Digit4');
  await expect(cell(page, b).locator('i.on, i.hl')).toHaveText(['4']);
  await expect.poll(async () => (await savedGame(page)).notes[b]).toBe(8);
  await page.close();

  const home = await open('home/home.html');
  await expect(home.locator('#continue')).toContainText('Medium');
  await home.locator('#continue').click();
  const resume = home.locator('#veilActions [data-act="resume"]');
  await expect(home.locator('#board')).toBeVisible();
  if (await resume.isVisible()) await resume.click(); // games with time on the clock reopen paused
  await expect(cell(home, a).locator('.v')).toHaveText(String(g.solution[a]));
  await expect(cell(home, b).locator('i.on, i.hl')).toHaveText(['4']);
  await photo(home, 'the reopened game');
});

test('notes, erase, undo and hints', async ({ open, photo }) => {
  const page = await open('home/home.html');
  const g = await newGame(page, 'easy');
  const [a, b] = openCells(g);
  await cell(page, a).click();
  await page.locator('#notesBtn').click();
  await page.keyboard.press('Digit1');
  await page.keyboard.press('Digit2');
  await expect(cell(page, a).locator('i.on, i.hl')).toHaveText(['1', '2']);
  await page.keyboard.press('Backspace');
  await expect(cell(page, a).locator('i.on, i.hl')).toHaveCount(0);
  await page.keyboard.press('z');
  await expect(cell(page, a).locator('i.on, i.hl')).toHaveText(['1', '2']);
  await photo(page, 'notes');

  await cell(page, b).click();
  await page.keyboard.press('h');
  await expect(cell(page, b).locator('.v')).toHaveText(String(g.solution[b]));
  await expect(page.locator('#hintBadge')).toHaveText('2');
  await page.keyboard.press('z'); // a hint can't be undone
  await expect(cell(page, b).locator('.v')).toHaveText(String(g.solution[b]));
});

test('three mistakes stop the game, and the player can keep going', async ({ open, photo }) => {
  const page = await open('home/home.html');
  const g = await newGame(page, 'easy');
  for (const i of openCells(g).slice(0, 3)) {
    await cell(page, i).click();
    await page.keyboard.press('Digit' + wrongDigit(g, i));
  }
  await expect(page.locator('#veilTitle')).toHaveText('Three mistakes');
  await photo(page, 'three mistakes');
  await page.locator('[data-act="keep"]').click();
  await expect(page.locator('#veil')).toBeHidden();
  await expect(page.locator('#mist')).toHaveText('3');
});

test('pausing hides the board and stops the clock', async ({ open }) => {
  const page = await open('home/home.html');
  await newGame(page, 'easy');
  await expect(page.locator('#time')).not.toHaveText('00:00');
  await page.keyboard.press('p');
  await expect(page.locator('#veilTitle')).toHaveText('Paused');
  await expect(page.locator('#board')).toHaveClass(/hide/);
  const time = await page.locator('#time').textContent();
  await page.waitForTimeout(1500);
  await expect(page.locator('#time')).toHaveText(time);
  await page.keyboard.press('p');
  await expect(page.locator('#veil')).toBeHidden();
});
