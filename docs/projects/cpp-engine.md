# C++ engine

**Status:** In progress. The engine is finished and tested; it needs merging into `main`
**Updated:** 2026-12-22

One Sudoku engine for both the extension and a future server, so both make the same daily puzzle. It replaces the JavaScript solver in `shared/solver-basics.js`, `shared/solver-techniques.js` and `shared/puzzle-maker.js`.

## Done
- Recorded answers from the JavaScript solver: `tools/export-fixtures.mjs`, `tests/fixtures/`.
- The engine: solving, rating, puzzle making, daily puzzles, game rules, hints, undo and saved games (`engine/`).
- The version for Chrome, in `shared/wasm/`. GitHub rebuilds it and fails if it differs.
- Checked on 2026-12-22: all 20 engine test groups pass. Every daily for 2026 to 2028 is the same in the normal and Chrome versions.

## Next
1. Merge `cpp-engine` into `main` with a pull request.
2. Carry on with [daily puzzles](daily-puzzles.md), which connects the engine to the game.

## Good to know
- **The extension doesn't use the engine yet.** Until it does, a change to the rules must be made in both the JavaScript and the C++.
- The order of pattern checks and random numbers decides every daily puzzle. See "Engine rules" in `AGENTS.md` before touching it.
- Hints differ from the JavaScript on purpose: with no cell selected, the engine fills the easiest next cell and names the technique, instead of picking a random cell.
- Building it is explained in `RUNNING_LOCALLY.md`, "Changing the engine". On the main Windows PC, the tools are in `%USERPROFILE%\cpp-tools`: add `llvm-mingw\bin` and `pyenv\Scripts` to `PATH`, and pass `emsdk` to `tools/build-wasm.ps1`. If you ever reinstall Emscripten there, set `EMSDK_ARCH=x86_64` first, because the PC has an ARM processor.
