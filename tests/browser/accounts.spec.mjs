// Signing in, the leaderboard name, daily results and deleting the account, against a stand-in server.
import { test, expect, signIn, openAccount, closeAccount } from './computers.mjs';
import { currentGame, gameReady, cell, openCells } from './extension.mjs';

async function solveDaily(page, level) {
  await page.locator(`.daily[data-level="${level}"] .btn`).click();
  await gameReady(page);
  const g = await currentGame(page), open = openCells(g), last = open.pop();
  // Clicking every cell is tested in daily.spec.mjs. Here only the last move is made by hand, to save time.
  await page.evaluate((cells) => cells.forEach((i) => act('enter', i, S.solution[i])), open);
  await cell(page, last).click();
  await page.keyboard.press('Digit' + g.solution[last]);
  await expect(page.locator('#banner')).toContainText('Daily puzzle solved in');
  await page.locator('#practiceTag a').click();
}
const row = (page, level) => page.locator(`.daily[data-level="${level}"]`);
async function chooseName(page, name) {
  await openAccount(page);
  await page.getByRole('button', { name: /Choose a name|Change name/ }).click();
  await page.locator('#nameInput').fill(name);
  await page.getByRole('button', { name: 'Save name' }).click();
}

test('nothing is sent to the server before signing in', async ({ computer, server }) => {
  const { open, sync } = await computer();
  const page = await open('daily/daily.html');
  await solveDaily(page, 'easy');
  await open('home/home.html');
  await sync();
  expect(server.requests).toEqual([]);
});

test('everyone starts as a guest, and can sign in from the home page', async ({ computer, server, photo }) => {
  const c = await computer();
  const page = await c.open('home/home.html');
  await expect(page.locator('#guest')).toHaveText('Playing as a guest');
  await photo(page, '1 a guest');
  await openAccount(page);
  await photo(page, '2 signing in');
  await page.getByRole('button', { name: 'Keep playing as a guest' }).click();
  expect(server.requests).toEqual([]);
  await signIn(page);
  await expect(page.locator('#guest')).toBeHidden();
  await chooseName(page, 'TwentyLetterNickname'); // the longest allowed
  await expect(page.locator('#accountStatus')).toHaveText('Your name was saved.');
  await photo(page, '3 the account');
  await closeAccount(page);
  await expect(page.getByRole('button', { name: 'Your account, TwentyLetterNickname' })).toBeVisible();
  await photo(page, '4 signed in');
  const daily = await c.open('daily/daily.html');
  await expect(daily.locator('.account-btn')).toHaveText('TwentyLetterNickname');
  await daily.setViewportSize({ width: 400, height: 700 });
  expect(await daily.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400);
  await photo(daily, '5 narrow daily page');
  await expect(daily.locator('#boardHint')).toBeHidden();
  server.sessions.clear();
  await c.sync();
  await expect(page.locator('#guest')).toHaveText('Signed out. Syncing has stopped.');
  await page.setViewportSize({ width: 400, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400);
  await photo(page, '6 narrow home page');
});

test('sign in, choose a name and see the leaderboard', async ({ computer, server, photo }) => {
  const anna = await computer({ google: 'anna' });
  const page = await anna.open('daily/daily.html');
  await photo(page, '1 signed out');
  await solveDaily(page, 'easy'); // before signing in: sent afterwards
  await signIn(page);
  await expect.poll(() => Object.keys(server.user('anna').scores).length).toBe(1);
  await chooseName(page, 'a!');
  await expect(page.locator('#nameError')).toContainText('3 to 20');
  await photo(page, '2 a name that is not allowed');
  await page.locator('#nameInput').fill('Anna');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.locator('#accountText')).toContainText('Your leaderboard name is Anna.');

  const ben = await computer({ google: 'ben' });
  const his = await ben.open('daily/daily.html');
  await signIn(his);
  await chooseName(his, 'anna');
  await expect(his.locator('#nameError')).toContainText('Someone else has that name');
  await his.locator('#nameInput').fill('Ben');
  await his.getByRole('button', { name: 'Save name' }).click();
  await expect(his.locator('#nameDialog')).toBeHidden();
  await closeAccount(his);
  await solveDaily(his, 'easy');
  await expect.poll(() => Object.keys(server.user('ben').scores).length).toBe(1);
  await photo(his, '3 signed in');
  await row(his, 'easy').getByRole('button', { name: 'Easy leaderboard' }).click();
  await expect(his.locator('#boardRows tr')).toHaveCount(2);
  await expect(his.locator('#boardRows .mine')).toContainText('Ben (you)');
  await photo(his, '4 leaderboard');
  await his.getByRole('button', { name: 'Report the name Anna' }).click();
  await expect(his.locator('#boardText')).toContainText('Thank you');
  expect(server.requests).toContain('POST /v1/leaderboard/report');
});

test('a daily finished offline is sent once, after the connection returns', async ({ computer, server }) => {
  const c = await computer();
  const page = await c.open('daily/daily.html');
  await signIn(page);
  server.online = false;
  await solveDaily(page, 'easy');
  await expect(row(page, 'easy')).toContainText('once the server can be reached');
  await expect.poll(() => c.worker.evaluate(async () => !!await chrome.alarms.get('cloud'))).toBe(true); // it will try again
  server.online = true;
  await c.sync();
  await c.sync();
  await expect(row(page, 'easy')).not.toContainText('once the server can be reached');
  expect(server.requests.filter((r) => r === 'POST /v1/daily/submit')).toHaveLength(1);
});

test('a result the server refuses is explained and not sent again', async ({ computer, server }) => {
  const c = await computer();
  const page = await c.open('daily/daily.html');
  await signIn(page);
  server.submitError = [400, 'too fast'];
  await solveDaily(page, 'easy');
  await expect(row(page, 'easy')).toContainText('faster than the server accepts');
  await c.sync();
  expect(server.requests.filter((r) => r === 'POST /v1/daily/submit')).toHaveLength(1);
});

test('cancelling sign-in, an expired session, signing out and deleting the account', async ({ computer, server, photo }) => {
  const nobody = await (await computer({ google: '' })).open('daily/daily.html');
  await openAccount(nobody);
  await nobody.getByRole('button', { name: 'Sign in with Google' }).click();
  await expect(nobody.locator('#accountStatus')).toHaveText('Sign-in was cancelled.');

  const c = await computer({ google: 'anna' });
  const page = await c.open('daily/daily.html');
  await signIn(page);
  server.sessions.clear();
  await c.sync();
  await expect(page.locator('#accountText')).toContainText('You have been signed out because');
  await signIn(page);
  await openAccount(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.locator('#accountStatus')).toContainText('You are signed out');
  await closeAccount(page);
  const before = server.requests.length;
  await c.sync();
  expect(server.requests).toHaveLength(before);

  await signIn(page);
  await openAccount(page);
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await photo(page, 'deleting the account');
  await page.getByRole('button', { name: 'Keep my account' }).click();
  expect(server.user('anna')).toBeTruthy();
  await page.locator('#accountActions').getByRole('button', { name: 'Delete my account' }).click();
  await page.locator('#deleteDialog').getByRole('button', { name: 'Delete my account' }).click();
  await expect(page.locator('#accountStatus')).toHaveText('Your account was deleted.');
  expect(server.user('anna')).toBeUndefined();
  expect(await c.saved('sudoku.account.v1')).toBeUndefined();
});
