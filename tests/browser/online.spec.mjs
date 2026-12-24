// The extension against the real server from server/, with only Google faked (tests/server/test-server.cpp).
import { signIn, openAccount, closeAccount } from './computers.mjs';
import { test, expect } from './real-server.mjs';
import { newGame, currentGame, gameReady, gameLoaded, gameSaved, cell, openCells } from './extension.mjs';

async function signedIn(computer, google) {
  const c = await computer({ google });
  const page = await c.open('daily/daily.html');
  await signIn(page);
  await c.sync();
  return { ...c, page };
}
async function chooseName(page, name) {
  await openAccount(page);
  await page.getByRole('button', { name: 'Choose a name' }).click();
  await page.locator('#nameInput').fill(name);
  await page.getByRole('button', { name: 'Save name' }).click();
}
// Solves a daily a minute "ago", taking 0.6 seconds a digit, because the server refuses anything too fast.
async function solveDaily(c) {
  await c.context.addInitScript(() => { const now = Date.now; window.shift = -60000; Date.now = () => now() + window.shift; });
  const page = await c.open('daily/daily.html');
  await page.locator('#today .btn').click();
  await gameReady(page);
  await page.evaluate((cells) => cells.forEach((i) => { window.shift += 600; act('enter', i, S.solution[i]); }), openCells(await currentGame(page)));
  await expect(page.locator('#banner')).toContainText('Daily puzzle solved in');
  await gameSaved(page);
}
const result = async (c) => Object.values(await c.saved('sudoku.results.v1') || {})[0];

test('a daily result is accepted and both players see the leaderboard', async ({ computer }) => {
  const anna = await signedIn(computer, 'anna'), ben = await signedIn(computer, 'ben');
  await chooseName(anna.page, 'Anna');
  await expect(anna.page.locator('#accountText')).toContainText('name is Anna.');
  await chooseName(ben.page, 'anna');
  await expect(ben.page.locator('#nameError')).toContainText('Someone else has that name');
  await ben.page.locator('#nameInput').fill('Ben');
  await ben.page.getByRole('button', { name: 'Save name' }).click();
  await expect(ben.page.locator('#accountText')).toContainText('name is Ben.');
  await closeAccount(ben.page);
  await solveDaily(anna);
  await expect.poll(async () => { const r = await result(anna); return [r?.state, r?.reason, r?.result?.ranked]; }).toEqual(['sent', undefined, true]);
  // His page has been open since before her time arrived.
  await expect(ben.page.locator('#boardText')).toHaveText('Nobody is on the leaderboard yet.');
  await ben.page.reload();
  await expect(ben.page.locator('#boardRows tr')).toHaveCount(1);
  await expect(ben.page.locator('#boardRows')).toContainText('Anna');
  await ben.page.getByRole('button', { name: 'Report the name Anna' }).click();
  await expect(ben.page.locator('#boardText')).toContainText('Thank you');
});

test('a game, scores and the name reach a second computer, and deleting the account removes them', async ({ computer }) => {
  const one = await signedIn(computer, 'anna');
  await chooseName(one.page, 'Anna');
  await expect(one.page.locator('#accountText')).toContainText('name is Anna.');
  const a = await one.open('home/home.html');
  const g = await newGame(a, 'easy'), [first, second] = openCells(g);
  const play = async (page, i) => {
    await cell(page, i).click();
    await page.keyboard.press('Digit' + g.solution[i]);
    await gameSaved(page);
  };
  await play(a, first);
  await one.worker.evaluate(() => chrome.storage.local.set({ 'sudoku.learn.v1': { basics: true } }));
  await one.sync();

  const two = await signedIn(computer, 'anna');
  await expect(two.page.locator('#accountText')).toContainText('name is Anna.');
  expect(await two.saved('sudoku.learn.v1')).toEqual({ basics: true });
  const b = await two.open('game/game.html');
  await gameLoaded(b);
  if (await b.locator('#veil').isVisible()) await b.keyboard.press('p');
  expect((await currentGame(b)).values[first]).toBe(g.solution[first]);
  await play(b, second);
  await two.sync();
  await one.sync();
  await expect.poll(async () => (await currentGame(a)).values[second]).toBe(g.solution[second]);

  await one.page.locator('#accountActions').getByRole('button', { name: 'Delete my account' }).click();
  await one.page.locator('#deleteDialog').getByRole('button', { name: 'Delete my account' }).click();
  await expect(one.page.locator('#accountStatus')).toHaveText('Your account was deleted.');
  await two.sync();
  await expect(two.page.locator('#accountText')).toContainText('You have been signed out');
});

