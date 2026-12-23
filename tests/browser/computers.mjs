// Runs the extension on one or more "computers" (separate Chromium profiles) that share a stand-in server.
// Signing in with Google is faked, because the real thing needs a person and a real account.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { test as base, chromium, expect } from '@playwright/test';
import { startFakeServer } from './fake-server.mjs';

const root = process.env.EXTENSION_DIR || fileURLToPath(new URL('../..', import.meta.url));
const PARTS = ['manifest.json', 'background', 'home', 'game', 'daily', 'ranked', 'settings', 'learn', 'stats', 'settings', 'shared', 'icons'];

// Every computer gets the same extension ID, as with the real extension. Chrome works it out from a public key.
const key = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'der' });
const extensionId = [...createHash('sha256').update(key).digest('hex').slice(0, 32)].map((c) => 'abcdefghijklmnop'[parseInt(c, 16)]).join('');
export const extensionOrigin = 'chrome-extension://' + extensionId;

export const test = base.extend({
  server: async ({}, use) => {
    const server = await startFakeServer();
    await use(server);
    await server.stop();
  },
  // computer({ google: 'anna' }) starts one. `google` is the account chosen when signing in; '' means cancelled.
  computer: async ({ server }, use, testInfo) => {
    const contexts = [], errors = [];
    await use(async ({ google = 'anna' } = {}) => {
      const name = 'computer-' + (contexts.length + 1);
      const folder = testInfo.outputPath(name, 'extension');
      for (const part of PARTS) fs.cpSync(path.join(root, part), path.join(folder, part), { recursive: true });
      const manifest = path.join(folder, 'manifest.json');
      fs.writeFileSync(manifest, JSON.stringify({ ...JSON.parse(fs.readFileSync(manifest, 'utf8')), key: key.toString('base64') }));
      fs.writeFileSync(path.join(folder, 'background/server-address.js'), `const SERVER = '${server.address}';
chrome.identity.getAuthToken = async () => {
  if (!'${google}') throw new Error('The user did not approve access.');
  return { token: '${google}' };
};\n`);
      const context = await chromium.launchPersistentContext(testInfo.outputPath(name, 'profile'), {
        channel: 'chromium', viewport: { width: 1280, height: 800 },
        args: [`--disable-extensions-except=${folder}`, `--load-extension=${folder}`],
      });
      contexts.push(context);
      context.on('weberror', (e) => errors.push(`${name}: ${e.error().stack || e.error()}`));
      context.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
      const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
      return {
        context, worker,
        open: async (file) => {
          const page = await context.newPage();
          await page.goto(`${extensionOrigin}/${file}`);
          return page;
        },
        // What Chrome's storage holds, and syncing now instead of in half a minute.
        saved: (key) => worker.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key),
        sync: () => worker.evaluate(() => inTurn(catchUp)),
      };
    });
    for (const c of contexts) await c.close();
    // Closing Chrome can interrupt a page that is still reading storage.
    expect(errors.filter((e) => !e.includes('The browser is shutting down.')), 'errors reported by the pages').toEqual([]);
  },
  photo: async ({}, use, testInfo) => {
    await use(async (page, name) => testInfo.attach(name, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' }));
  },
});
export { expect };

// The account window opens from the button at the top of the home page and the Daily puzzles page.
export async function openAccount(page) {
  await page.locator('.account-btn').click();
  await expect(page.locator('#accountDialog')).toBeVisible();
}
export async function closeAccount(page) {
  await page.locator('#accountClose').click();
  await expect(page.locator('#accountDialog')).toBeHidden();
}
export async function signIn(page) {
  await openAccount(page);
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  await expect(page.locator('#accountStatus')).toHaveText('You are signed in.');
  await closeAccount(page);
}
