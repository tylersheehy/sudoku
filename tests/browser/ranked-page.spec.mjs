// The Ranked page and the Ranked card on the home page: guests, the player's standing, the leaderboard and failures.
import { test, expect, signIn } from './computers.mjs';

const gold = { points: 760, best: 910, wins: 31, losses: 14, streak: 3, placements_left: 0, difficulty: 2, target_ms: 840000, loss: 12 };
const minutesAgo = (n) => Date.now() - n * 60000;
const finished = (id, difficulty, won, reason, change) => ({ game_id: id, result: { difficulty, won, reason, elapsed_ms: 431000, change, finished_at: minutesAgo(id) } });

// Signs in on the Ranked page as `google`, whose standing on the server is then `player`.
async function signedIn(computer, server, { nickname = 'PocketOwl', player = gold, games = [] } = {}) {
  const c = await computer();
  server.users.set('anna', { id: 1, nickname, slots: {}, scores: {}, player, games });
  const page = await c.open('ranked/ranked.html');
  await signIn(page);
  return { c, page };
}
const others = (server, n, points = 2500) => {
  for (let i = 0; i < n; i++) server.users.set('other' + i, { id: 100 + i, nickname: 'Player ' + (i + 1), slots: {}, scores: {}, player: { points: points - i * 20, wins: 90 - i } });
};
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
// Every control has a name, and headings don't skip a level.
const accessible = async (page) => {
  const tree = await page.locator('body').ariaSnapshot();
  expect(tree).not.toMatch(/^\s*- (button|link|table|region|progressbar)( \[[^\]]*\])*:?$/m);
  const levels = [...tree.matchAll(/heading .*\[level=(\d)\]/g)].map((m) => +m[1]);
  levels.forEach((level, i) => expect(level).toBeLessThanOrEqual((levels[i - 1] || 0) + 1));
};

test('a guest sees the ranks and an invitation, and nothing is sent', async ({ computer, server }) => {
  const c = await computer();
  const page = await c.open('ranked/ranked.html');
  await expect(page.locator('#invite')).toBeVisible();
  await expect(page.locator('#standing, #boardSection, #recentSection').filter({ visible: true })).toHaveCount(0);
  await expect(page.locator('#ladder li')).toHaveText(['BronzeEasy puzzles', 'SilverMedium puzzles', 'GoldHard puzzles', 'EmeraldExpert puzzles',
    'DiamondEvil puzzles', 'MasterInsane puzzles', 'GrandmasterInsane puzzles', 'LegendInsane puzzles']);
  await accessible(page);
  await page.getByRole('button', { name: 'Sign in to play ranked' }).click();
  await expect(page.locator('#accountDialog')).toBeVisible();

  const home = await c.open('home/home.html');
  await expect(home.locator('.cards > *').first()).toHaveAttribute('id', 'rankedCard');
  await expect(home.locator('#leadersNote')).toHaveText('See the best players and where you stand.');
  await expect(home.locator('#leaders, #fullBoard').filter({ visible: true })).toHaveCount(0);
  await expect(home.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '../settings/settings.html');
  await home.getByRole('button', { name: 'Sign in to see the leaderboard' }).click();
  await expect(home.locator('#accountDialog')).toBeVisible();
  await home.locator('#accountClose').click();
  await home.getByRole('link', { name: 'Play ranked' }).click();
  await expect(home).toHaveURL(/ranked\/ranked\.html$/);
  expect(server.requests).toEqual([]);
});

test('the standing, latest games and own row are shown, on the home page too', async ({ computer, server }) => {
  others(server, 3);
  const { c, page } = await signedIn(computer, server, { games: [finished(3, 2, false, 'mistakes', -12), finished(2, 2, true, 'solved', 27), finished(1, 1, true, 'solved', 1)] });
  await expect(page.locator('#rankName')).toHaveText('Gold II');
  await expect(page.locator('#points')).toHaveText('60 of 100 points');
  await expect(page.locator('#progress')).toHaveJSProperty('value', 60);
  await expect(page.locator('#toNext')).toHaveText('40 points to Gold III');
  await expect(page.locator('#nextPuzzle')).toHaveText('Next puzzle: Hard · a loss costs 12 points');
  await expect(page.locator('#record dd')).toHaveText(['31', '14', '3', 'Emerald I']);
  await expect(page.locator('#placing')).toBeHidden();
  await expect(page.locator('#play')).toHaveText('Play ranked');
  await expect(page.locator('#play')).toHaveAttribute('href', '../game/game.html#ranked=new');

  await expect(page.locator('#boardRows tr')).toHaveCount(4);
  await expect(page.locator('#boardRows .mine')).toContainText('PocketOwl (you)Gold II');
  await expect(page.locator('#boardRows .mine button')).toHaveCount(0);
  await expect(page.locator('#recent li')).toHaveCount(3);
  await expect(page.locator('#recent .change')).toHaveText(['+1 point', '+27 points', '−12 points']);
  await expect(page.locator('#recent li').last()).toContainText('Lost · HardThree mistakes');

  await page.locator('#how summary').click();
  await expect(page.locator('#ladder [aria-current]')).toContainText('GoldHard puzzlesYou are here');
  await accessible(page);

  const home = await c.open('home/home.html');
  await expect(home.locator('#rankedTitle')).toHaveText('Gold II');
  await expect(home.locator('#rankedInfo')).toHaveText('40 points to Gold III');
  await expect(home.locator('#playRanked')).toHaveAttribute('href', '../game/game.html#ranked=new');
  await accessible(home);
});