test('a ranked game is checked by the server and shows on the Ranked page', async ({ computer }) => {
  const c = await signedIn(computer, 'anna');
  await chooseName(c.page, 'Anna');
  await expect(c.page.locator('#accountText')).toContainText('name is Anna.');
  // Solved at 0.6 seconds a digit, finishing slightly "ahead" of the server, which allows 2 minutes.
  await c.context.addInitScript(() => { const now = Date.now; window.shift = 0; Date.now = () => now() + window.shift; });
  const page = await c.open('game/game.html#ranked=new');
  await gameReady(page);
  await expect(page).toHaveURL(/#ranked$/);
  const g = await currentGame(page);
  expect(g.diff).toBe('easy'); // everyone starts in Bronze
  await page.evaluate((cells) => cells.forEach((i) => { window.shift += 600; act('enter', i, S.solution[i]); }), openCells(g));
  await expect(page.locator('#result')).toContainText('You won');
  await expect.poll(async () => { const r = await c.saved('sudoku.ranked-result.v1'); return [r?.state, r?.reason, r?.result?.won]; }).toEqual(['sent', undefined, true]);
  const { result: earned } = await c.saved('sudoku.ranked-result.v1');
  expect(earned).toMatchObject({ before: 0, doubled: true, mistakes: 0, player: { wins: 1, losses: 0, placements_left: 4 } });
  expect(earned.change).toBe(2 * (earned.win + earned.speed + earned.clean + earned.streak));

  const ranks = await c.open('ranked/ranked.html');
  await expect(ranks.locator('#wins')).toHaveText('1');
  await expect(ranks.locator('#boardRows tr')).toHaveCount(1);
  await expect(ranks.locator('#boardRows .mine')).toContainText('Anna (you)');
  await expect(ranks.locator('#boardRows .mine')).toContainText(String(earned.player.points));
  await expect(ranks.locator('#recent li')).toHaveCount(1);
  await expect(ranks.locator('#recent')).toContainText('Won · Easy');
  // The daily puzzle has its own leaderboard.
  await expect(c.page.locator('#boardText')).toHaveText('Nobody is on the leaderboard yet.');
});

test('the first five games cost nothing and count double, and a third win in a row earns more', async ({ computer, photo }) => {
  const c = await signedIn(computer, 'anna');
  await c.context.addInitScript(() => { const now = Date.now; window.shift = 0; Date.now = () => now() + window.shift; });
  const page = await c.open('home/home.html');
  const card = page.locator('#result');
  // Loading the page again for each game puts its clock right.
  const start = async () => {
    await page.goto(new URL('../home/home.html', page.url()).href);
    await page.goto(new URL('../game/game.html#ranked=new', page.url()).href);
    await gameReady(page);
    await expect(page).toHaveURL(/#ranked$/);
    return currentGame(page);
  };
  const earned = async () => (await c.saved('sudoku.ranked-result.v1')).result;

  const lost = await start();
  await page.evaluate((cells) => cells.forEach((i) => act('enter', i, S.solution[i] % 9 + 1)), openCells(lost).slice(0, 1));
  await expect(card.locator('.result-change')).toHaveText('No points lost');
  await expect(card).toContainText('First 5 games: wins count double and losses cost nothing. 4 to go.');

  let points = 0;
  for (const win of [1, 2, 3]) {
    const g = await start();
    await page.evaluate((cells) => cells.forEach((i) => { window.shift += 600; act('enter', i, S.solution[i]); }), openCells(g));
    await expect(card.locator('.result-change')).toHaveText(/^\+\d+ points$/);
    const r = await earned();
    expect(r).toMatchObject({ won: true, doubled: true, before: points, streak: win === 3 ? 5 : 0, player: { streak: win, placements_left: 4 - win } });
    expect(r.change).toBe(2 * (r.win + r.speed + r.clean + r.streak));
    points += r.change;
    await expect(card.locator('.result-change')).toHaveText(`+${r.change} points`);
    await expect(card.locator('.result-parts')).toContainText('Doubled, first 5 games×2');
  }
  await expect(card.locator('.result-parts')).toContainText('3 wins in a row+5');
  await photo(page, 'three wins in a row');
});

test('a placement from Expert: hidden from the leaderboard, and one wrong digit is a loss', async ({ computer }) => {
  test.slow(); // the server makes four Expert puzzles
  const c = await signedIn(computer, 'anna');
  await chooseName(c.page, 'Anna');
  await expect(c.page.locator('#accountText')).toContainText('name is Anna.');
  const page = await c.open('ranked/ranked.html');
  await page.getByRole('radio', { name: 'Emerald Expert puzzles' }).check();
  await page.locator('#play').click();
  for (const loss of [1, 2, 3]) {
    await gameReady(page);
    const g = await currentGame(page);
    expect(g).toMatchObject({ diff: 'expert', oneMistake: true });
    await page.evaluate((i) => act('enter', i, S.solution[i] % 9 + 1), openCells(g)[0]);
    await expect(page.locator('#resultText')).toHaveText('A wrong digit ended the game.');
    await expect(page.locator('.result-change')).toHaveText(loss < 3 ? 'No points lost' : '\u2212300 points');
    if (loss < 3) await page.getByRole('button', { name: 'Play again' }).click();
  }
  await expect(page.locator('.result-news')).toHaveText('You are now in Gold I');
  await expect(page.locator('#resultDetails')).toContainText('Placement: 2 games to go.');
  await page.getByRole('link', { name: 'Ranks' }).click();
  await expect(page.locator('#rankName')).toHaveText('Gold I');
  await expect(page.locator('#nextPuzzle')).toHaveText('Next puzzle: Hard');
  await expect(page.locator('#boardRows tr')).toHaveCount(0);
  await expect(page.locator('#recent li')).toHaveCount(3);
});
