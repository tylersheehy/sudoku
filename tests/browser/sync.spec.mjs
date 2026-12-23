// The same account on two computers, against a stand-in server.
import { test, expect, signIn } from './computers.mjs';
import { newGame, currentGame, gameReady, gameLoaded, gameSaved, cell, openCells } from './extension.mjs';

async function signedIn(computer) {
  const c = await computer({ google: 'anna' });
  const page = await c.open('daily/daily.html');
  await signIn(page);
  await page.close();
  await c.sync();
  return c;
}
// Fills in the next open cell correctly.
async function play(page) {
  const g = await currentGame(page), i = openCells(g).find((k) => !g.values[k]);
  await cell(page, i).click();
  await page.keyboard.press('Digit' + g.solution[i]);
  await gameSaved(page);
  return (await currentGame(page)).values;
}
const values = async (page) => (await currentGame(page)).values;
// A saved game opens paused, unless its clock hasn't reached one second.
async function resume(page) {
  await gameLoaded(page);
  if ((await currentGame(page)).paused) await page.keyboard.press('p');
  await gameReady(page);
}
async function openGame(c) {
  const page = await c.open('game/game.html');
  await resume(page);
  return page;
}

test('a game carries over, and the newest save wins both ways', async ({ computer }) => {
  const one = await signedIn(computer), two = await signedIn(computer);
  const a = await one.open('home/home.html');
  await newGame(a, 'easy');
  const first = await play(a);
  await one.sync();
  await two.sync();
  const b = await openGame(two); // also shows that opening it doesn't make it newer
  expect(await values(b)).toEqual(first);
  await two.sync();

  const second = await play(a);
  await one.sync();
  await two.sync();
  await expect.poll(() => values(b)).toEqual(second); // the open page shows it without a reload

  await resume(b);
  const third = await play(b);
  await two.sync();
  await one.sync();
  await expect.poll(() => values(a)).toEqual(third);
});

for (const first of ['older', 'newer']) test(`when both computers played while apart, the later move wins (the ${first} game is sent first)`, async ({ computer, server }) => {
  const one = await signedIn(computer), two = await signedIn(computer);
  server.online = false;
  const a = await one.open('home/home.html');
  await newGame(a, 'easy');
  await play(a);
  const b = await two.open('home/home.html');
  await newGame(b, 'medium');
  const later = await play(b);
  server.online = true;
  const order = first === 'older' ? [one, two, one] : [two, one, two];
  for (const c of order) await c.sync();
  await expect.poll(() => values(a)).toEqual(later);
  expect(await values(b)).toEqual(later);
});

test('a new puzzle nobody has played does not replace a real game', async ({ computer }) => {
  const one = await signedIn(computer);
  const a = await one.open('home/home.html');
  await newGame(a, 'easy');
  const played = await play(a);
  await one.sync();
  const two = await computer({ google: 'anna' });
  await gameLoaded(await two.open('game/game.html')); // starts a Medium puzzle by itself
  const page = await two.open('daily/daily.html');
  await signIn(page);
  await two.sync();
  expect(await values(await openGame(two))).toEqual(played);
});

test('scores and lessons follow the account, and this computer\'s own are kept aside', async ({ computer }) => {
  const score = (id) => [{ id, score: 100, diff: 'easy', seconds: 60, mistakes: 0, hints: 0, date: '2026-12-01T00:00:00Z' }];
  const put = (c, items) => c.worker.evaluate((v) => chrome.storage.local.set(v), items);
  const one = await signedIn(computer);
  await put(one, { 'pencilmark.scores.v1': score('from-one'), 'sudoku.learn.v1': { basics: true } });
  await one.sync();
  const two = await computer({ google: 'anna' });
  await put(two, { 'pencilmark.scores.v1': score('from-two') });
  const page = await two.open('daily/daily.html');
  await signIn(page);
  await two.sync();
  expect(await two.saved('pencilmark.scores.v1')).toEqual(score('from-one'));
  expect(await two.saved('sudoku.learn.v1')).toEqual({ basics: true });
  expect(await two.saved('sudoku.before-sign-in.v1')).toContain('from-two');

  await put(two, { 'sudoku.learn.v1': { basics: true, pointing: true } });
  await two.sync();
  await one.sync();
  expect(await one.saved('sudoku.learn.v1')).toEqual({ basics: true, pointing: true });
});

test('a daily puzzle continues on another computer with the same clock', async ({ computer }) => {
  const one = await signedIn(computer), two = await signedIn(computer);
  const openDaily = async (c) => {
    const page = await c.open('daily/daily.html');
    await page.locator('.daily[data-level="easy"] .btn').click();
    await gameReady(page);
    return page;
  };
  const a = await openDaily(one);
  const played = await play(a);
  const { startedAt } = await currentGame(a);
  await one.sync();
  await two.sync();
  const g = await currentGame(await openDaily(two));
  expect(g.values).toEqual(played);
  expect(g.startedAt).toBe(startedAt);
});
