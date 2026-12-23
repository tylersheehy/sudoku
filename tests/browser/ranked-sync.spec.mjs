// Ranked games in the background script: starting one and getting its result to the server, whatever happens.
// The game page has its own tests. Here saved games are made by hand, in the layout of engine/state-format.cpp.
import { test, expect, signIn, openAccount } from './computers.mjs';

const RANKED = 'sudoku.ranked.v1', RESULT = 'sudoku.ranked-result.v1', RANK = 'sudoku.rank.v1', STREAK = 'sudoku.daily-streak.v1';
const solution = Array.from({ length: 81 }, (_, i) => ((Math.floor(i / 9) * 3 + Math.floor(i / 27) + i % 9) % 9) + 1);
const OPEN = [0, 40, 80];
const clues = solution.map((v, i) => (OPEN.includes(i) ? 0 : v));

const FINISH = 'POST /v1/ranked/finish';
const sends = (server) => server.requests.filter((r) => r === FINISH).length;
const ask = (page, cloud) => page.evaluate((c) => chrome.runtime.sendMessage({ cloud: c }), cloud);
const put = (c, items) => c.worker.evaluate((v) => chrome.storage.local.set(v), items);

test.beforeEach(({ server }) => { server.rankedPuzzle = { clues, solution }; });

async function ready(computer, options) {
  const c = await computer(options);
  const page = await c.open('home/home.html');
  await signIn(page);
  await c.sync();
  return { ...c, page };
}
async function start(c) {
  const answer = await ask(c.page, 'rankedStart');
  expect(answer).toMatchObject({ ok: true });
  return answer.data;
}
// What the game page saves. `cells` are filled in correctly, one second apart.
function record({ id, startedAt }, status, { cells = OPEN, lastMoveAt = Date.now() } = {}) {
  const bytes = Buffer.alloc(385 + cells.length * 6);
  bytes.write('SDKU');
  bytes[5] = 1;
  bytes[7] = ['playing', 'won', 'failed', 'gaveup'].indexOf(status);
  bytes.writeUInt32LE(20261223, 8);
  bytes.writeBigUInt64LE(BigInt(startedAt), 20);
  bytes.writeBigUInt64LE(BigInt(lastMoveAt), 28);
  bytes[40] = 3;
  bytes.writeUInt16LE(cells.length, 44);
  cells.forEach((cell, n) => {
    bytes.writeUInt32LE(1000, 381 + n * 6);
    bytes.set([cell, solution[cell]], 381 + n * 6 + 4);
  });
  return { state: bytes.toString('base64'), diff: 'easy', day: 20261223, status, game: { id, startedAt } };
}
const save = (c, ...details) => put(c, { [RANKED]: record(...details) });
const result = (c) => c.saved(RESULT);

test('a ranked game starts, resumes, and its result is sent once by itself', async ({ computer, server }) => {
  const c = await ready(computer);
  const game = await start(c);
  expect(game).toMatchObject({ diff: 'easy', clues, solution, player: { points: 0 } });
  expect(Math.abs(game.startedAt - Date.now())).toBeLessThan(5000);
  expect(await c.saved(RANK)).toMatchObject({ points: 0 });
  await save(c, game, 'playing', { cells: [0] });
  await c.sync();
  expect(sends(server)).toBe(0);
  expect((await start(c)).id).toBe(game.id);
  expect(await ask(c.page, 'rankedFinish')).toMatchObject({ ok: false, status: 400, reason: 'not finished' });

  await save(c, game, 'won');
  await expect.poll(() => result(c)).toMatchObject({ id: game.id, state: 'sent', result: { won: true, change: 30, elapsed_ms: 3000 } });
  expect(await c.saved(RANK)).toMatchObject({ points: 30, wins: 1 });
  expect(await ask(c.page, 'rankedFinish')).toEqual({ ok: true, data: await result(c) });
  await c.sync();
  expect(sends(server)).toBe(1);
  // The next game gets its own result.
  const next = await start(c);
  expect(next.id).not.toBe(game.id);
  await save(c, next, 'failed', { cells: [0] });
  await expect.poll(() => result(c)).toMatchObject({ id: next.id, state: 'sent', result: { won: false, reason: 'mistakes' } });
  expect(await ask(c.page, 'ranked')).toMatchObject({ ok: true, data: { playing: false, player: { points: 20 }, recent: [{ won: false }, { won: true }] } });
});

