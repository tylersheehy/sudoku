import { test, expect, signIn } from './computers.mjs';
import { newGame, currentGame, gameReady, gameSaved, openCells, stored } from './extension.mjs';

async function signedIn(computer, skew = 0) {
  const c = await computer();
  const shift = (ms) => {
    const now = Date.now;
    Date.now = () => now() + ms;
  };
  await c.context.addInitScript(shift, skew);
  await c.worker.evaluate(shift, skew);
  const page = await c.open('daily/daily.html');
  await signIn(page);
  await c.sync();
  return { ...c, page };
}

async function play(c, level) {
  const page = await c.open('home/home.html');
  const game = await newGame(page, level);
  await page.evaluate((i) => act('enter', i, S.solution[i]), openCells(game)[0]);
  await gameSaved(page);
  return page;
}

async function finish(page) {
  await page.locator('.daily[data-level="easy"] .btn').click();
  await gameReady(page);
  await page.evaluate((cells) => cells.forEach((i) => act('enter', i, S.solution[i])), openCells(await currentGame(page)));
  await expect(page.locator('#banner')).toContainText('Daily puzzle solved');
}

for (const daily of [false, true]) {
  test('Chrome stops the worker ' + (daily ? 'after accepting a result' : 'during a game upload'), async ({ computer, server }) => {
    const c = await signedIn(computer);
    const session = await c.context.newCDPSession(c.page);
    // Lose the save before delivery, or lose the reply after the server has recorded a score.
    await c.worker.evaluate((daily) => {
      const send = globalThis.fetch;
      globalThis.fetch = async (url, options) => {
        if (!url.endsWith(daily ? '/daily/submit' : '/sync/game')) return send(url, options);
        if (daily) await send(url, options);
        globalThis.blocked = true;
        return new Promise(() => {});
      };
    }, daily);
    if (daily) await finish(c.page);
    else {
      await play(c, 'easy');
      await c.worker.evaluate(() => { inTurn(catchUp); });
    }
    await expect.poll(() => c.worker.evaluate(() => globalThis.blocked)).toBe(true);
    const user = server.user('anna');
    const first = Object.values(user.scores)[0];
    if (daily) expect(first).toBeDefined();
    else expect(user.slots.game).toBeUndefined();
    const targets = async () => (await session.send('Target.getTargets')).targetInfos;
    const { targetId } = (await targets()).find((t) => t.type === 'service_worker' && t.url === c.worker.url());
    await session.send('Target.closeTarget', { targetId });
    await expect.poll(async () => (await targets()).some((t) => t.targetId === targetId && t.attached)).toBe(false);
    for (let i = 0; i < 2; i++) {
      expect(await c.page.evaluate(() => chrome.runtime.sendMessage({ cloud: 'sync' }))).toMatchObject({ ok: true });
    }
    if (daily) {
      expect(server.requests.filter((r) => r === 'POST /v1/daily/submit')).toHaveLength(2);
      expect(Object.values(user.scores)).toEqual([first]);
      expect(Object.values(await stored(c.page, 'sudoku.results.v1'))).toMatchObject([{ state: 'sent', result: first }]);
    } else {
      const save = await stored(c.page, 'sudoku.game.v2');
      expect(user.slots.game).toMatchObject({ revision: 1, state_blob: Buffer.from(save.state, 'base64').toString('hex') });
    }
  });
}

for (const minutes of [-10, 10]) {
  test(`clock offset ${minutes} minutes preserves move order and daily finish time`, async ({ computer, server }) => {
    const skew = minutes * 60000;
    const shifted = await signedIn(computer, skew), normal = await signedIn(computer);
    server.online = false;
    // The fast computer plays first, or the slow computer plays last. Raw timestamps would choose wrong.
    const [early, late] = minutes > 0 ? [shifted, normal] : [normal, shifted];
    const a = await play(early, 'easy');
    const b = await play(late, 'medium');
    const expected = (await currentGame(b)).values;
    server.online = true;
    await early.sync();
    await late.sync();
    await early.sync();
    await expect.poll(async () => (await currentGame(a)).values).toEqual(expected);
    expect((await currentGame(b)).values).toEqual(expected);
    const start = Date.now();
    await finish(shifted.page);
    await expect.poll(() => Object.keys(server.user('anna').scores)).toHaveLength(1);
    await shifted.sync();
    const [score] = Object.values(server.user('anna').scores);
    expect(score.finished_at).toBeGreaterThanOrEqual(start - 1000);
    expect(score.finished_at).toBeLessThanOrEqual(Date.now() + 1000);
    expect(Math.abs((await currentGame(shifted.page)).lastMoveAt - score.finished_at - skew)).toBeLessThan(1000);
  });
}
