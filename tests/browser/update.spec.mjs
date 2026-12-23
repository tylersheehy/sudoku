// New files on disk while Chrome still uses the settings of an older version. This happens to a copy loaded with
// "Load unpacked" when the project is updated.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, chromium } from '@playwright/test';

const root = path.resolve(process.env.EXTENSION_DIR || fileURLToPath(new URL('../..', import.meta.url)));
const PARTS = ['manifest.json', 'background', 'home', 'game', 'daily', 'ranked', 'settings', 'learn', 'stats', 'shared', 'icons'];

test('an update that Chrome has not applied is explained', async ({}, testInfo) => {
  const folder = testInfo.outputPath('extension');
  for (const part of PARTS) fs.cpSync(path.join(root, part), path.join(folder, part), { recursive: true });
  const file = path.join(folder, 'manifest.json'), current = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(current), content_security_policy: undefined }));
  const context = await chromium.launchPersistentContext(testInfo.outputPath('profile'), {
    channel: 'chromium', args: [`--disable-extensions-except=${folder}`, `--load-extension=${folder}`],
  });
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const address = `chrome-extension://${new URL(worker.url()).host}/game/game.html`;
    fs.writeFileSync(file, current);
    const page = await context.newPage();
    await page.goto(address);
    await expect(page.locator('#veilTitle')).toHaveText('One more step to update');
    await testInfo.attach('an unfinished update', { body: await page.screenshot(), contentType: 'image/png' });
    const opened = context.waitForEvent('page');
    await page.getByRole('button', { name: 'Open the extensions page' }).click();
    await expect(await opened).toHaveURL(/^chrome:\/\/extensions/);
  } finally {
    await context.close();
  }
});