test('a new player is told how the first games work and can choose a name', async ({ computer, server }) => {
  const player = { ...gold, points: 0, best: 0, wins: 0, losses: 0, streak: 0, placements_left: 5, difficulty: 0, loss: 0 };
  const { page } = await signedIn(computer, server, { nickname: '', player });
  await expect(page.locator('#rankName')).toHaveText('Bronze I');
  await expect(page.locator('#placing')).toHaveText('In your first 5 games, wins count double and losses cost nothing. 5 to go.');
  await expect(page.locator('#nextPuzzle')).toHaveText('Next puzzle: Easy');
  await expect(page.locator('#recentSection')).toBeHidden();
  await expect(page.locator('#boardEmpty')).toBeVisible();
  await page.getByRole('button', { name: 'Choose your name' }).click();
  await page.locator('#accountActions [data-act="name"]').click();
  await page.locator('#nameInput').fill('PocketOwl');
  await page.getByRole('button', { name: 'Save name' }).click();
  await page.locator('#accountClose').click();
  await expect(page.locator('#nameLine')).toBeHidden();
  await expect(page.locator('#boardRows .mine')).toContainText('PocketOwl (you)');
});

test('Legend III has no limit, and a game under way is offered again', async ({ computer, server }) => {
  const { page } = await signedIn(computer, server, { player: { ...gold, points: 2640, best: 2640, difficulty: 5, loss: 25 }, games: [{ game_id: 9 }] });
  await expect(page.locator('#rankName')).toHaveText('Legend III');
  await expect(page.locator('#points')).toHaveText('2,640 points');
  await expect(page.locator('#toNext')).toHaveText('The top division. Your points have no limit.');
  await expect(page.locator('#play')).toHaveText('Continue your game');
});

test('names are text, reports are sent once, and an own row below the list is added', async ({ computer, server }) => {
  others(server, 3);
  server.users.get('other0').nickname = '<img src=x onerror=alert(1)>';
  const { page } = await signedIn(computer, server);
  await expect(page.locator('#boardRows th').first()).toContainText('<img src=x onerror=alert(1)>');
  await expect(page.locator('#boardRows img')).toHaveCount(0);
  await page.getByRole('button', { name: 'Report the name Player 2' }).click();
  await expect(page.getByRole('button', { name: 'Reported the name Player 2' })).toBeVisible();
  await expect(page.locator('#reportText')).toContainText('Thank you.');
  expect(server.requests.filter((r) => r.endsWith('/report'))).toHaveLength(1);

  // The stand-in server sends everybody, so the page is given a list the player isn't on.
  await page.addInitScript(() => {
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = async (m) => {
      const answer = await send(m);
      if (m.cloud === 'ranked') { answer.data.me.rank = 73; answer.data.entries = answer.data.entries.filter((e) => e.user_id !== 1); }
      return answer;
    };
  });
  await page.reload();
  await expect(page.locator('#boardRows tr')).toHaveCount(4);
  await expect(page.locator('#boardRows tr').last()).toHaveClass('mine apart');
  await expect(page.locator('#boardRows tr').last().locator('td').first()).toHaveText('73');
});

test('the last known rank stays when the server is away, and comes back by itself', async ({ computer, server }) => {
  const { page } = await signedIn(computer, server);
  await expect(page.locator('#rankName')).toHaveText('Gold II');
  server.online = false;
  await page.reload();
  await expect(page.locator('#rankName')).toHaveText('Gold II');
  await expect(page.locator('#problem')).toHaveText('The server could not be reached. Check your connection and try again.');
  server.online = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('#problemLine')).toBeHidden();
  await expect(page.locator('#boardRows .mine')).toBeVisible();
});

