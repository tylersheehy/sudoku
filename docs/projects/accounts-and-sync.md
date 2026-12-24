# Accounts, leaderboard and sync (1.2.0)

**Status:** Merged, not released. The public server and privacy policy are live, but the server must be updated for ranked games first (see [ranked.md](ranked.md)). Tyler confirmed on 2026-12-23 that games sync between two Chrome profiles with a real Google account.
**Updated:** 2026-12-23
**Branch:** `sign-in-on-home` moves sign-in to the top of the home page, as Tyler asked. Everything else is merged (PRs #4 and #5).
**Needs first:** [Server](server.md) running at a public https address

Optional Google sign-in, a daily leaderboard, and saved games that follow the player between computers. Playing without signing in keeps working as it does today.

## Decided
- The newest save wins with no question asked. The older one's progress is lost, including its scores and statistics.
- "Newest" means the last move, not when a game was opened. A puzzle nobody has played never replaces a real game.
- The first time a computer signs in to an account that already has scores, the account's replace the computer's. The sign-in text says so, and a copy is kept under `sudoku.before-sign-in.v1`. There is no button to restore it. Confirmed on 2026-12-23: the account's copy is the one that counts.
- Nothing is sent before the player clicks "Sign in with Google".
- No permission to access the server is requested. The plan expected one, but the server already allows requests from the extension's own address, so Chrome doesn't need it. The new permissions are `identity` and `alarms`.
- Changes are sent within about half a minute, and at once when a page is hidden or a daily is solved. The plan said 3 seconds, but a running clock would then have sent a save every few seconds.

## Done
- Sign-in, names, leaderboard, reporting a name, signing out and deleting the account: `shared/account-window.js`, `daily/leaderboard.js`, `background/account.js`.
- Sync and results, with retries after 1 minute, doubling up to 60: `background/cloud-sync.js`, `background/daily-results.js`, `background/cloud.js`.
- Tests against a stand-in server: `tests/browser/accounts.spec.mjs` and `tests/browser/sync.spec.mjs`.
- Tests that interrupt the background script while sending, and with clocks ten minutes wrong: `tests/browser/cloud-recovery.spec.mjs`. Keyboard use: `tests/browser/daily-accessibility.spec.mjs`.
- Tests against the real server with a pretend Google: `tests/browser/online.spec.mjs`, also run by CI's "Server" job.
- The server's successful sign-in response includes the local `user_id` and `nickname` along with the token. The HTTP tests use a test-only verifier.

- Tried by hand on 2026-12-23 with Tyler's Google account and the local server: signing in, a name, a leaderboard entry and deleting the account all worked.

## Next
1. When Tyler asks for the release: set the version to 1.2.0, and copy the description, permission reasons and data answers from `CHROMEWEBSTORE.md` into the store dashboard with the new pictures. What is sent after signing in: Google's account number, the chosen name, daily times with every move, saved games, scores, statistics and finished lessons.

## Not checked
- A leaderboard entry on the public server with a real Google account. It worked with the local server.

## How to check it
- Automatic: `npx playwright test accounts sync`
- With the real server: build the `test-server` target, set `SUDOKU_TEST_SERVER` to the program's path, and run `npx playwright test online`. Without that setting these tests are skipped.
- By hand, once there is a server: finish a daily offline, close Chrome, reconnect, and look for exactly one leaderboard entry. Change the same game in two Chrome profiles.

- With real Google: start `tools/local-server.py` ([how](server.md#windows-quick-start)), run `node tools/prepare-sign-in.mjs`, and load `build/real-sign-in` in a separate Chrome profile with extension sync off and no installed copy of the game. Rerun the script after changing the extension. For the public server, add `--public` and load `build/public-sign-in` instead. Both copies have a "Test: fill all but one" button on the game page. It never ships. The project folder itself can't sign in, because Google only accepts the store item's ID.

## Good to know
- Design details: sections 4, 5 and 6 (M5) of the [plan](../engine-and-online-plan.md).
