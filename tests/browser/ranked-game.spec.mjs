// Playing ranked games against a stand-in server: winning, losing, reloading, and being offline.
import fs from 'node:fs';
import { test, expect, signIn } from './computers.mjs';
import { newGame, currentGame, gameReady, gameLoaded, gameSaved, stored, cell, openCells, wrongDigit } from './extension.mjs';

const RANKED = 'sudoku.ranked.v1', RESULT = 'sudoku.ranked-result.v1';
const [, , clues, solution] = fs.readFileSync(new URL('../fixtures/dailies.txt', import.meta.url), 'utf8').split('\n')[0].trim().split(' ');
const PUZZLE = { clues: [...clues].map(Number), solution: [...solution].map(Number) };
const PLAYER = { points: 440, best: 440, wins: 9, losses: 4, streak: 1, placements_left: 0, difficulty: 1, target_ms: 600000, loss: 10 };

// Signs in as a Silver II player, unless told otherwise, and opens a ranked game.
async function ready({ computer, server }, player = {}) {
  server.rankedPuzzle = PUZZLE;
  const c = await computer();
  const page = await c.open('home/home.html');
  await signIn(page);
  server.user('anna').player = { ...PLAYER, ...player };
  return { ...c, page };
}
async function startRanked(page) {
  await page.goto(new URL('../home/home.html', page.url()).href); // so the game page is really loaded again
  await page.goto(new URL('../game/game.html#ranked=new', page.url()).href);
  await gameReady(page);
  await expect(page).toHaveURL(/#ranked$/);
  return currentGame(page);
}
// Only the last move is made by hand, to save time.
async function solve(page) {
  const g = await currentGame(page), open = openCells(g).filter((i) => g.values[i] !== g.solution[i]), last = open.pop();
  await page.evaluate((cells) => cells.forEach((i) => act('enter', i, S.solution[i])), open);
  await cell(page, last).click();
  await page.keyboard.press('Digit' + g.solution[last]);
}
async function lose(page, mistakes = 1) {
  const g = await currentGame(page);
  for (const i of openCells(g).slice(0, mistakes)) {
    await cell(page, i).click();
    await page.keyboard.press('Digit' + wrongDigit(g, i));
  }
}
const say = (page) => page.locator('#resultSay');
async function theme(page, name) {
  await page.evaluate((n) => { document.querySelector('meta[name="color-scheme"]').content = n; }, name);
  await page.waitForTimeout(200); // the colours fade
}
const barAt = (page) => page.locator('#rankProgress').evaluate((el) => el.value);
// Both themes, and a narrow window, which nothing may overflow.
async function photos(page, photo, name) {
  await page.waitForTimeout(1400); // the bar has filled
  await theme(page, 'light');
  await photo(page, name + ', paper');
  await theme(page, 'dark');
  await photo(page, name + ', dark');
  await page.setViewportSize({ width: 400, height: 760 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400);
  await photo(page, name + ', narrow');
}

test('win a ranked game and see the points', async ({ computer, server, photo }) => {
  const { page } = await ready({ computer, server });
  const ordinary = await newGame(page, 'easy');
  await gameSaved(page);
  const g = await startRanked(page);
  expect(g.puzzle).toEqual(PUZZLE.clues);
  await expect(page.locator('#practiceTag')).toContainText('Ranked: Silver II · Medium');
  await expect(page.locator('#practiceTag')).toContainText('under 05:00');
  await expect(page.locator('#practiceTag')).toContainText('One wrong digit ends the game');
  await expect(page.locator('#mist')).toHaveText('0 / 1');
  for (const id of ['#seg', '#newBtn', '#scoreStat', '#hintBtn', '#scoresBtn']) await expect(page.locator(id)).toBeHidden();
  await cell(page, openCells(g)[0]).click();
  await page.keyboard.press('h');
  expect((await currentGame(page)).hints).toBe(3);

  await page.keyboard.press('p');
  await expect(page.locator('#veilText')).toContainText('keeps running in a ranked game');
  const time = await page.locator('#time').textContent();
  await expect(page.locator('#time')).not.toHaveText(time);
  await page.keyboard.press('p');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  expect((await currentGame(page)).paused).toBe(false);
  await photo(page, 'playing, paper');
  await theme(page, 'dark');
  await photo(page, 'playing, dark');
  await theme(page, 'light');

  await solve(page);
  await expect(say(page)).toHaveText('+30 points. Your rank: Silver II.');
  await expect(page.locator('#resultTitle')).toHaveText('You won');
  await expect(page.locator('#resultTitle')).toBeFocused();
  await expect(page.locator('.result-parts')).toHaveText('Win+20Speed+10');
  expect(await barAt(page)).toBe(70);
  await expect(page.locator('#banner')).toBeHidden();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Play again' })).toBeFocused();
  await photos(page, photo, 'won');

  // The ordinary game, the scores and the statistics are as they were.
  expect(await stored(page, 'pencilmark.scores.v1')).toBeUndefined();
  expect((await stored(page, 'pencilmark.stats.v1')).levels).toEqual({ easy: expect.objectContaining({ started: 1, solved: 0 }) });
  expect((await stored(page, RANKED)).status).toBe('won');
  await page.reload();
  await expect(say(page)).toHaveText('+30 points. Your rank: Silver II.'); // still there, but not animated again
  await expect(page.locator('#rankProgress')).not.toHaveClass(/filling/);
  await page.locator('.home-btn').click();
  await page.locator('#continue').click();
  await gameLoaded(page);
  expect((await currentGame(page)).puzzle).toEqual(ordinary.puzzle);
});

test('a promotion is announced, and Play again starts the next game', async ({ computer, server, photo }) => {
  const { page } = await ready({ computer, server }, { points: 580, best: 580 });
  const first = await startRanked(page);
  await solve(page);
  await expect(page.locator('.result-news')).toHaveText('Promoted to Gold I');
  await expect(say(page)).toHaveText('+30 points. Promoted to Gold I.');
  await photos(page, photo, 'promoted');
  await page.getByRole('button', { name: 'Play again' }).click();
  await gameReady(page);
  const next = await currentGame(page);
  expect(next.ranked.id).not.toBe(first.ranked.id);
  await expect(page.locator('#result')).toBeHidden();
  await expect(page.locator('#practiceTag')).toContainText('Gold I');
});

test('the bar does not move for people who prefer less motion', async ({ computer, server }) => {
  const { page } = await ready({ computer, server });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startRanked(page);
  await solve(page);
  await expect(page.locator('.result-change')).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations({ subtree: true }).filter((a) => a.transitionProperty === 'inline-size').length)).toBe(0);
  expect(await barAt(page)).toBe(70);
});

