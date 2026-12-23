# Release 1.0.2

**Status:** Ready to release. The change is on `main`
**Updated:** 2026-12-22

A small release: on a Mac, the Erase tooltip says "Delete" instead of "Backspace".

## Done
- The change is in `game/game-controls.js` (commit `a3e9f14`), on `main` since 2026-12-22.
- Automatic publishing works: GitHub uploaded 1.0.1 on 2026-11-12.

## Next
1. Confirm in the Chrome Web Store dashboard that 1.0.1 is approved. Don't release while a version is in review.
2. Look at the tooltip on a real Mac. The automatic tests run on Linux, so they don't cover it.
3. Set `version` in `manifest.json` to `1.0.2`. Update the version tables in `CHROMEWEBSTORE.md` and `CHANGELOG.md`.
4. Merge to `main`, then follow "Releasing a new version" in `RUNNING_LOCALLY.md`.

## Good to know
- `main` also holds the much bigger 1.1.0, so the simplest path is to skip 1.0.2 and let [1.1.0](daily-puzzles.md) include the fix. To ship 1.0.2 alone, branch from commit `cbea376`; `publish.yml` only accepts commits on `main`, so that needs a decision first.
- The store screenshots still show the version before 1.0.1 and need retaking.
- The package will also contain `shared/wasm/`, which the game doesn't use yet. It is harmless.
