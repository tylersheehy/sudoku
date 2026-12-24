# Daily puzzles and the new engine in the game (1.1.0)

**Status:** Ready to release, as part of [1.2.0](release-1.2.0.md). There is now one daily puzzle instead of six (see [ranked.md](ranked.md))
**Updated:** 2026-12-24

The game and lessons now use the C++ engine, and there is a daily puzzle for each difficulty. Everything still works offline and nothing is sent anywhere.

## Decided
- Same puzzle for everyone on a given UTC day, made on the player's computer from the date.
- The daily clock keeps running when the tab is hidden or the game is paused.
- Dailies have their own saves, one per level, so they never replace the game in progress. Starting today's replaces an unfinished one from an earlier day; the page says so first.
- Dailies don't count toward high scores or statistics, because their clock includes breaks.
- Keep the current pages. No popup.

## Done
- `game/game-engine.js` talks to the engine. `shared/new-puzzle.js` and `shared/puzzle-worker.js` make puzzles in the background.
- `game/save-upgrade.js` converts saves from 1.0.x. The old save stays under its old name.
- The lessons get their examples from the engine (`learn/lesson-steps.js`).
- `daily/` page, a card on the home page, and `'wasm-unsafe-eval'` in the manifest.
- The old solver moved to `tests/reference-js/`.
- Version 1.1.0 set, store text written and screenshots made. It includes the Mac tooltip fix that was planned as 1.0.2.
- Browser tests for all of the above (`tests/browser/`), including a game played with the real 1.0.1 rules and then opened in this version.

## Next
1. Confirm in the Chrome Web Store dashboard that 1.0.1 is approved. Don't release while a version is in review.
2. Play it by hand for a while, including a game saved by the store version. On a real Mac, check that the Erase tooltip says "Delete".
3. In the dashboard, paste the new description from `CHROMEWEBSTORE.md` and upload the pictures in `dist/screenshots/` (make them with `npm run screenshots`).
4. Release: tag `v1.1.0`, as in "Releasing a new version" in `RUNNING_LOCALLY.md`. The version number is already set.
5. Put the release date in `CHANGELOG.md` and `CHROMEWEBSTORE.md`, then delete this file and its line in the projects README.

## Good to know
- The background service worker can't load the engine. Only pages and workers can.
- `game/save-upgrade.js` and the `oldGame` name in `shared/save-data.js` can go one release after 1.1.0.
- The day changes at midnight UTC, so in the evening in America the daily page already shows tomorrow's date.
- See how players respond to 1.1.0 before starting the [server](server.md).
- Design details: sections 1 to 3 and 6 (M3) of the [plan](../engine-and-online-plan.md). Some file names there differ from what was built.
