// Takes the Chrome Web Store screenshots (1280x800) of the real extension, with sample scores and progress.
// Usage: node tools/store-screenshots.mjs [output-directory]. Defaults to dist/screenshots/.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = process.argv[2] || path.join(root, 'dist/screenshots');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-shots-'));
fs.mkdirSync(out, { recursive: true });

const day = (n) => new Date(Date.now() - n * 86400000).toISOString();
const win = (id, diff, score, seconds, mistakes, hints, ago) => ({ id, diff, score, seconds, mistakes, hints, date: day(ago) });
const level = (started, solved, perfect, best, fastest, average) => ({ started, solved, perfect, best, fastest, totalTime: average * solved });
const sample = {
  'pencilmark.scores.v1': [win('a', 'evil', 1960, 1874, 1, 1, 2), win('b', 'expert', 1530, 1402, 0, 1, 4),
    win('c', 'hard', 1080, 893, 0, 0, 1), win('d', 'hard', 1026, 961, 1, 0, 6), win('e', 'medium', 795, 544, 0, 0, 3)],
  'pencilmark.stats.v1': { v: 2, levels: { easy: level(9, 9, 7, 540, 231, 312), medium: level(12, 11, 6, 795, 498, 640),
    hard: level(10, 7, 3, 1080, 893, 1120), expert: level(5, 3, 1, 1530, 1402, 1688), evil: level(3, 1, 0, 1960, 1874, 1874) } },
  'sudoku.learn.v1': { 'basics': true, 'naked-single': true, 'hidden-single': true, 'pointing': true, 'claiming': true },
};

const context = await chromium.launchPersistentContext(profile, {
  channel: 'chromium', viewport: { width: 1280, height: 800 },
  args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`],
});
try {
  await context.setOffline(true);
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  await worker.evaluate((data) => chrome.storage.local.set(data), sample);
  const page = await context.newPage();
  const go = async (file) => {
    await page.goto('about:blank'); // so that a change after the # also loads the page again
    await page.goto(`chrome-extension://${new URL(worker.url()).host}/${file}`);
  };
  const ready = () => page.waitForFunction(() => typeof S !== 'undefined' && !S.busy, null, { timeout: 30000 });
  const shoot = async (name) => {
    await page.mouse.move(0, 0);
    await page.screenshot({ path: path.join(out, name + '.png') });
    console.log(path.join(out, name + '.png'));
  };

  // Today's Easy daily, solved in 5:12, so the daily page shows a result.
  const finish = new Date();
  finish.setUTCHours(12, 0, 0, 0); // Both times belong to the same puzzle even just after midnight.
  await page.clock.setFixedTime(finish.getTime() - 312000);
  await go('daily/daily.html');
  const today = await page.evaluate(() => today());
  await go(`game/game.html#daily=${today}-easy`);
  await ready();
  await page.clock.setFixedTime(finish);
  await page.evaluate(() => { S.puzzle.forEach((v, i) => { if (!v) act('enter', i, S.solution[i]); }); });

  // A Hard game in progress, with notes and a selected cell.
  await go('game/game.html#new=hard');
  await ready();
  await page.evaluate(() => {
    const open = S.puzzle.flatMap((v, i) => (v ? [] : [i]));
    open.filter((_, k) => k % 3 === 0).forEach((i) => act('enter', i, S.solution[i]));
    const candidates = (i) => [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => !PEERS[i].some((k) => S.values[k] === d));
    const left = open.filter((i) => !S.values[i]);
    left.filter((_, k) => k % 2 === 0).forEach((i) => candidates(i).slice(0, 4).forEach((d) => act('note', i, d)));
    for (let k = 0; k < 427; k++) engineAct('tick', -1, 1);
    clearTimeout(gainTimer);
    $('#gain').textContent = '';
    S.sel = left.find((i) => ROW[i] > 2 && COL[i] > 2) ?? left[0];
    sync(); render(); save();
  });
  await shoot('1-game');
  await go('daily/daily.html');
  await page.locator('.daily .won').waitFor();
  await shoot('2-daily-puzzles');
  await go('learn/learn.html#x-wing');
  await page.locator('#steps [data-stage="2"]').click();
  await shoot('3-lesson');
  await go('home/home.html');
  await page.locator('#scoreList .sc').first().waitFor();
  await shoot('4-home');
  await go('stats/stats.html');
  await page.locator('.tile').first().waitFor();
  await shoot('5-statistics');

  await go('home/home.html');
  await page.locator('.account-btn').click();
  await page.getByRole('button', { name: 'Sign in with Google' }).waitFor();
  await shoot('6-sign-in');

  // Only this page sees the invented account. Never sign the worker in or ask it for a leaderboard.
  await page.addInitScript(() => {
    if (location.pathname !== '/daily/daily.html') return;
    const entries = [
      ['MapleFox', 258], ['BlueOrbit', 287], ['PocketOwl', 312], ['MintComet', 356],
      ['AmberKite', 401], ['LittleLynx', 433], ['CloudBean', 294, 1], ['StarPuff', 341, 1],
    ].map(([nickname, seconds, hints_used = 0], i) => ({
      user_id: i + 1, rank: i + 1, nickname, hints_used, elapsed_ms: seconds * 1000,
    }));
    const me = entries[2];
    const read = chrome.storage.local.get.bind(chrome.storage.local);
    chrome.storage.local.get = async (key) => {
      if (key === 'sudoku.account.v1') return { [key]: { token: true, nickname: me.nickname } };
      if (key === 'sudoku.results.v1') return {};
      return read(key);
    };
    chrome.runtime.sendMessage = async ({ cloud }) => ({
      ok: true, data: cloud === 'leaderboard' ? { entries, me } : null,
    });
  });
  await go('daily/daily.html');
  await page.getByRole('button', { name: 'Easy leaderboard' }).click();
  await page.locator('#boardRows .mine').getByText('PocketOwl (you)').waitFor();
  await page.waitForFunction(() => document.querySelector('.daily .won')?.textContent.includes('05:12')
    && document.querySelector('#boardRows .mine')?.textContent.includes('05:12'));
  await shoot('7-leaderboard');
} finally {
  await context.close();
  fs.rmSync(profile, { recursive: true, force: true });
}
