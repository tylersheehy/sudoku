// The toolbar icon, the lessons and the theme.
import { test, expect } from './extension.mjs';

test('the toolbar icon opens the home page once', async ({ context, worker }) => {
  // Playwright can't click Chrome's toolbar, so this sends the extension the same event.
  const click = () => worker.evaluate(() => chrome.action.onClicked.dispatch({}));
  const home = () => context.pages().filter((p) => p.url().endsWith('/home/home.html'));
  await click();
  await expect.poll(() => home().length).toBe(1);
  await expect(home()[0].locator('h1')).toHaveText('Sudoku for Fun');
  await click();
  await home()[0].waitForTimeout(1000);
  expect(home().length).toBe(1);
});

test('every lesson shows its example and exercise', async ({ open, photo }) => {
  const page = await open('learn/learn.html');
  const lessons = await page.evaluate(() => LESSONS.map((l) => ({ id: l.id, title: l.title })));
  expect(lessons).toHaveLength(13);
  for (const [n, l] of lessons.entries()) {
    if (n) await page.locator('#next').click();
    await expect(page.locator('#ltitle')).toHaveText(l.title);
    await expect(page.locator('#lb')).toBeVisible();
    if (l.id !== 'basics') {
      await page.locator('#steps [data-stage="2"]').click();
      await expect(page.locator('#explain')).not.toBeEmpty();
    }
    if (l.id === 'x-wing') await photo(page, 'the X-Wing lesson');
    if (l.id !== 'basics') {
      await page.locator('#tabTry').click();
      await expect(page.locator('#prompt')).not.toBeEmpty();
      await page.locator('#tabExample').click();
    }
  }
});

test('a lesson makes a new example and a practice puzzle', async ({ open, photo }) => {
  const page = await open('learn/learn.html#hidden-single');
  await expect(page.locator('#ltitle')).toHaveText('Hidden single');
  const before = await page.locator('#lb').textContent();
  await page.locator('#newEx').click();
  await expect.poll(() => page.locator('#lb').textContent(), { timeout: 20_000 }).not.toBe(before);
  await page.locator('#practice').click();
  await expect(page.locator('#practiceTag')).toContainText('Hidden single', { timeout: 30_000 });
  await photo(page, 'a practice puzzle');
});

test('the dark theme is remembered', async ({ open, photo }) => {
  const page = await open('home/home.html');
  await page.locator('.theme-btn').click();
  await photo(page, 'dark theme');
  await page.reload();
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');
});
