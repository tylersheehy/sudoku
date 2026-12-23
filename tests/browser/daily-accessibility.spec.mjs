import { test, expect } from './computers.mjs';

for (const theme of ['light', 'dark']) {
  test(`Daily keyboard and dialog focus at 400px in ${theme} mode`, async ({ computer, server }) => {
    const c = await computer();
    const page = await c.open('daily/daily.html');
    await page.setViewportSize({ width: 400, height: 580 });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const press = (key) => page.keyboard.press(key);
    const fits = async () => {
      expect(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('dialog[open], #boardScroll')]
        .filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.id || el.tagName))).toEqual([]);
    };
    await press('Tab');
    await expect(page.getByRole('link', { name: 'Home' })).toBeFocused();
    await press('Tab');
    const top = button('Sign in');
    await expect(top).toBeFocused();
    await press('Tab');
    if (theme === 'dark') await press('Enter');
    await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
    await press('Tab');
    await expect(page.getByRole('link', { name: 'Play Easy' })).toBeFocused();
    for (let i = 0; i < 6; i++) await press('Tab');
    await expect(button('Sign in to see the leaderboards')).toBeFocused();
    await fits();
    await press('Enter');
    const login = button('Sign in with Google');
    await expect(login).toBeFocused();
    await expect(login).toHaveAccessibleDescription(/replace/);
    await fits();
    await press('Enter');
    await expect(button('Choose a name')).toBeFocused();
    await press('Enter');
    const input = page.getByRole('textbox', { name: 'Name' });
    await expect(input).toBeFocused();
    await input.fill('!!');
    await press('Enter');
    await expect(input).toHaveAccessibleDescription(/Use 3 to 20/);
    await expect(input).toBeFocused();
    await fits();
    await input.fill('CloudPanda');
    await press('Enter');
    await expect(button('Change name')).toBeFocused();
    await press('Escape');
    const board = button('Easy leaderboard');
    const day = (await page.locator('.daily .btn').first().getAttribute('href')).match(/daily=(\d+)/)[1];
    const opponent = 'TwentyLetterNickname';
    server.users.set('other', { id: 2, nickname: opponent, scores: {
      [day + '-0']: { elapsed_ms: 4012000, hints_used: 1 },
    } });
    await board.focus();
    await press('Enter');
    const dialog = page.getByRole('dialog', { name: /Easy/ });
    await expect(dialog).toHaveCSS('color-scheme', theme);
    await expect(button('Close')).toBeFocused();
    const report = button('Report the name ' + opponent);
    await expect(report).toBeVisible();
    await page.evaluate((day) => chrome.storage.local.set({
      'sudoku.results.v1': { [day + '-0']: { state: 'waiting' } },
    }), day);
    await expect(page.locator('.daily .note')).toHaveCount(1);
    await press('Shift+Tab');
    await expect(report).toBeFocused();
    await press('Space');
    const reported = button('Reported the name ' + opponent);
    await expect(reported).toBeFocused();
    await expect(reported).toBeDisabled();
    await press('Enter');
    await fits();
    expect(server.requests.filter((r) => r.endsWith('/report'))).toHaveLength(1);
    await press('Escape');
    await expect(board).toBeFocused();
    const account = button('Your account, CloudPanda');
    await account.focus();
    await press('Enter');
    const remove = page.locator('#accountActions').getByRole('button', { name: 'Delete my account' });
    await remove.focus();
    await press('Enter');
    await expect(page.locator('#deleteDialog')).toHaveAccessibleDescription(/for good/);
    await expect(button('Keep my account')).toBeFocused();
    await fits();
    await press('Escape');
    await expect(remove).toBeFocused();
    await press('Enter');
    await press('Tab');
    await press('Enter');
    await expect(login).toBeFocused();
    await press('Escape');
    await expect(top).toBeFocused();
  });
}
