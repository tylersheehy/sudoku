# Rank decay

**Status:** In progress. Built and tested on the branch `rank-decay`, with a pull request open; not merged, on the public server or released
**Updated:** 2026-12-24

For the version after 1.2.0, together with [ranked placements](placements.md).

## The rules

- Diamond and above (1200 points or more) lose points after 30 days without a finished ranked game: 10 after each full day from the 31st.
- It stops at the top of Emerald III (1199 points). Ranks below Diamond never decay.
- Finishing any ranked game, won or lost, starts the 30 days again. Points already lost are not given back.
- The best rank never drops. The leaderboard and the level of the next puzzle use the decayed points.

## Where it is

- Server: `points_at` in `server/ranked.cpp` works the points out from `points` and `updated_at` when they are needed. Nothing runs daily, and the database format is unchanged. The next finished game stores the result.
- Extension: `decayText` in `shared/ranks.js`, shown on the Ranked page, and on the home page in the last week.

## Next

1. Merge the pull request when CI passes.
2. It goes live with the server update in [placements.md](placements.md). Follow the steps there.

Players on 1.2.0 lose points too once the server is updated, but see no warning.

## Not checked

- A real screen reader.
