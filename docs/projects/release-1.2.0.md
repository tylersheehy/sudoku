# Release 1.2.0

**Status:** Ready to release. The steps left need Tyler
**Updated:** 2026-12-24

The first release since 1.0.1. It has the new engine, hints that name the technique, the daily puzzle, sign-in, sync, ranked games, leaderboards and the Settings page.

## Done
- Version, description, change log and store text are set for 1.2.0.
- The privacy policy for sign-in and ranked games is live.
- A test plays a whole session on a made-up account against the real server program (`tests/browser/playthrough.spec.mjs`).

## Next
1. Check in the store dashboard that 1.0.1 is approved and nothing is in review.
2. In the dashboard, copy these from [CHROMEWEBSTORE.md](../../CHROMEWEBSTORE.md): the description, the reasons for each permission, and the data-use answers. Upload the five pictures it lists (`npm run screenshots` makes them).
3. Tag the merged commit `v1.2.0` and push the tag (steps in [RUNNING_LOCALLY.md](../../RUNNING_LOCALLY.md)).
4. Approve the run in GitHub Actions. Nothing is uploaded before that.
5. After the store approves it, date 1.2.0 in `CHANGELOG.md` and `CHROMEWEBSTORE.md`, and delete this file and the finished projects' files.

## Not checked
- A ranked game with a real Google account on the public server.
- A real screen reader.
