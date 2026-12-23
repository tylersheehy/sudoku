import { test, expect, signIn, openAccount, closeAccount } from './computers.mjs';

for (const theme of ['light', 'dark']) {
  test(`Daily page keyboard and focus at 400px in ${theme} mode`, async ({ computer, server }) => {
    const c = await computer();
    const page = await c.open('daily/daily.html');
    await page.setViewportSize({ width: 400, height: 580 });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const press = (key) => page.keyboard.press(key);
    const fits = async () => {
      expect(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('dialog[open], #board')]
        .filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.id || el.tagName))).toEqual([]);
    };
    await expect(page.locator('#play')).toBeVisible(); // it can't be reached before it knows today's puzzle
    await press('Tab');
    await expect(page.getByRole('link', { name: 'Home' })).toBeFocused();
    await press('Tab');
    const top = button('Sign in');
    await expect(top).toBeFocused();
    await press('Tab');
    if (theme === 'dark') await press('Enter');
    await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
    await press('Tab');
    await expect(page.getByRole('link', { name: "Play today's puzzle" })).toBeFocused();
    await press('Tab');
    await expect(button('Sign in to see the leaderboard')).toBeFocused();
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
    await expect(button('Your account, CloudPanda')).toBeFocused(); // the link that opened the window has gone
    const today = page.locator('#today');
    await expect(today.locator('.btn')).toHaveAttribute('href', /daily=/); // filled in once the page has read storage
    const day = (await today.locator('.btn').getAttribute('href')).match(/daily=(\d+)/)[1];
    const puzzle = `${day}-${['easy', 'medium', 'hard', 'expert', 'evil'].indexOf(await today.getAttribute('data-level'))}`;
    const setResult = (result) => page.evaluate(([k, r]) => chrome.storage.local.set({ 'sudoku.results.v1': { [k]: r } }), [puzzle, result]);
    await expect(page.locator('#boardText')).toHaveText('Nobody is on the leaderboard yet.');
    const opponent = 'TwentyLetterNickname', me = [...server.users.values()][0];
    server.users.set('other', { id: 2, nickname: opponent, scores: { [puzzle]: { elapsed_ms: 4012000, hints_used: 1 } } });
    await setResult({ state: 'waiting' });
    await expect(today.locator('.note')).toContainText('once the server can be reached');
    // The player's own time reaches the server, so the list is loaded again.
    me.scores[puzzle] = { elapsed_ms: 3012000, hints_used: 0 };
    await setResult({ state: 'sent', result: { ranked: true } });
    const table = page.getByRole('table', { name: "Today's leaderboard" });
    await expect(table.locator('.mine')).toContainText('CloudPanda (you)');
    await expect(today.locator('.note')).toBeHidden();
    const report = button('Report the name ' + opponent);
    await today.locator('.btn').focus();
    await press('Tab');
    await expect(report).toBeFocused();
    await press('Space');
    const reported = button('Reported the name ' + opponent);
    await expect(reported).toBeFocused();
    await expect(reported).toBeDisabled();
    await press('Enter');
    await fits();
    expect(server.requests.filter((r) => r.endsWith('/report'))).toHaveLength(1);
    // Loading the list again keeps the focus and the used button.
    me.scores[puzzle].elapsed_ms = 2012000;
    await setResult({ state: 'waiting' });
    await setResult({ state: 'sent', result: { ranked: true } });
    await expect(table.locator('.mine')).toContainText('33:32');
    await expect(reported).toBeFocused();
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

test("the player's own row shows below the top 50, and a name is asked for", async ({ computer, server }) => {
  const c = await computer();
  const page = await c.open('daily/daily.html');
  const today = page.locator('#today');
  await expect(today.locator('.btn')).toHaveAttribute('href', /daily=/);
  const day = (await today.locator('.btn').getAttribute('href')).match(/daily=(\d+)/)[1];
  const puzzle = `${day}-${['easy', 'medium', 'hard', 'expert', 'evil'].indexOf(await today.getAttribute('data-level'))}`;
  await expect(page.locator('#boardHint')).toBeVisible();
  await expect(page.locator('#nameHint')).toBeHidden();
  expect(server.requests).toEqual([]); // guests send nothing
  await signIn(page);
  await expect(page.locator('#boardHint')).toBeHidden();
  await expect(page.locator('#nameHint')).toContainText('Pick a name');
  await expect(page.locator('#boardText')).toHaveText('Nobody is on the leaderboard yet.');
  for (let i = 0; i < 50; i++) server.users.set('p' + i, { id: 100 + i, nickname: 'Player ' + i, scores: { [puzzle]: { elapsed_ms: 300000 + i * 1000, hints_used: 0 } } });
  // The stand-in server sends everyone; the real one sends the top 50 and the player's own row.
  await c.worker.evaluate(() => {
    const send = self.fetch;
    self.fetch = async (url, options) => {
      const reply = await send(url, options);
      if (!String(url).includes('/v1/leaderboard?')) return reply;
      const board = await reply.json();
      return new Response(JSON.stringify({ ...board, entries: board.entries.slice(0, 50) }), { status: 200, headers: reply.headers });
    };
  });
  const me = server.user('anna');
  me.scores[puzzle] = { elapsed_ms: 900000, hints_used: 3 };
  await openAccount(page);
  await page.getByRole('button', { name: 'Choose a name' }).last().click();
  await page.locator('#nameInput').fill('Anna');
  await page.getByRole('button', { name: 'Save name' }).click();
  await closeAccount(page);
  await expect(page.locator('#boardRows tr')).toHaveCount(51);
  await expect(page.locator('#boardRows tr').last()).toHaveText('51Anna (you)315:00');
  await expect(page.locator('#boardRows .mine')).toHaveCount(1);
  await expect(page.locator('#nameHint')).toBeHidden();
  await openAccount(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.locator('#boardRows tr')).toHaveCount(0);
  await expect(page.locator('#boardHint')).toBeVisible();
});