test('asking for the result while it is being sent does not send it twice', async ({ computer, server }) => {
  const c = await ready(computer);
  const game = await start(c);
  await save(c, game, 'gaveup');
  const answers = await Promise.all(['rankedFinish', 'sync', 'rankedFinish'].map((name) => ask(c.page, name)));
  expect(answers[0]).toMatchObject({ ok: true, data: { id: game.id, state: 'sent', result: { won: false, reason: 'gave up' } } });
  expect(answers[2]).toEqual(answers[0]);
  expect(sends(server)).toBe(1);
});

test('a game finished offline waits, and is sent before another one starts', async ({ computer, server }) => {
  const c = await ready(computer);
  const game = await start(c);
  server.online = false;
  await save(c, game, 'won');
  expect(await ask(c.page, 'rankedFinish')).toEqual({ ok: true, data: { id: game.id, state: 'waiting' } });
  expect(await c.worker.evaluate(async () => !!await chrome.alarms.get('cloud'))).toBe(true);
  expect(await ask(c.page, 'rankedStart')).toMatchObject({ ok: false, status: 0, reason: 'offline' });
  server.online = true;
  for (const status of [429, 503]) {
    server.finishError = [status, 'later'];
    expect(await ask(c.page, 'rankedFinish')).toMatchObject({ data: { state: 'waiting' } });
    expect(await ask(c.page, 'rankedStart')).toMatchObject({ ok: false, status, reason: 'later' });
  }
  expect(server.requests.filter((r) => r === 'POST /v1/ranked/start')).toHaveLength(1);
  server.finishError = null;
  const next = await start(c);
  expect(next.id).not.toBe(game.id);
  expect(next.player.points).toBe(30);
  expect(await result(c)).toMatchObject({ id: game.id, state: 'sent' });
});

test('a waiting result is sent even if ordinary syncing fails', async ({ computer, server }) => {
  const c = await ready(computer);
  const game = await start(c);
  server.online = false;
  await save(c, game, 'won');
  await expect.poll(() => result(c)).toMatchObject({ state: 'waiting' });
  await c.worker.evaluate(() => {
    const send = globalThis.fetch;
    globalThis.fetch = (url, options) => (url.endsWith('/v1/sync') ? Promise.reject(new Error('down')) : send(url, options));
  });
  server.online = true;
  await c.sync();
  expect(await result(c)).toMatchObject({ id: game.id, state: 'sent' });
});

test('a result the server refuses is not sent again, but the same game can be finished properly', async ({ computer, server }) => {
  const c = await ready(computer);
  const game = await start(c);
  server.finishError = [400, 'impossible time'];
  await save(c, game, 'won');
  await expect.poll(() => result(c)).toEqual({ id: game.id, state: 'refused', reason: 'impossible time' });
  await c.sync();
  expect(await ask(c.page, 'rankedFinish')).toMatchObject({ ok: true, data: { state: 'refused' } });
  expect(sends(server)).toBe(1);
  server.finishError = null;
  expect((await start(c)).id).toBe(game.id); // still open on the server
  expect(await result(c)).toBeUndefined();
  await save(c, game, 'won');
  await expect.poll(() => result(c)).toMatchObject({ id: game.id, state: 'sent' });
});

test('Chrome stops the worker after the server has the result', async ({ computer, server }) => {
  const c = await ready(computer);
  const game = await start(c);
  const session = await c.context.newCDPSession(c.page);
  await c.worker.evaluate(() => { // the reply is lost
    const send = globalThis.fetch;
    globalThis.fetch = async (url, options) => {
      const reply = await send(url, options);
      return url.endsWith('/finish') ? new Promise(() => {}) : reply;
    };
  });
  await save(c, game, 'won');
  await expect.poll(() => sends(server)).toBe(1);
  const targets = async () => (await session.send('Target.getTargets')).targetInfos;
  const { targetId } = (await targets()).find((t) => t.type === 'service_worker' && t.url === c.worker.url());
  await session.send('Target.closeTarget', { targetId });
  await expect.poll(async () => (await targets()).some((t) => t.targetId === targetId && t.attached)).toBe(false);
  await ask(c.page, 'sync');
  const got = await c.page.evaluate(async (keys) => chrome.storage.local.get(keys), [RESULT, RANK]);
  expect(got[RESULT]).toMatchObject({ id: game.id, state: 'sent', result: { change: 30 } });
  expect(got[RANK]).toMatchObject({ points: 30, wins: 1 }); // counted once
});

