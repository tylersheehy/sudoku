// A game saved by version 1.0.1 must open in the current version exactly as it was left.
import { test, expect, currentGame, gameSaved, stored } from './extension.mjs';
import { js, LEVELS, generate, newGame as oldGame, game } from '../../tools/fixtures/reference.mjs';

const OLD_KEY = 'pencilmark.game.v1';
const old = (key) => js[key];

// Plays a game with the original 1.0.1 rules (tests/reference-js) and returns what 1.0.1 would have saved.
function playOldGame(level) {
  const made = generate(12345n, LEVELS.indexOf(level), null, 4096);
  oldGame(LEVELS.indexOf(level), made.puzzle, made.solution);
  const S = game();
  S.hardest = made.rating.hardest;
  const open = made.puzzle.flatMap((v, i) => (v ? [] : [i]));
  const at = (i, move) => { S.sel = i; move(); };
  at(open[0], () => old('input')(made.solution[open[0]], false));
  at(open[1], () => old('input')((made.solution[open[1]] % 9) + 1, false)); // a mistake
  at(open[2], () => { old('input')(3, true); old('input')(7, true); });
  at(open[3], () => old('hint')());
  at(open[4], () => old('input')(5, true));
  S.seconds = 754;
  S.notesMode = true;
  return JSON.parse(JSON.stringify({ ...S, history: S.history.slice(-100), busy: false }));
}

for (const level of ['easy', 'insane']) {
  test(`a 1.0.1 ${level} game opens with everything intact`, async ({ open, photo }) => {
    const save = playOldGame(level);
    const home = await open('home/home.html');
    await home.evaluate(([k, v]) => chrome.storage.local.set({ [k]: v }), [OLD_KEY, save]);
    await home.reload();
    await expect(home.locator('#continueInfo')).toContainText('12:34');
    await home.locator('#continue').click();
    await expect(home.locator('#veilTitle')).toHaveText('Paused');
    await home.locator('[data-act="resume"]').click();
    await photo(home, 'the upgraded game');

    const now = await currentGame(home);
    for (const k of ['diff', 'puzzle', 'solution', 'values', 'notes', 'hinted', 'revealed', 'score', 'mistakes', 'hints',
      'status', 'unlimited', 'hardest', 'sel', 'notesMode', 'practice', 'missed']) expect(now[k], k).toEqual(save[k]);
    expect(now.seconds).toBeGreaterThanOrEqual(754);
    expect(now.seconds).toBeLessThan(764);
    expect(now.undoCount).toBe(save.history.length);

    await home.keyboard.press('z');
    const undone = await currentGame(home);
    expect(undone.notes[save.sel]).toBe(0);
    expect(undone.undoCount).toBe(save.history.length - 1);
    await gameSaved(home);
    expect(await stored(home, OLD_KEY)).toEqual(save); // the old save is left alone
  });
}

test('an unusable 1.0.1 save shows a message and is not erased', async ({ open }) => {
  const home = await open('home/home.html');
  const bad = { diff: 'easy', status: 'playing', values: [1, 2, 3] };
  await home.evaluate(([k, v]) => chrome.storage.local.set({ [k]: v }), [OLD_KEY, bad]);
  const page = await open('game/game.html');
  await expect(page.locator('#veilTitle')).toHaveText('Saved game not opened');
  expect(await stored(page, OLD_KEY)).toEqual(bad);
});
