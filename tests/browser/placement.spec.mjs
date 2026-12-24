// Placements: a new player chooses where to start on the Ranked page, and the first games decide the rank.
import fs from 'node:fs';
import { test, expect, signIn } from './computers.mjs';
import { currentGame, gameReady } from './extension.mjs';

const [, , clues, solution] = fs.readFileSync(new URL('../fixtures/dailies.txt', import.meta.url), 'utf8').split('\n')[0].trim().split(' ');
const PUZZLE = { clues: [...clues].map(Number), solution: [...solution].map(Number) };

// Signs in on the Ranked page as someone who has never played ranked, or whose standing is `player`.
async function ready({ computer, server }, player) {
  server.rankedPuzzle = PUZZLE;
  server.users.set('anna', { id: 1, nickname: 'PocketOwl', slots: {}, scores: {}, player });
  const c = await computer();
  const page = await c.open('ranked/ranked.html');
  await signIn(page);
  return { ...c, page };
}
const placing = (points, left, losses) => ({ points, best: 0, wins: 5 - left - losses, losses, difficulty: points / 300 | 0, loss: 0, can_choose: false, placements_left: left, placement: { games_left: left, losses } });
const play = (page, right) => page.evaluate((r) => {
  const open = S.values.flatMap((v, i) => (v ? [] : [i]));
  if (r) open.forEach((i) => act('enter', i, S.solution[i])); else act('enter', open[0], S.solution[open[0]] % 9 + 1);
}, right);
const startAgain = async (page) => {
  await page.getByRole('button', { name: 'Play again' }).click();
  await gameReady(page);
  await expect(page.locator('#result')).toBeHidden();
};
async function photos(page, photo, name) {
  await page.waitForTimeout(1400); // the bar has filled
  for (const theme of ['light', 'dark']) {
    await page.evaluate((n) => { document.querySelector('meta[name="color-scheme"]').content = n; }, theme);
    await page.waitForTimeout(200);
    await photo(page, `${name}, ${theme}`);
  }
  await page.setViewportSize({ width: 400, height: 760 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400);
  await photo(page, name + ', narrow');
  await page.setViewportSize({ width: 1280, height: 800 });
}

test('a new player chooses Expert and gets an Emerald placement', async ({ computer, server, photo }) => {
  const { page, open } = await ready({ computer, server });
  const choices = page.getByRole('group', { name: 'Where do you want to start?' });
  await expect(choices.getByRole('radio')).toHaveCount(4);
  await expect(choices.getByRole('radio', { name: 'Bronze Easy puzzles' })).toBeChecked();
  await expect(page.locator('#startText')).toContainText('The usual start.');
  await expect(page.locator('#standingTop, #record, #placing').filter({ visible: true })).toHaveCount(0);
  await expect(page.locator('#play')).toHaveAttribute('href', '../game/game.html#ranked=new');
  const home = await open('home/home.html');
  await expect(home.locator('#playRanked')).toHaveAttribute('href', '../ranked/ranked.html');
  await home.close();

  await choices.getByRole('radio', { name: 'Gold Hard puzzles' }).click();
  await page.keyboard.press('ArrowRight');
  await expect(choices.getByRole('radio', { name: 'Emerald Expert puzzles' })).toBeChecked();
  await expect(page.locator('#startText')).toContainText('up to Emerald\u00a0III. Your third loss moves you down.');
  // Coming back to the tab keeps the choice.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(300);
  await expect(page.locator('#play')).toHaveAttribute('href', '../game/game.html#ranked=new&level=3');
  await photos(page, photo, 'choosing');

  await page.locator('#play').click();
  await gameReady(page);
  await expect(page).toHaveURL(/#ranked$/);
  expect((await currentGame(page)).diff).toBe('expert');
  const tag = page.locator('#practiceTag');
  await expect(tag).toContainText('Placement, game 1 of 5: Emerald I · Expert');
  await photos(page, photo, 'playing');
  await play(page, true);
  await expect(page.locator('#resultDetails')).toContainText('Placement: 4 games to go. 3 more losses would move you down a rank.');
  await photos(page, photo, 'won');

  await page.getByRole('link', { name: 'Ranks' }).click();
  await expect(page.locator('#rankName')).toHaveText('Emerald I');
  await expect(page.locator('#startChoice')).toBeHidden();
  await expect(page.locator('#placing')).toContainText('Placement: game 2 of 5. Wins count double.');
  await expect(page.locator('#hiddenLine')).toBeVisible();
  await expect(page.locator('#boardEmpty')).toBeHidden();
  await expect(page.locator('#best')).toHaveText('–');
  await expect(page.locator('#boardRows .mine')).toHaveCount(0);
  await photos(page, photo, 'ranked page during placement');
});

test('the choice survives a failed start and a reload', async ({ computer, server }) => {
  const { page } = await ready({ computer, server });
  await page.getByRole('radio', { name: 'Silver Medium puzzles' }).check();
  server.online = false;
  await page.locator('#play').click();
  await expect(page.locator('#veilTitle')).toHaveText('No connection');
  await page.reload();
  await expect(page.locator('#veilTitle')).toHaveText('No connection');
  server.online = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await gameReady(page);
  expect((await currentGame(page)).diff).toBe('medium');
  expect(server.user('anna').player.points).toBe(300);
});

test('the third loss moves down a rank, and two more games finish the placement', async ({ computer, server, photo }) => {
  const { page } = await ready({ computer, server }, placing(900, 4, 1));
  await expect(page.locator('#placing')).toContainText('2 more losses would move you down a rank.');
  await page.locator('#play').click();
  await gameReady(page);
  await play(page, false);
  const details = page.locator('#resultDetails'), news = page.locator('.result-news');
  await expect(page.locator('#resultText')).toHaveText('A wrong digit ended the game.');
  await expect(details).toContainText('No points lost');
  await expect(details).toContainText('Placement: 3 games to go. One more loss moves you down a rank.');
  await startAgain(page);
  await play(page, false);
  await expect(news).toHaveText('You are now in Gold I');
  await expect(details).toContainText('Placement: 2 games to go. Each loss now moves you down a rank.');
  await photos(page, photo, 'moved down');
  await startAgain(page);
  await expect(page.locator('#practiceTag')).toContainText('Placement, 2 games to go: Gold I · Hard');
  await play(page, true);
  await expect(details).toContainText('Placement: 1 game to go');
  await startAgain(page);
  await play(page, true);
  await expect(news).toHaveText('Placed in Gold I');
  await expect(details).not.toContainText('to go.');
  await photos(page, photo, 'placed');
  await page.getByRole('link', { name: 'Ranks' }).click();
  await expect(page.locator('#hiddenLine')).toBeHidden();
  await expect(page.locator('#boardRows .mine')).toContainText('Gold I');
  await expect(page.locator('#recent li').last()).toContainText('A wrong digit');
});

test('someone who has played ranked before, or uses an older server, is not asked', async ({ computer, server }) => {
  const { page } = await ready({ computer, server }, { points: 150, wins: 5, losses: 1 });
  await expect(page.locator('#rankName')).toHaveText('Bronze II');
  await expect(page.locator('#startChoice')).toBeHidden();
  await expect(page.locator('#play')).toHaveAttribute('href', '../game/game.html#ranked=new');
  server.user('anna').player = { points: 0, wins: 0, losses: 0, placements_left: 5, can_choose: undefined };
  await page.reload();
  await expect(page.locator('#rankName')).toHaveText('Bronze I');
  await expect(page.locator('#startChoice')).toBeHidden();
});
