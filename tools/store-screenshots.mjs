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

  // Today's daily puzzle, solved in 5:12, so the daily page shows a result.
  const finish = new Date();
  finish.setUTCHours(12, 0, 0, 0); // Both times belong to the same puzzle even just after midnight.
  await page.clock.setFixedTime(finish.getTime() - 312000);
  await go('daily/daily.html');
  const puzzle = await page.evaluate(() => `${today()}-${dailyLevel(today())}`);
  await go(`game/game.html#daily=${puzzle}`);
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
  await page.locator('#state.won').waitFor();
  await shoot('2-daily-puzzles');
  await go('learn/learn.html#x-wing');
  await page.locator('#steps [data-stage="2"]').click();
  await shoot('3-lesson');
  await go('stats/stats.html');
  await page.locator('.tile').first().waitFor();
  await shoot('5-statistics');

  await go('home/home.html');
  await page.locator('.account-btn').click();
  await page.getByRole('button', { name: 'Sign in with Google' }).waitFor();
  await shoot('6-sign-in');

  // Only these pages see the invented account and players. Never sign the worker in or ask it for a leaderboard.
  await page.addInitScript(() => {
    const folder = location.pathname.split('/')[1];
    if (!['home', 'daily', 'ranked'].includes(folder)) return;
    const people = (list, make) => list.map(([nickname, ...rest], i) => ({ user_id: nickname.length * 100 + i, rank: i + 1, nickname, ...make(rest) }));
    const daily = people([['MapleFox', 258], ['BlueOrbit', 287], ['PocketOwl', 312], ['MintComet', 356],
      ['AmberKite', 401], ['LittleLynx', 433], ['CloudBean', 294, 1], ['StarPuff', 341, 1]],
    ([seconds, hints_used = 0]) => ({ hints_used, elapsed_ms: seconds * 1000 }));
    const ladder = people([['MapleFox', 2415, 214], ['QuietHeron', 1930, 171], ['BlueOrbit', 1655, 140], ['AmberKite', 1290, 118],
      ['LittleLynx', 1045, 83], ['PocketOwl', 760, 41], ['MintComet', 540, 30], ['StarPuff', 385, 22], ['CloudBean', 120, 6]],
    ([points, wins]) => ({ points, wins }));
    const own = (list) => list.find((e) => e.nickname === 'PocketOwl');
    const player = { points: 760, best: 815, wins: 41, losses: 17, streak: 3, placements_left: 0, difficulty: 2, target_ms: 840000, loss: 12 };
    const recent = [[true, 34, 512], [true, 26, 688], [true, 22, 751], [false, -12, 640], [true, 31, 547]].map(([won, change, seconds], i) => ({
      difficulty: 2, won, change, reason: won ? 'solved' : 'mistakes', elapsed_ms: seconds * 1000, finished_at: Date.now() - i * 50000000,
    }));
    const day = new Date().toISOString().slice(0, 10).replaceAll('-', '');
    const invented = {
      'sudoku.account.v1': { token: true, id: own(ladder).user_id, nickname: 'PocketOwl' },
      'sudoku.results.v1': {}, 'sudoku.rank.v1': player, 'sudoku.daily-streak.v1': { day: +day, count: 6, best: 11 },
    };
    const replies = { leaderboard: { entries: daily, me: own(daily) }, ranked: { entries: ladder, me: own(ladder), player, playing: false, recent } };
    const read = chrome.storage.local.get.bind(chrome.storage.local);
    chrome.storage.local.get = async (key) => (Object.hasOwn(invented, key) ? { [key]: invented[key] } : read(key));
    chrome.runtime.sendMessage = async ({ cloud }) => ({ ok: true, data: replies[cloud] ?? null });
  });
  await go('home/home.html');
  await page.locator('#leaders .mine').waitFor();
  await page.locator('#scoreList .sc').first().waitFor();
  await shoot('4-home');
  await go('daily/daily.html');
  await page.locator('#boardRows .mine').getByText('PocketOwl (you)').waitFor();
  await page.waitForFunction(() => document.querySelector('#state.won')?.textContent.includes('05:12')
    && document.querySelector('#boardRows .mine')?.textContent.includes('05:12'));
  await page.locator('#board').scrollIntoViewIfNeeded();
  await shoot('7-leaderboard');
  await go('ranked/ranked.html');
  await page.locator('#boardRows .mine').waitFor();
  await shoot('8-ranked');
} finally {
  await context.close();
  fs.rmSync(profile, { recursive: true, force: true });
}
