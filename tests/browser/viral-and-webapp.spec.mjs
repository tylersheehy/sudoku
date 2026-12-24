// Viral sharing, friend challenges, digit-lock fast fill, and standalone web app mode.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test as baseTest, expect, chromium } from '@playwright/test';
import { test as extTest, newGame, currentGame, gameReady, cell, openCells } from './extension.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));

extTest('viral sharing, friend challenge race, digit lock and remaining counts work in the extension', async ({ open, context, photo }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await open('home/home.html');
  const g = await newGame(page, 'easy');
  const empty = openCells(g);
  const firstCell = empty[0];
  const digit = g.solution[firstCell];

  // Remaining count renders via data-left without altering button textContent.
  const padBtn = page.locator(`#pad [data-d="${digit}"]`);
  await expect(padBtn).toHaveText(String(digit));
  const beforeLeft = Number(await padBtn.getAttribute('data-left'));
  expect(beforeLeft).toBeGreaterThan(0);

  // Double-click digit to lock it, then click an open cell to place immediately.
  await padBtn.dblclick();
  await expect(padBtn).toHaveClass(/locked/);
  await cell(page, firstCell).click();
  await expect(cell(page, firstCell).locator('.v')).toHaveText(String(digit));
  await expect(page.locator(`#pad [data-d="${digit}"]`)).toHaveAttribute('data-left', beforeLeft === 1 ? '' : String(beforeLeft - 1));

  // Clear digit lock with Escape, let the clock reach at least 1s, then finish the board.
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await currentGame(page)).seconds).toBeGreaterThanOrEqual(1);
  const rest = empty.slice(1);
  const last = rest.pop();
  await page.evaluate((cells) => cells.forEach((i) => act('enter', i, S.solution[i])), rest);
  await cell(page, last).click();
  await page.keyboard.press('Digit' + g.solution[last]);

  await expect(page.locator('#banner')).toContainText('Solved in');
  await expect(page.locator('#shareBar')).toBeVisible();
  await photo(page, 'solved with share bar');

  // Share result copies a spoiler-free challenge summary.
  await page.locator('#shareSolveBtn').click();
  await expect(page.locator('#shareStatus')).toContainText('copied');
  const sharedText = await page.evaluate(() => navigator.clipboard.readText());
  expect(sharedText).toContain('Easy');

  // Challenge a friend copies a challenge code that opens the exact same puzzle.
  await page.locator('#challengeBtn').click();
  await expect(page.locator('#shareStatus')).toContainText('Challenge copied');
  const challengeText = await page.evaluate(() => navigator.clipboard.readText());
  const code = /Challenge code:\s*([A-Za-z0-9]+)/.exec(challengeText)?.[1];
  expect(code).toBeTruthy();

  const friend = await open(`game/game.html#challenge=${code}`);
  await gameReady(friend);
  const fg = await currentGame(friend);
  expect(fg.puzzle).toEqual(g.puzzle);
  await expect(friend.locator('#practiceTag')).toContainText('Friend challenge');
  await expect(friend.locator('#practiceTag')).toContainText('Time to beat');
  await photo(friend, 'friend challenge board');

  // Solve friend challenge and verify comparison banner appears.
  const fEmpty = openCells(fg);
  const fLast = fEmpty.pop();
  await friend.evaluate((cells) => cells.forEach((i) => act('enter', i, S.solution[i])), fEmpty);
  await cell(friend, fLast).click();
  await friend.keyboard.press('Digit' + fg.solution[fLast]);
  await expect(friend.locator('#challengeResult')).toBeVisible();
});

extTest('home page Friend challenge dialog validates and opens a challenge code', async ({ open }) => {
  const page = await open('home/home.html');
  const g = await newGame(page, 'easy');
  const code = await page.evaluate(() => {
    const ptr = rulesWasm._malloc(256);
    const cluesPtr = ptr;
    const outPtr = ptr + 128;
    rulesWasm.HEAPU8.set(S.puzzle, cluesPtr);
    const n = rulesWasm._rules_encode_challenge(0, cluesPtr, 95, outPtr, 128);
    const text = new TextDecoder().decode(rulesWasm.HEAPU8.subarray(outPtr, outPtr + n));
    rulesWasm._free(ptr);
    return text;
  });

  await page.goto(new URL('../home/home.html', page.url()).href);
  await page.locator('#challengeOpenBtn').click();
  await expect(page.locator('#challengeMenu')).toBeVisible();
  await page.locator('#challengeInput').fill(code);
  await page.getByRole('button', { name: 'Start challenge' }).click();
  await expect(page).toHaveURL(new RegExp(`game/game\\.html#challenge=${code}`));
  await gameReady(page);
  expect((await currentGame(page)).puzzle).toEqual(g.puzzle);
});

// Helper: lightweight static server using the exact MIME types as tools/web-server.mjs on an ephemeral port.
function startStaticServer() {
  const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.wasm': 'application/wasm',
  };
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      if (reqPath === '/favicon.ico') { res.writeHead(204).end(); return; }
      const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
      const full = path.resolve(ROOT, rel);
      if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404).end('Not found');
        return;
      }
      const ext = path.extname(full).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(full).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({ server: srv, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

baseTest('standalone web app runs outside Chrome extension using localStorage and WASM', async () => {
  const { server, baseUrl } = await startStaticServer();
  const browser = await chromium.launch({ channel: 'chromium' });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${m.text()} (${m.location()?.url || ''})`); });

  try {
    await page.goto(baseUrl + '/');
    await expect(page).toHaveURL(/\/home\/home\.html$/);
    await expect(page.locator('main h1')).toHaveText('Sudoku for Fun');
    expect(await page.evaluate(() => typeof chrome === 'undefined' || !chrome?.storage)).toBe(true);

    // Start a game in standalone web mode, place a digit, reload and verify localStorage persistence.
    await page.locator('#newBtn').click();
    await page.locator('#newMenu button[value="easy"]').click();
    await expect(page).toHaveURL(/\/game\/game\.html/);
    await gameReady(page);
    const g = await currentGame(page);
    const [target] = openCells(g);
    await cell(page, target).click();
    await page.keyboard.press('Digit' + g.solution[target]);
    await expect(cell(page, target).locator('.v')).toHaveText(String(g.solution[target]));
    await expect.poll(() => page.evaluate(() => !!localStorage.getItem('sudoku.game.v2'))).toBe(true);

    await page.reload();
    await gameReady(page).catch(() => {});
    const resume = page.locator('#veilActions [data-act="resume"]');
    if (await resume.isVisible()) await resume.click();
    await expect(cell(page, target).locator('.v')).toHaveText(String(g.solution[target]));

    // Daily and Ranked pages load cleanly in standalone mode.
    await page.goto(baseUrl + '/daily/daily.html');
    await expect(page.locator('main h1')).toHaveText('Daily puzzle');
    await expect(page.locator('#week li')).toHaveCount(7);

    await page.goto(baseUrl + '/ranked/ranked.html');
    await expect(page.locator('main h1')).toHaveText('Ranked');
    await expect(page.locator('#ladder li')).toHaveCount(8);

    // Narrow mobile layout check (400px).
    await page.setViewportSize({ width: 400, height: 760 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400);
    // Ignore expected network errors when reaching the live server from offline Playwright sandbox.
    const unexpected = errors.filter((e) => !/sudoku-for-fun\.duckdns\.org|Failed to fetch|net::ERR_/i.test(e));
    expect(unexpected).toEqual([]);
  } finally {
    await browser.close();
    server.close();
  }
});
