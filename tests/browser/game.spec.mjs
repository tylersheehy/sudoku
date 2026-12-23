// Playing the game in the real extension.
import { test, expect, newGame, currentGame, gameReady, gameSaved, stored, cell, openCells, wrongDigit } from './extension.mjs';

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
  expect((await currentGame(page)).notes[b]).toBe(8);
  await gameSaved(page);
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

test('a hint with no cell selected fills the easiest cell and names the technique', async ({ open, photo }) => {
  const page = await open('home/home.html');
  const g = await newGame(page, 'hard');
  await page.keyboard.press('h');
  await expect(page.locator('#banner')).toContainText(/Naked single|Hidden single|hardest technique/);
  const { sel, values, hinted } = await currentGame(page);
  expect(hinted[sel]).toBe(1);
  expect(values[sel]).toBe(g.solution[sel]);
  await photo(page, 'a hint that names the technique');
  await cell(page, openCells(await currentGame(page)).find((i) => i !== sel)).click();
  await page.keyboard.press('Shift+Digit1');
  await expect(page.locator('#banner')).toBeHidden();
});

test('starting two games quickly keeps only the second', async ({ open }) => {
  const page = await open('home/home.html');
  await newGame(page, 'easy');
  await page.evaluate(() => { newGame('insane'); newGame('medium'); });
  await gameReady(page);
  await page.waitForTimeout(1500); // time for a stray first game to appear
  expect((await currentGame(page)).diff).toBe('medium');
  const { levels } = await stored(page, 'pencilmark.stats.v1');
  expect(levels.medium.started).toBe(1);
  expect(levels.insane).toBeUndefined();
});

test('a damaged saved game shows a message and keeps a copy', async ({ open, photo }) => {
  const home = await open('home/home.html');
  const bad = { state: btoa('nonsense'), diff: 'hard', status: 'playing', seconds: 5 };
  await home.evaluate((g) => chrome.storage.local.set({ 'sudoku.game.v2': g }), bad);
  const page = await open('game/game.html');
  await expect(page.locator('#veilTitle')).toHaveText('Saved game not opened');
  await photo(page, 'a damaged save');
  expect(await stored(page, 'sudoku.game.v2.unreadable')).toEqual(bad);
  await page.locator('[data-act="new"]').click();
  await page.locator('#newMenu button[value="easy"]').click();
  await gameReady(page);
});

test.describe('when the engine cannot load', () => {
  test.use({ expectedErrors: [/wasm|WebAssembly|ArrayBuffer instantiation/i] });
  test('the player sees a message and keeps the saved game', async ({ open, context, photo }) => {
    const page = await open('home/home.html');
    await newGame(page, 'easy');
    await gameSaved(page);
    await page.waitForTimeout(1200); // closing the page then saves a newer time, so read the save afterwards
    await page.close();
    const home = await open('home/home.html');
    const before = await stored(home, 'sudoku.game.v2');
    await context.addInitScript(() => {
      WebAssembly.instantiate = WebAssembly.instantiateStreaming = () => Promise.reject(new Error('WebAssembly is off'));
    });
    const broken = await open('game/game.html');
    await expect(broken.locator('#veilTitle')).toHaveText('The game could not start');
    await photo(broken, 'the engine is missing');
    expect(await stored(broken, 'sudoku.game.v2')).toEqual(before);
  });
});
