# Daily puzzles and the new engine in the game (1.1.0)

**Status:** Not started
**Updated:** 2026-12-22
**Needs first:** [C++ engine](cpp-engine.md) merged

Move the game and lessons to the C++ engine, then add a daily puzzle for each difficulty. Everything still works offline and nothing is sent anywhere.

## Decided
- Same puzzle for everyone on a given UTC day, made on the player's computer from the date.
- The daily clock keeps running when the tab is hidden or the game is paused.
- Dailies have their own saves, so they never replace the game in progress.
- Keep the current pages. No popup.

## Next
1. `shared/engine.js`: loads the engine for the current game. `shared/engine-worker.js`: makes puzzles without freezing the page.
2. `shared/save-upgrade.js`: converts saved games from 1.0.x. Keep the old save for one release in case it fails.
3. Move `game/` to the engine, then `learn/`. Move the old solver to `tests/reference-js/`, which the recorded answers still need, and update `tools/fixtures/` to match.
4. Add `daily/` (page, style, code). Add it to `tools/package.ps1`, `AGENTS.md` and `README.md`.
5. Add `'wasm-unsafe-eval'` to the security policy in `manifest.json`.
6. Update `CHROMEWEBSTORE.md`, `CHANGELOG.md` and the version, then release.

## How to check it
Add browser tests in `tests/browser/` for each of these:
- A game saved in 1.0.1 opens with its board, notes, undo, score and time intact.
- The game rules behave as before. All 12 lessons, "New example" and replays work.
- Starting two new games quickly cancels the first.
- A daily works with no connection, and its clock runs while the tab is hidden.
- If the engine can't load, the player sees a clear message and keeps their save.

## Good to know
- The background service worker can't load the engine. Only pages and workers can.
- See how players respond to 1.1.0 before starting the [server](server.md).
- Design details: sections 1 to 3 and 6 (M3) of the [plan](../engine-and-online-plan.md).