test('one wrong digit loses the game, with no way to keep playing', async ({ computer, server, photo }) => {
  const { page } = await ready({ computer, server });
  await startRanked(page);
  await lose(page);
  await expect(page.locator('#resultTitle')).toHaveText('Not this time');
  await expect(page.locator('#resultText')).toHaveText('A wrong digit ended the game.');
  await expect(say(page)).toHaveText('−10 points. Your rank: Silver II.');
  await expect(page.locator('#veil')).toBeHidden();
  const time = await page.locator('#time').textContent();
  await photos(page, photo, 'lost');
  await expect(page.locator('#time')).toHaveText(time);
  expect((await currentGame(page)).status).toBe('failed');
});

test('a game started by version 1.2.0 still allows three mistakes', async ({ computer, server }) => {
  const { page } = await ready({ computer, server });
  server.threeMistakes = true;
  await startRanked(page);
  await expect(page.locator('#practiceTag')).not.toContainText('One wrong digit');
  await lose(page, 2);
  await expect(page.locator('#mist')).toHaveText('2 / 3');
  expect((await currentGame(page)).status).toBe('playing');
  await page.reload();
  await gameReady(page);
  await expect(page.locator('#mist')).toHaveText('2 / 3');
  await page.evaluate((i) => act('enter', i, S.solution[i] % 9 + 1), openCells(await currentGame(page))[2]);
  await expect(page.locator('#resultText')).toHaveText('Three mistakes ended the game.');
});

test('losing from the bottom of a rank drops to the one below', async ({ computer, server, photo }) => {
  const { page } = await ready({ computer, server }, { points: 300 });
  await startRanked(page);
  await expect(page.locator('#practiceTag')).toContainText('Silver I');
  await lose(page);
  await expect(page.locator('.result-news')).toHaveText('You are now in Bronze III');
  await expect(say(page)).toHaveText('−10 points. You are now in Bronze III.');
  expect(await barAt(page)).toBe(90);
  await photo(page, 'a rank lower');
});

test('the same ranked game in two tabs stays the same in both', async ({ computer, server }) => {
  const { page, open, context } = await ready({ computer, server });
  const g = await startRanked(page), [a, b] = openCells(g);
  await gameSaved(page);
  const other = await open('game/game.html#ranked');
  await gameReady(other);
  const enter = async (tab, i) => {
    await tab.bringToFront();
    await cell(tab, i).click();
    await tab.keyboard.press('Digit' + g.solution[i]);
  };
  await enter(page, a);
  await expect.poll(async () => (await currentGame(other)).values[a]).toBe(g.solution[a]);
  await enter(other, b);
  await expect.poll(async () => (await currentGame(page)).values[b]).toBe(g.solution[b]);
  await solve(page);
  for (const tab of [page, other]) await expect(say(tab)).toHaveText('+30 points. Your rank: Silver II.');
  expect(server.user('anna').games.filter((x) => x.result)).toHaveLength(1);
  // The next game, started in one tab, leaves the other on the old result until it asks for one too.
  await page.getByRole('button', { name: 'Play again' }).click();
  await gameReady(page);
  await expect(other.locator('#resultTitle')).toHaveText('You won');
  await other.getByRole('button', { name: 'Play again' }).click();
  await gameReady(other);
  expect((await currentGame(other)).ranked.id).toBe((await currentGame(page)).ranked.id);
  expect(context.pages().length).toBeGreaterThan(1);
});

