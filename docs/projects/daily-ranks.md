# Daily skill ranks

**Status:** In progress on `daily-ranks`, based on `e3dc75b`.
**Updated:** 2026-12-23

## Done

Reviewed the daily leaderboard and verified result format. The server can calculate ranks on demand without storing another player profile.

## Next

Implement and test the rolling rating, rank artwork, compatibility and database upgrade. No deployment or release is planned here.

## Privacy review before rollout

A player's current skill rank and division will appear beside their visible leaderboard name. Only the player gets their precise rating. The calculation uses existing daily results. No new account details are collected. Review the published policy separately before enabling public ranks.

## Unchecked

Local and CI tests pending. No production checks.