test('an ended session asks to sign in again, and an old server is explained', async ({ computer, server }) => {
  const { page } = await signedIn(computer, server);
  await expect(page.locator('#rankName')).toHaveText('Gold II');
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('old')) return;
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = async (m) => (m.cloud === 'ranked' ? { ok: false, status: 404, reason: 'not found' } : send(m));
  });
  await page.evaluate(() => sessionStorage.setItem('old', '1'));
  await page.reload();
  await expect(page.locator('#problem')).toHaveText('Ranked games are not open yet. Try again later.');
  await expect(page.locator('#play')).toBeHidden();
  await page.evaluate(() => sessionStorage.clear());
  server.sessions.clear();
  await page.reload();
  await expect(page.locator('#inviteTitle')).toHaveText('You have been signed out');
  await expect(page.locator('#standing')).toBeHidden();
});

test('the home page shows the five best players and the own row', async ({ computer, server }) => {
  others(server, 7);
  server.users.get('other1').nickname = '<b>Bold</b>';
  const { c } = await signedIn(computer, server);
  const home = await c.open('home/home.html');
  const rows = home.locator('#leaders li');
  await expect(rows).toHaveCount(6);
  await expect(rows.first()).toHaveText('1Player 1Legend III2,500 points');
  await expect(rows.nth(1)).toContainText('<b>Bold</b>');
  await expect(rows.last()).toHaveText('8PocketOwl (you)Gold II760 points');
  await expect(rows.last()).toHaveClass('mine apart');
  await expect(home.getByRole('link', { name: 'Full leaderboard' })).toHaveAttribute('href', '../ranked/ranked.html');
  await accessible(home);

  // Among the five best, the own row is simply highlighted.
  Object.assign(server.user('anna'), { player: { ...gold, points: 2490 } });
  await home.reload();
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(1)).toHaveClass('mine');

  // Asking for the board saves the rank, which must not make the page ask again and again.
  await home.waitForTimeout(500);
  const before = server.requests.filter((r) => r === 'GET /v1/ranked').length;
  await home.waitForTimeout(1000);
  expect(server.requests.filter((r) => r === 'GET /v1/ranked')).toHaveLength(before);

  server.online = false;
  await home.reload();
  await expect(home.locator('#leadersNote')).toHaveText('The leaderboard could not be loaded. Try again later.');
  await expect(home.locator('#leaders')).toBeHidden();
});

test('both pages fit a 400 pixel window in both themes', async ({ computer, server }) => {
  others(server, 12);
  const { c, page } = await signedIn(computer, server, { nickname: 'WWWWWWWWWWWWWWWWWWWW', games: [finished(1, 2, true, 'solved', 27)] });
  await expect(page.locator('#boardRows .mine')).toBeVisible();
  await page.locator('#how summary').click();
  const home = await c.open('home/home.html');
  await expect(home.locator('#rankedTitle')).toHaveText('Gold II');
  for (const p of [page, home]) {
    await p.setViewportSize({ width: 400, height: 800 });
    for (let i = 0; i < 2; i++) {
      expect(await noSideScroll(p)).toBe(true);
      await accessible(p);
      await p.locator('.theme-btn').click();
    }
  }
  const board = page.locator('#board');
  expect(await board.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('losing points by not playing is explained, and the home page warns in the last week', async ({ computer, server, photo }) => {
  const day = 86400000, diamond = { ...gold, points: 1250, best: 1250, difficulty: 4, loss: 18 };
  const inDays = (n, lost = 0) => ({ starts_at: Date.now() + n * day + 60000, lost });
  const { c, page } = await signedIn(computer, server, { player: { ...diamond, decay: inDays(20) } });
  const home = await c.open('home/home.html'), decay = page.locator('#decay'), info = home.locator('#rankedInfo');
  const show = async (player) => { server.user('anna').player = { ...diamond, ...player }; await page.reload(); await home.reload(); };
  await expect(decay).toHaveText('Finish a ranked game within 20 days to keep your points.');
  await expect(info).toHaveText('50 points to Diamond II');
  await show({ decay: inDays(3) });
  await expect(decay).toHaveText('Finish a ranked game within 3 days to keep your points.');
  await expect(info).toHaveText('Finish a ranked game within 3 days to keep your points.');
  await photo(page, 'decay soon, ranked page');
  await photo(home, 'decay soon, home page');
  await show({ decay: inDays(0) });
  await expect(decay).toHaveText('Finish a ranked game today to keep your points.');
  await show({ points: 1220, decay: inDays(-3, 30) });
  await expect(decay).toHaveText('You lost 30 points by not playing. Finish a ranked game to stop losing 10 a day.');
  await photo(page, 'losing points, ranked page');
  await show({ points: 1199, difficulty: 3, decay: inDays(-9, 51) });
  await expect(decay).toHaveText('You lost 51 points by not playing. You won’t lose any more in Emerald.');
  await expect(info).toContainText('You lost 51 points');
  await show(gold);
  await expect(page.locator('#rankName')).toHaveText('Gold II');
  await expect(decay).toBeHidden();
});