test('giving up asks first', async ({ computer, server, photo }) => {
  const { page } = await ready({ computer, server });
  await startRanked(page);
  await page.locator('#giveBtn').click();
  await expect(page.locator('#confirmMsg')).toContainText('counts as a loss');
  await photo(page, 'asking before giving up');
  await page.locator('#confirmNo').click();
  expect((await currentGame(page)).status).toBe('playing');
  await page.locator('#giveBtn').click();
  await page.locator('#confirmYes').click();
  await expect(page.locator('#resultText')).toContainText('You gave up');
  await expect(say(page)).toContainText('−10 points');
});

test('reloading, or asking for a new game, keeps the moves and the clock', async ({ computer, server }) => {
  const { page } = await ready({ computer, server });
  const g = await startRanked(page), [a, b] = openCells(g);
  await cell(page, a).click();
  await page.keyboard.press('Digit' + g.solution[a]);
  await cell(page, b).click();
  await page.keyboard.press('n');
  await page.keyboard.press('Digit' + wrongDigit(g, b)); // only a note, so not a mistake
  await gameSaved(page);
  const check = async () => {
    await gameReady(page);
    const now = await currentGame(page);
    expect(now).toMatchObject({ startedAt: g.startedAt, ranked: g.ranked, mistakes: 0, oneMistake: true, paused: false, status: 'playing' });
    expect(now.notes[b]).toBe(1 << (wrongDigit(g, b) - 1));
    expect(now.values[a]).toBe(g.solution[a]);
    await expect(page.locator('#practiceTag')).toContainText('Silver II');
  };
  await page.reload();
  await check();
  await page.goto(new URL('../home/home.html', page.url()).href);
  await startRanked(page);
  await check();
  // Offline, the game under way still opens.
  server.online = false;
  await page.goto(new URL('../home/home.html', page.url()).href);
  await startRanked(page);
  await check();
});

test('a game finished offline is counted later', async ({ computer, server, photo }) => {
  const c = await ready({ computer, server }), { page } = c;
  await startRanked(page);
  server.online = false;
  await solve(page);
  await expect(page.locator('.result-note')).toContainText('once the server can be reached');
  await photos(page, photo, 'waiting');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.result-note')).toContainText('once the server can be reached');
  server.online = true;
  await c.sync();
  await expect(say(page)).toHaveText('+30 points. Your rank: Silver II.');
  expect((await c.saved(RESULT)).state).toBe('sent');
});

test('a game the server refuses, or finished after being signed out', async ({ computer, server }) => {
  const { page } = await ready({ computer, server });
  const first = await startRanked(page);
  server.finishError = [400, 'impossible time'];
  await solve(page);
  await expect(page.locator('.result-note')).toContainText('could not count this game');
  server.finishError = null;
  await page.getByRole('button', { name: 'Play again' }).click();
  await gameReady(page);
  const again = await currentGame(page);
  expect(again.ranked.id).toBe(first.ranked.id); // the server still has it open
  expect(again.values).toEqual(PUZZLE.clues);
  server.sessions.clear();
  await solve(page);
  await expect(page.locator('.result-note')).toContainText('once you sign in again');
  await expect(page.locator('#signInLink')).toBeVisible();
  await expect(page.locator('#againBtn')).toBeHidden();
});

test('a ranked game that cannot start says why', async ({ computer, server, photo }) => {
  server.rankedPuzzle = PUZZLE;
  const c = await computer(), page = await c.open('game/game.html#ranked=new');
  const title = page.locator('#veilTitle');
  await expect(title).toHaveText('Sign in to play ranked');
  await expect(page.locator('#veilActions a')).toBeFocused();
  await photo(page, 'signed out');
  await page.locator('#veilActions a').click();
  await signIn(page);
  server.online = false;
  await page.goto(new URL('../game/game.html#ranked=new', page.url()).href);
  await expect(title).toHaveText('No connection');
  await photo(page, 'offline');
  server.online = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await gameReady(page);
  // Yesterday's unfinished game.
  await gameSaved(page);
  await page.evaluate(async (key) => {
    const { [key]: saved } = await chrome.storage.local.get(key);
    saved.game.startedAt -= 90000000;
    await chrome.storage.local.set({ [key]: saved });
  }, RANKED);
  await page.reload();
  await expect(title).toHaveText('Out of time');
});

test('a server from before ranked games is explained', async ({ computer, server }) => {
  const { page } = await ready({ computer, server });
  await page.goto(new URL('../game/game.html', page.url()).href);
  await gameReady(page);
  // The reply an older server gives, as the background script passes it on.
  await page.evaluate(() => { chrome.runtime.sendMessage = async () => ({ ok: false, status: 404, reason: 'not found' }); document.querySelector('#againBtn').click(); });
  await expect(page.locator('#veilTitle')).toHaveText('Ranked is not ready yet');
  await page.locator('#veilActions a').click();
  await expect(page).toHaveURL(/ranked\/ranked\.html$/);
  await page.waitForTimeout(500); // let that page finish reading storage before the browser closes
});
