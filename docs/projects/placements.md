# Ranked placements, and one mistake in ranked

**Status:** In progress. Built and tested on the branch `ranked-placements`, with a pull request open; not merged or released
**Updated:** 2026-12-24

For the version after 1.2.0. The server replies are in [ranked.md](ranked.md).

## The rules

- One wrong digit loses any ranked game. Games started by 1.2.0 keep three mistakes: each game records its rule.
- Before the first ranked game, a player chooses where to start. Bronze is the default and works as before (first 5 games: wins double, losses free).
- Silver, Gold or Emerald starts a placement at the bottom of that rank: 5 games, wins count double, never past Emerald III (1199 points).
- The third loss in total drops to the bottom of the rank below. Two more games follow, whenever that happens, and each loss in them drops another rank. Bronze I is the floor. So a placement is 5 to 7 games.
- Losses cost no points except through a drop. Giving up and running out of time are losses.
- Players in a placement are not on the leaderboard, and their best rank is set when it ends.
- The choice is made once, when the first game starts.

## Where it is

- Engine: the flag `kOneMistake`. Puzzle making is unchanged.
- Server: `server/ranked.cpp`, with the table `ranked_placements` (a row only during a placement) and the column `ranked_games.one_mistake`.
- Extension: `ranked/placement.js` (the choice), `game/ranked-game.js` (playing and the result), `shared/ranks.js` (wording).

## Next

1. Merge the pull request when CI passes. Merging publishes the new words in `privacy.md` ("placement progress"), which Tyler approved on 2026-12-24.
2. Wait until the store approves 1.2.0.
3. Back up the public database, then update the public server, **before** releasing the extension. On the old server, the new extension would allow three mistakes and ignore the choice.
4. Take new store screenshots, then release when Tyler asks.

## Not checked

- Upgrading a copy of the real public database (the test uses an invented one).
- A real Google account, and a real screen reader.

Known limit: anyone who stays on 1.2.0 keeps three mistakes. Once most players have updated, the server can require the one-mistake rule.
