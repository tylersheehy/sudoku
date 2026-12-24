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

test('finishing from the number pad with the keyboard moves on to the result', async ({ open }) => {
  const page = await open('home/home.html');
  const g = await newGame(page, 'easy'), cells = openCells(g), last = cells.pop();
  for (const i of cells) {
    await cell(page, i).click();
    await page.keyboard.press('Digit' + g.solution[i]);
  }
  await cell(page, last).click();
  await page.locator(`#pad [data-d="${g.solution[last]}"]`).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#pad')).toBeHidden(); // nothing left to enter
  await expect(page.locator('#banner')).toBeFocused(); // the button that had the focus is gone
  await expect(page.locator('#board .sel, #board .peer, #board .same')).toHaveCount(0);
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

test('solving the daily puzzle on consecutive days shows a streak', async ({ open, context, photo }) => {
  await context.clock.setSystemTime(new Date('2026-12-22T12:00:00Z')); // a Tuesday, so Easy
  const home = await open('home/home.html');
  await home.evaluate(() => chrome.storage.local.set({ 'sudoku.daily-streak.v1': { day: 20261221, count: 2, best: 4 } }));
  const solve = async (level) => {
    const page = await open(`game/game.html#daily=20261222-${level}`);
    await gameReady(page);
    await page.evaluate((cells) => cells.forEach((i) => act('enter', i, S.solution[i])), openCells(await currentGame(page)));
    await expect(page.locator('#banner')).toContainText('Daily puzzle solved in');
    return page;
  };
  const other = await solve('medium'); // offered by older versions; it doesn't count
  await expect(other.locator('#banner')).not.toContainText('in a row');
  const page = await solve('easy');
  await expect(page.locator('#banner')).toContainText('3 days in a row');
  await photo(page, 'a streak');
  await expect.poll(() => stored(page, 'sudoku.daily-streak.v1')).toEqual({ day: 20261222, count: 3, best: 4 });
  await page.reload();
  await expect(page.locator('#banner')).toContainText('3 days in a row');
  await expect(page.locator('#practiceTag a')).toHaveText('Daily puzzle');
});

const prefer = (page, preferences) => page.evaluate((p) => chrome.storage.local.set({ 'sudoku.preferences.v1': p }), preferences);
const KEYS = { undo: 'z', erase: 'e', notes: 'n', hint: 'h', pause: 'p' };

test('the player can choose other keys, and the page names them', async ({ open, photo }) => {
  const page = await open('home/home.html');
  const g = await newGame(page, 'easy'), [a] = openCells(g);
  await expect(page.locator('#notesBtn')).toHaveAttribute('title', 'Notes (N)');
  await prefer(page, { keys: { ...KEYS, notes: 'u', pause: 'q', undo: 'b' } }); // as if changed in another tab
  await expect(page.locator('#notesBtn')).toHaveAttribute('title', 'Notes (U)');
  await expect(page.locator('[data-tool="undo"]')).toHaveAttribute('title', 'Undo (B)');
  await expect(page.getByRole('button', { name: 'Pause (Q)' })).toBeVisible();
  await expect(page.locator('kbd[data-key="pause"]')).toHaveText('Q');
  await expect(page.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '../settings/settings.html');
  await photo(page, 'other keys');
  await page.reload();
  await gameReady(page).catch(() => {}); // it may reopen paused
  if ((await currentGame(page)).paused) {
    await page.keyboard.press('p'); // no longer means anything
    await expect(page.locator('#veilTitle')).toHaveText('Paused');
    await page.keyboard.press('q');
  }
  await cell(page, a).click();
  await page.keyboard.press('n');
  expect((await currentGame(page)).notesMode).toBe(false);
  await page.keyboard.press('u');
  expect((await currentGame(page)).notesMode).toBe(true);
  await page.keyboard.press('Digit4');
  await page.keyboard.press('z');
  expect((await currentGame(page)).notes[a]).toBe(8);
  await page.keyboard.press('b');
  expect((await currentGame(page)).notes[a]).toBe(0);
  await page.keyboard.press('Digit4');
  await page.keyboard.press('Control+z');
  expect((await currentGame(page)).notes[a]).toBe(0);
});

test('shading, the clock and pausing in other tabs can be turned off', async ({ open, photo }) => {
  const page = await open('home/home.html');
  const g = await newGame(page, 'easy');
  await cell(page, g.puzzle.findIndex((v) => v)).click();
  await expect(page.locator('.c.peer')).not.toHaveCount(0);
  await prefer(page, { highlightLines: false, highlightSame: false, showClock: false, pauseAway: false });
  await expect(page.locator('.c.peer, .c.same')).toHaveCount(0);
  await expect(page.locator('#time')).toBeHidden();
  await photo(page, 'no shading and no clock');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const { paused, seconds } = await currentGame(page);
  expect(paused).toBe(false);
  await expect.poll(async () => (await currentGame(page)).seconds).toBeGreaterThan(seconds);
  await page.evaluate((cells) => cells.forEach((i) => act('enter', i, S.solution[i])), openCells(g));
  await expect(page.locator('#banner')).toContainText('Solved in');
  await expect(page.locator('#time')).toBeVisible();
});
