// Plays the way a new player does: only clicks and key presses, against the real server with a
// made-up Google account. The solution is read from the page to know what to press; nothing else is taken from it.
import { test, expect } from './real-server.mjs';
import { gameReady, currentGame, cell, openCells, wrongDigit } from './extension.mjs';

const PACE = 430; // milliseconds per digit in ranked and daily games; the server refuses wins faster than 400
test.setTimeout(240_000);

async function fill(page, how, { leave = 0, pace = PACE } = {}) {
  const g = await currentGame(page), open = openCells(g).filter((i) => g.values[i] !== g.solution[i]);
  const start = Date.now();
  for (const [n, i] of open.slice(0, open.length - leave).entries()) {
    await page.waitForTimeout(Math.max(0, start + (n + 1) * pace - Date.now()));
    await cell(page, i).click();
    if (how === 'pad') await page.locator(`#pad [data-d="${g.solution[i]}"]`).click();
    else await page.keyboard.press('Digit' + g.solution[i]);
  }
}
const mistakes = (page) => page.locator('#mist');
const home = async (page) => { await page.getByRole('link', { name: 'Home', exact: true }).first().click(); await expect(page).toHaveURL(/home\.html/); };

test('a new player: guest game, signing in, ranked games, the daily puzzle and settings', async ({ computer, photo }) => {
  const c = await computer({ google: 'mock-player' });
  const page = await c.open('home/home.html');
  await expect(page.locator('#guest')).toHaveText('Playing as a guest');
  await photo(page, '01 first visit');

  await test.step('an easy game as a guest, with the number pad, notes, undo, a hint and a pause', async () => {
    await page.getByRole('button', { name: 'New game' }).click();
    await page.locator('#newMenu').getByRole('button', { name: /^Easy/ }).click();
    await gameReady(page);
    const g = await currentGame(page), [a, b] = openCells(g);
    await cell(page, a).click();
    await page.locator('#notesBtn').click();
    await page.locator('#pad [data-d="1"]').click();
    await page.locator('#pad [data-d="2"]').click();
    await photo(page, '02 notes');
    await page.locator('[data-tool="undo"]').click();
    await page.locator('#notesBtn').click();
    await cell(page, b).click();
    await page.locator(`#pad [data-d="${wrongDigit(g, b)}"]`).click();
    await expect(mistakes(page)).toHaveText('1 / 3');
    await page.locator('[data-tool="erase"]').click();
    await page.locator('#hintBtn').click();
    await expect(page.locator('#hintBadge')).toHaveText('2');
    await page.locator('#pauseBtn').click();
    await expect(page.locator('#veilTitle')).toHaveText('Paused');
    await page.getByRole('button', { name: 'Resume', exact: true }).click();
    await fill(page, 'pad', { pace: 0 }); // the server never sees this game
    await expect(page.locator('#banner')).toContainText('Solved in');
    await expect(page.locator('#pad')).toBeHidden(); // nothing left to enter
    await expect(page.locator('#board .sel, #board .peer, #board .same')).toHaveCount(0);
    await photo(page, '03 easy game solved');
  });

  await test.step('signing in and choosing a name', async () => {
    await home(page);
    await expect(page.locator('#scoreList')).toContainText('Easy');
    await page.getByRole('link', { name: 'Play ranked' }).click(); // a guest is told what ranked is first
    await page.getByRole('button', { name: 'Sign in to play ranked' }).click();
    await page.getByRole('button', { name: 'Sign in with Google' }).click();
    await expect(page.locator('#accountStatus')).toHaveText('You are signed in.');
    await page.getByRole('button', { name: 'Choose a name' }).click();
    await page.locator('#nameInput').fill('MockPlayer');
    await page.keyboard.press('Enter');
    await expect(page.locator('#accountText')).toContainText('MockPlayer');
    await photo(page, '04 signed in');
    await page.locator('#accountClose').click();
    await expect(page.getByRole('radio', { name: 'Bronze Easy puzzles' })).toBeChecked(); // the usual start
    await photo(page, '05 ranked page before playing');
  });

  let points = 0;
  await test.step('a ranked win with the keyboard, interrupted halfway', async () => {
    await page.getByRole('link', { name: 'Play ranked' }).click();
    await gameReady(page);
    await expect(page.locator('#hintBtn')).toBeHidden();
    await fill(page, 'keys', { leave: 12 });
    await photo(page, '06 ranked game under way');
    await home(page);
    await page.getByRole('link', { name: 'Continue ranked' }).click();
    await gameReady(page);
    const kept = await currentGame(page);
    expect(openCells(kept).filter((i) => kept.values[i] !== kept.solution[i]).length).toBe(12); // the moves were kept
    await fill(page, 'keys');
    await expect(page.locator('.result-change')).toHaveText(/^\+\d+ points$/);
    points = parseInt(await page.locator('.result-change').textContent(), 10);
    expect(points).toBe(70); // fast and clean, doubled in the first five games
    await page.waitForTimeout(1500);
    await photo(page, '07 ranked win');
  });

  await test.step('a ranked loss straight after', async () => {
    await page.getByRole('button', { name: 'Play again' }).click();
    await gameReady(page);
    const g = await currentGame(page);
    const [first] = openCells(g);
    await cell(page, first).click();
    await page.keyboard.press('Digit' + wrongDigit(g, first));
    await expect(page.locator('#resultTitle')).toHaveText('Not this time');
    await expect(page.locator('.result-change')).toHaveText('No points lost');
    await photo(page, '08 ranked loss');
    await page.locator('#result').getByRole('link', { name: 'Ranks' }).click();
    await expect(page.locator('#wins')).toHaveText('1');
    await expect(page.locator('#losses')).toHaveText('1');
    await expect(page.locator('#recent li')).toHaveCount(2);
    await expect(page.locator('#boardRows .mine')).toContainText('MockPlayer (you)');
    await expect(page.locator('#toNext')).toHaveText(`${100 - points} points to Bronze II`);
    await photo(page, '09 ranked page after two games');
  });

  await test.step('settings: another key for notes', async () => {
    await home(page);
    await expect(page.locator('#leaders .mine')).toContainText(`${points} points`);
    await photo(page, '10 home page with a rank');
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page.locator('#rankLine')).toContainText('Bronze I');
    await page.locator('[data-action="notes"]').click();
    await page.keyboard.press('q');
    await expect(page.locator('[data-action="notes"]')).toHaveText('Q');
    await photo(page, '11 settings');
    await home(page);
  });

  await test.step("today's puzzle, and its leaderboard", async () => {
    await page.getByRole('link', { name: /Daily puzzle/ }).click();
    await page.getByRole('link', { name: "Play today's puzzle" }).click();
    await gameReady(page);
    await cell(page, openCells(await currentGame(page))[0]).click();
    await page.keyboard.press('q');
    await expect(page.locator('#notesBadge')).toHaveText('On');
    await page.keyboard.press('q');
    await fill(page, 'keys');
    await expect(page.locator('#banner')).toContainText('Daily puzzle solved in');
    await photo(page, '12 daily solved');
    await page.locator('#practiceTag').getByRole('link', { name: 'Daily puzzle' }).click();
    await expect(page.locator('#boardRows .mine')).toContainText('MockPlayer (you)');
    await expect(page.locator('#streakCount')).toHaveText('1');
    await photo(page, '13 daily page afterwards');
  });

  await test.step('statistics count only the ordinary game, and the rank has not moved', async () => {
    await home(page);
    await expect(page.locator('#statsInfo')).toContainText('1 won of 1 started');
    await expect(page.locator('#rankedTitle')).toHaveText('Bronze I');
    await expect(page.locator('#rankedInfo')).toHaveText(`${100 - points} points to Bronze II`);
    await photo(page, '14 home page at the end');
  });

  await test.step('the same account on another computer', async () => {
    const two = await computer({ google: 'mock-player' });
    const other = await two.open('ranked/ranked.html');
    await other.getByRole('button', { name: 'Sign in to play ranked' }).click();
    await other.getByRole('button', { name: 'Sign in with Google' }).click();
    await expect(other.locator('#accountStatus')).toHaveText('You are signed in.');
    await other.locator('#accountClose').click();
    await expect(other.locator('#wins')).toHaveText('1');
    await two.sync();
    await home(other);
    await expect(other.locator('#scoreList')).toContainText('Easy');
    await expect(other.locator('#dailyStreak')).toContainText('1-day streak');
    await photo(other, '15 second computer');
  });
});
