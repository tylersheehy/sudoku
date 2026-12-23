// The extension against the real server from server/, with only Google faked (tests/server/test-server.cpp).
// Runs when SUDOKU_TEST_SERVER is the path of the built test-server program, as in CI's "Server" job.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { test as base, expect, signIn, openAccount, closeAccount, extensionOrigin } from './computers.mjs';
import { newGame, currentGame, gameReady, gameLoaded, gameSaved, cell, openCells } from './extension.mjs';

const program = process.env.SUDOKU_TEST_SERVER;
base.skip(!program, 'SUDOKU_TEST_SERVER is not set');

const test = base.extend({
  server: async ({}, use, testInfo) => {
    const child = spawn(path.resolve(program), [testInfo.outputPath('online.db'), extensionOrigin], { stdio: ['ignore', 'pipe', 'inherit'] });
    const [port] = await Promise.race([
      once(child.stdout, 'data'),
      once(child, 'exit').then(([code]) => { throw new Error(`The test server stopped (${code}). Can it find its libraries?`); }),
    ]);
    await use({ address: `http://127.0.0.1:${String(port).trim()}` });
    child.kill();
    if (child.exitCode === null && child.signalCode === null) await once(child, 'exit');
  },
});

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
  await page.locator('.daily[data-level="easy"] .btn').click();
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
  await ben.page.getByRole('button', { name: 'Easy leaderboard' }).click();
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