test('times are sent in the server\'s clock when this computer\'s is wrong', async ({ computer, server }) => {
  const c = await computer();
  await c.worker.evaluate(() => { const now = Date.now; Date.now = () => now() + 600000; });
  const page = await c.open('home/home.html');
  await signIn(page);
  const began = Date.now(), game = await start({ ...c, page });
  expect(Math.abs(game.startedAt - began - 600000)).toBeLessThan(5000);
  await c.worker.evaluate(() => {
    const send = globalThis.fetch;
    globalThis.fetch = (url, options) => { if (url.endsWith('/finish')) globalThis.sent = JSON.parse(options.body); return send(url, options); };
  });
  const lastMoveAt = Date.now();
  await save(c, game, 'won', { lastMoveAt: lastMoveAt + 600000 });
  await expect.poll(() => sends(server)).toBe(1);
  const sent = await c.worker.evaluate(() => globalThis.sent);
  expect(sent).toMatchObject({ game_id: game.id, move_log: expect.stringMatching(/^[0-9a-f]{36}$/) });
  expect(Math.abs(sent.finished_at - lastMoveAt)).toBeLessThan(1000);
});

test('signing out keeps the ranked game, another account and deleting the account clear it', async ({ computer, server }) => {
  const c = await ready(computer);
  const all = () => Promise.all([RANKED, RESULT, RANK].map(c.saved));
  const game = await start(c);
  expect(await ask(c.page, 'signOut')).toMatchObject({ ok: true });
  await save(c, game, 'won');
  await expect.poll(() => result(c)).toEqual({ id: game.id, state: 'waiting' });
  for (const name of ['rankedStart', 'ranked']) expect(await ask(c.page, name)).toMatchObject({ ok: false, status: 401 });
  expect(sends(server)).toBe(0);
  await signIn(c.page);
  await expect.poll(() => result(c)).toMatchObject({ id: game.id, state: 'sent' });
  expect((await all()).every(Boolean)).toBe(true);

  await ask(c.page, 'signOut');
  await c.worker.evaluate(() => { chrome.identity.getAuthToken = async () => ({ token: 'ben' }); });
  expect(await c.saved(RANK)).toMatchObject({ points: 30 }); // still the first account's
  await signIn(c.page);
  expect((await all()).slice(0, 2)).toEqual([undefined, undefined]);
  expect((await c.saved(RANK))?.points || 0).toBe(0); // gone, or already the new account's (the home page asks for it)

  await save(c, await start(c), 'gaveup');
  await expect.poll(() => result(c)).toMatchObject({ state: 'sent' });
  await openAccount(c.page);
  await c.page.getByRole('button', { name: 'Delete my account' }).click();
  await c.page.locator('#deleteDialog').getByRole('button', { name: 'Delete my account' }).click();
  await expect(c.page.locator('#accountStatus')).toHaveText('Your account was deleted.');
  expect(await all()).toEqual([undefined, undefined, undefined]);
});

test('the daily streak follows the account, and an older version does not erase it', async ({ computer, server }) => {
  const streak = { day: 20261222, count: 4, best: 6 };
  const one = await ready(computer);
  await put(one, { [STREAK]: streak });
  await expect.poll(() => one.worker.evaluate(async () => !!await chrome.alarms.get('cloud'))).toBe(true); // noticed
  await one.sync();
  const two = await ready(computer);
  expect(await two.saved(STREAK)).toEqual(streak);

  // Another computer with an older version sends scores without a streak.
  const slot = server.user('anna').slots.progress;
  const older = { v: 1, lessons: { basics: true } };
  server.user('anna').slots.progress = { revision: slot.revision + 1, edited_at: Date.now(), state_blob: JSON.stringify(older) };
  await one.sync();
  expect(await one.saved('sudoku.learn.v1')).toEqual({ basics: true });
  expect(await one.saved(STREAK)).toEqual(streak);
  await one.sync();
  expect(JSON.parse(server.user('anna').slots.progress.state_blob)).toEqual({ ...older, streak }); // and puts it back
});
