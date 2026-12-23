# Accounts, leaderboard and sync (1.2.0)

**Status:** Not started
**Updated:** 2026-12-22
**Needs first:** [Server](server.md) running

Optional Google sign-in, a daily leaderboard, and saved games that follow the player between computers. Playing without signing in keeps working as it does today.

## Decided
- If two computers changed the same game, the newest save wins with no question asked. The older one's progress is lost, including its scores and statistics.
- Access to the server is requested only when the player clicks "Sign in". Making it a required permission would turn the extension off for existing players until they accept a warning.
- Dailies finished offline are sent later, for up to 7 days.

## Next
1. `shared/cloud.js`: sign-in, sync and sending results.
2. In `background/background.js`: retry results that couldn't be sent.
3. Leaderboard and nickname on the daily page, plus "Delete my account".
4. **Before release:** update `privacy.md`, and the privacy answers and permission reasons in `CHROMEWEBSTORE.md`. They promise today that nothing is collected or sent.

## How to check it
- Finish a daily offline, close Chrome, reconnect: exactly one leaderboard entry appears.
- Change the same game in two Chrome profiles: the newer one wins on both.
- Sign in, cancel sign-in, let it expire, and delete the account.

## Good to know
- Design details: sections 4, 5 and 6 (M5) of the [plan](../engine-and-online-plan.md).
