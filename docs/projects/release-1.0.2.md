# Release 1.0.2

**Status:** Ready to release, after the `cpp-engine` branch is merged into `main`
**Updated:** 2026-12-22

A small release: on a Mac, the Erase tooltip says "Delete" instead of "Backspace".

## Done
- The change is in `game/game-controls.js` (commit `a3e9f14`), on the `cpp-engine` branch but not on `main`.
- Automatic publishing works: GitHub uploaded 1.0.1 on 2026-11-12.

## Next
1. Confirm in the Chrome Web Store dashboard that 1.0.1 is approved. Don't release while a version is in review.
2. Look at the tooltip on a real Mac. The automatic tests run on Linux, so they don't cover it.
3. Set `version` in `manifest.json` to `1.0.2`. Update the version tables in `CHROMEWEBSTORE.md` and `CHANGELOG.md`.
4. Merge to `main`, then follow "Releasing a new version" in `RUNNING_LOCALLY.md`.

## Good to know
- The store screenshots still show the version before 1.0.1 and need retaking.
- The package will also contain `shared/wasm/`, which the game doesn't use yet. It is harmless.
