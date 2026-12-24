# Ranked games and one daily puzzle

**Status:** Built, and the public server was updated for it on 2026-12-24. It ships in [1.2.0](release-1.2.0.md).
**Updated:** 2026-12-24

Changed after 1.2.0 by [ranked placements](placements.md): one mistake instead of three, and new players choose where to start. The replies below include those changes.

## The design

- **Ranked games are the main ladder.** One "Play ranked" button. The server picks a puzzle to match the player's rank, so nobody climbs on easy boards. Signing in is needed. Guests and offline players keep the ordinary games, which are unchanged.
- **8 ranks of 3 divisions:** Bronze, Silver, Gold, Emerald, Diamond, Master, Grandmaster, Legend, each I (lowest) to III. A division is 100 points. `division = min(24, floor(points / 100) + 1)`. Legend III has no upper limit.
- **Puzzle level by rank:** Easy, Medium, Hard, Expert, Evil, then Insane for the top three.
- **A win** gives 15, plus up to 15 for speed, 5 for no mistakes and 5 for the third win in a row onwards. **A loss** costs 5 (Bronze) to 25 (Legend). One wrong digit (three mistakes in 1.2.0), giving up, or not finishing within a day is a loss. A loss stops at the bottom of a rank; losing again from there drops a rank.
- **First 5 games:** wins count double and losses cost nothing.
- **No hints, no pausing.** The clock runs from when the server hands out the puzzle.
- **One daily puzzle**, the same for everyone, harder through the week: Monday and Tuesday Easy, Wednesday and Thursday Medium, Friday Hard, Saturday Expert, Sunday Evil. It has its own leaderboard and a streak, and never affects rank. Seeds are unchanged and the server still accepts every level, so older versions keep working.
- Not included: seasons, friends, matches against another player.

## Server replies

All need a session except `GET /v1/ranked`, which without one has only `entries` and `me: null`.

- `GET /v1/ranked?limit=50`: `{ entries: [{ user_id, nickname, points, wins, rank }], me: entry|null, player, playing: bool, recent: [{ difficulty, won, reason, elapsed_ms, mistakes, change, finished_at }] }`. `me` is null until the player has a name and a finished game.
- `player`: `{ points, best, wins, losses, streak, placements_left, difficulty, target_ms, loss, can_choose, placement: { games_left, losses }|null, decay: { starts_at, lost }|null }`. `points` already has decay taken off; `decay` is set for Diamond and above, and for anyone who fell from there by not playing (see [rank decay](rank-decay.md)). `can_choose` is true before the first ranked game. `placement` is set only while a chosen placement is under way. `difficulty` is 0-5, the next puzzle's level. Under half of `target_ms` earns the full speed bonus; over twice earns none.
- `POST /v1/ranked/start` `{ one_mistake?: true, level?: 0-3 }`: `{ game_id, difficulty, clues[81], solution[81], started_at, one_mistake, server_time, player }`. Returns the game under way if there is one. `level` is where a new player starts (Bronze to Emerald) and is ignored for everyone else. Without `one_mistake`, as in 1.2.0, the game allows three.
- `POST /v1/ranked/finish` `{ game_id, move_log, finished_at }` or `{ game_id, give_up: true }`: `{ game_id, difficulty, won, reason: "solved"|"mistakes"|"gave up"|"out of time", elapsed_ms, mistakes, before, change, finished_at, doubled, placement: bool, player }`, plus `win, speed, clean, streak` after a win (before doubling). Asking again gives the same answer.

## In the extension

Saved data (`SAVE_KEYS`): `ranked` is the ranked game on the board, `rankedResult` what became of it, `rank` the last known `player`, `streak` the daily streak. Ranked games aren't synced between computers.

- `ranked`: the same record as other games plus `game: { id, startedAt }` (this computer's clock). To the engine it is a daily (flag 1, with the day it started), so the clock never stops and moves are logged.
- `rankedResult`: `{ id, state: 'waiting'|'sent'|'refused', reason?, result? }`, written only by the background script.
- `rank`: `player` exactly as the server sends it.
- `streak`: `{ day, count, best }`, `day` being the last daily solved. Synced with scores.

`askCloud` commands: `ranked` (the `GET` reply; also refreshes `rank`), `rankedStart` (resolves to `{ id, startedAt, diff, clues, solution, player }`; sends a waiting result first), `rankedFinish` (sends the finished game in storage; resolves to the `rankedResult`). The background script also sends a finished game by itself when `ranked` changes or the server can be reached again.

Links: `game/game.html#ranked=new` starts or resumes (`&level=1` to `3` for a new player's choice); it becomes `#ranked`, which reopens the game on the board after a reload. The Ranked page is `ranked/ranked.html`.

Shared code: `shared/ranks.js` (badges and points), `shared/ranks.svg`, `shared/ranks.css`, `shared/player-rows.js` (leaderboard names and the Report button).

## Done

- Server: puzzles, points, ranks, the main leaderboard and the database upgrade, with tests.
- Extension: ranked games and their result, the Ranked page, rank and top 5 on the home page, one daily puzzle with a streak, and the Settings page (account, keyboard, preferences), which games follow.
- Privacy policy wording, approved by the owner on 2026-12-23. It goes live when merged.

## Next

1. Back up the public database, then update the public server. Until then, ranked games say they are not ready yet.
2. Play a ranked game with a real Google account.
3. Release to the Chrome Web Store only when the owner asks, and only after the server is updated.

## Not checked

- Upgrading a copy of the real public database (the test uses an invented one).
- A real screen reader.

Known limits: the extension receives the solution with the puzzle, so a script could still win with believable timing.

## Privacy: new information

Stored: each ranked game's level, start, finish, time, mistakes and result, and the player's points, wins, losses and streak. Moves are checked, then not kept. Public: name, points, rank and wins.
