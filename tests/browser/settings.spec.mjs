// The Settings page: account, keyboard shortcuts and board options.
import { test, expect } from './computers.mjs';

const PREFERENCES = 'sudoku.preferences.v1';

test('change, refuse, cancel and reset keyboard shortcuts', async ({ computer }) => {
  const c = await computer(), page = await c.open('settings/settings.html');
  const undo = page.locator('[data-action="undo"]');
  await expect(undo).toHaveText('Z');
  await undo.click();
  await expect(undo).toHaveText('Press a letter');
  await page.keyboard.press('h');
  await expect(page.locator('#keysStatus')).toContainText('H is already used for Hint');
  await page.keyboard.press('5');
  await expect(page.locator('#keysStatus')).toContainText('Only the letters');
  await page.keyboard.press('q');
  await expect(undo).toHaveText('Q');
  await expect.poll(async () => (await c.saved(PREFERENCES))?.keys.undo).toBe('q');
  await undo.press('Enter');
  await page.keyboard.press('Escape');
  await expect(undo).toHaveText('Q');
  await page.reload();
  await expect(undo).toHaveText('Q');
  await page.getByRole('button', { name: 'Use the original keys' }).click();
  await expect(undo).toHaveText('Z');
});

test('options and theme are remembered, and damaged settings fall back to the defaults', async ({ computer, photo }) => {
  const c = await computer(), page = await c.open('settings/settings.html');
  const clock = page.getByRole('switch', { name: 'Show the clock while playing' });
  await expect(clock).toBeChecked();
  await clock.press('Space');
  await expect.poll(async () => (await c.saved(PREFERENCES))?.showClock).toBe(false);
  await page.getByRole('radio', { name: 'Dark' }).check();
  await page.reload();
  await expect(clock).not.toBeChecked();
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');
  await photo(page, 'dark');
  await page.locator('.theme-btn').click();
  await expect(page.getByRole('radio', { name: 'Paper' })).toBeChecked();
  await c.worker.evaluate((k) => chrome.storage.local.set({ [k]: { showClock: 'no', keys: { undo: 'x', erase: 'x' } } }), PREFERENCES);
  await expect(clock).toBeChecked();
  await expect(page.locator('[data-action="undo"]')).toHaveText('Z');
});

test('the account is managed on the page', async ({ computer, server, photo }) => {
  const c = await computer(), page = await c.open('settings/settings.html');
  await expect(page.locator('#rankLine')).toBeHidden();
  expect(server.requests).toEqual([]); // nothing is sent for a guest
  await photo(page, 'guest');
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  await expect(page.locator('#accountStatus')).toHaveText('You are signed in.');
  await page.getByRole('button', { name: 'Choose a name' }).click();
  await page.locator('#nameInput').fill('Owl');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.locator('#accountText')).toContainText('name is Owl.');
  await c.worker.evaluate(() => chrome.storage.local.set({ 'sudoku.rank.v1': { points: 740 } }));
  await expect(page.locator('#rankLine')).toContainText('Gold II');
  await photo(page, 'signed in');
  await page.setViewportSize({ width: 400, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400);
  await photo(page, 'narrow');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.locator('#deleteDialog').getByRole('button', { name: 'Delete my account' }).click();
  await expect(page.locator('#accountStatus')).toHaveText('Your account was deleted.');
  await expect(page.locator('#rankLine')).toBeHidden();
});
