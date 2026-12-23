# Accounts, leaderboard and sync (1.2.0)

**Status:** In progress. The extension's part works against a stand-in server. It has never talked to the real server or to Google.
**Updated:** 2026-12-23
**Branch:** `accounts-and-sync`. Don't merge it into `main` yet: `main` must stay releasable, and the published privacy policy says nothing is sent anywhere.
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
- Sign-in, names, leaderboard, reporting a name, signing out and deleting the account: `daily/account.js`, `daily/leaderboard.js`, `background/account.js`.
- Sync and results, with retries after 1 minute, doubling up to 60: `background/cloud-sync.js`, `background/daily-results.js`, `background/cloud.js`.
- Tests: `tests/browser/accounts.spec.mjs` and `tests/browser/sync.spec.mjs`.

## Next
1. **Server change:** the reply to `POST /v1/auth/google` should also include `user_id` and `nickname`. Without them the extension forgets the player's name on a new computer, and treats every sign-in as a new account.
2. Run the extension against the real server (`tools/local-server.py` on the `server` branch) with a test sign-in. The stand-in in `tests/browser/fake-server.mjs` doesn't check move logs or saved games.
3. Real Google sign-in: create the client ID, add `oauth2` to `manifest.json`, and check it with Tyler's account. Until then "Sign in" ends with "Google sign-in did not work".
4. Put the real address in `background/server-address.js`.
5. **Before release:** update `privacy.md`, and the privacy answers and permission reasons in `CHROMEWEBSTORE.md`. What is sent after signing in: Google's account number, the chosen name, daily times with every move, saved games, scores, statistics and finished lessons.

## Not checked
- What happens when Chrome stops the background script in the middle of sending.
- A computer whose clock is wrong by more than a few seconds.

## How to check it
- Automatic: `npx playwright test accounts sync`
- By hand, once there is a server: finish a daily offline, close Chrome, reconnect, and look for exactly one leaderboard entry. Change the same game in two Chrome profiles.

## Good to know
- Design details: sections 4, 5 and 6 (M5) of the [plan](../engine-and-online-plan.md).
