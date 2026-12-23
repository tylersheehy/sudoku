// Starts Chromium with the extension installed in a fresh profile, films the test, and fails it if any page
// reports an error. Set EXTENSION_DIR to test an unzipped package instead of the project folder.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test as base, chromium, expect } from '@playwright/test';

const root = fileURLToPath(new URL('../..', import.meta.url));
const extension = path.resolve(root, process.env.EXTENSION_DIR || '.');
const size = { width: 1280, height: 800 };

export const test = base.extend({
  // Errors a test causes on purpose, as regular expressions: test.use({ expectedErrors: [/.../] }).
  expectedErrors: [[], { option: true }],
  context: async ({ expectedErrors }, use, testInfo) => {
    const context = await chromium.launchPersistentContext(testInfo.outputPath('profile'), {
      channel: 'chromium', // the full browser: the lightweight one can't load extensions
      viewport: size,
      recordVideo: { dir: testInfo.outputPath('video'), size },
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    const errors = [];
    context.on('weberror', (e) => errors.push(e.error().stack || String(e.error())));
    context.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    context.on('requestfailed', (r) => { if (r.failure()?.errorText !== 'net::ERR_ABORTED') errors.push('Failed to load ' + r.url()); });
    const videos = [];
    context.on('page', (p) => videos.push(p.video()));
    await use(context);
    await context.close(); // also finishes the videos
    for (const [i, v] of videos.entries()) if (v) await testInfo.attach(`video ${i + 1}`, { path: await v.path(), contentType: 'video/webm' });
    expect(errors.filter((e) => !expectedErrors.some((x) => x.test(e))), 'errors reported by the pages').toEqual([]);
  },
  worker: async ({ context }, use) => {
    await use(context.serviceWorkers()[0] || await context.waitForEvent('serviceworker'));
  },
  // Opens a page of the extension, such as open('home/home.html').
  open: async ({ context, worker }, use) => {
    const id = new URL(worker.url()).host;
    await use(async (file) => {
      const page = await context.newPage();
      await page.goto(`chrome-extension://${id}/${file}`);
      return page;
    });
  },
  // Adds a named screenshot to the report.
  photo: async ({}, use, testInfo) => {
    await use(async (page, name) => testInfo.attach(name, { body: await page.screenshot(), contentType: 'image/png' }));
  },
});
export { expect };

// Starts a new game from the home page's menu and returns it, including the solution.
export async function newGame(page, level) {
  await page.locator('#newBtn').click();
  await page.locator(`#newMenu button[value="${level}"]`).click();
  await expect(page).toHaveURL(/game\/game\.html/);
  await gameReady(page);
  const g = await currentGame(page);
  expect(g.diff).toBe(level);
  return g;
}
// S doesn't exist until the page's scripts have loaded.
export const gameLoaded = (page) => page.waitForFunction(() => typeof S !== 'undefined' && !S.busy, null, { timeout: 30_000 });
export async function gameReady(page) {
  await gameLoaded(page);
  await expect(page.locator('#veil')).toBeHidden();
}
// The game page's own record of the game (S in game/game-rules.js).
export const currentGame = (page) => page.evaluate(() => S);
// Waits until the last move is in Chrome's storage.
export const gameSaved = (page) => expect.poll(() => page.evaluate(async () => {
  const key = S.ranked ? 'sudoku.ranked.v1' : saveKey(S.diff, S.day);
  return (await chrome.storage.local.get(key))[key]?.state === engineSave();
})).toBe(true);
export const stored = (page, key) => page.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key);
export const cell = (page, i) => page.locator(`#board [data-i="${i}"]`);
export const openCells = (g) => g.puzzle.flatMap((v, i) => (v ? [] : [i]));
export const wrongDigit = (g, i) => (g.solution[i] % 9) + 1;
