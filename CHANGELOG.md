# Change log

What changed in each version, newest first. "For players" is what someone using the extension notices. "Behind the scenes" is everything else.

Add a line under **Unreleased** with every change. When a version is released, rename that section to the version and date, and start a new one. Work that isn't finished is in [docs/projects/](docs/projects/README.md).

## Unreleased

### For players
- Daily puzzles: a new puzzle every day for each of the six levels, the same for everyone. They work offline. The clock runs from the moment you open one until you finish, even while paused or closed. (Planned for 1.1.0.)
- Hints teach more: with no cell selected, a hint fills in the easiest next cell and names the technique that finds it, instead of picking a random cell. (Planned for 1.1.0.)
- Making a puzzle no longer freezes the page. (Planned for 1.1.0.)
- If a saved game can't be opened, the game says so and keeps a copy, instead of silently starting a new one. (Planned for 1.1.0.)
- On a Mac, the Erase button's tooltip says "Delete", the key's name on Mac keyboards, instead of "Backspace". (Planned for 1.0.2.)

### Behind the scenes
- New Sudoku engine in C++ (`engine/`), compiled for Chrome in `shared/wasm/`. It gives the same answers as the old JavaScript solver, and the game and lessons now use it.
- Games saved by 1.0.x are converted when first opened. The old save is left in place.
- The old solver moved to `tests/reference-js/` and no longer ships.
- Recorded answers from the JavaScript solver (`tests/fixtures/`), used to prove the two match.
- Automatic checks on every push: code style, bug patterns, engine tests, memory checks, test coverage, and the real extension played in Chrome with screenshots and video.
- Security checks for code, dependencies and leaked passwords or keys.
- Publishing to the Chrome Web Store now requires the checks to pass first, and only works from `main`.
- Project rules moved from `CLAUDE.md` to `AGENTS.md`, so Codex, Antigravity and Claude Code all follow the same ones.
- This change log, and a status file for each unfinished project.

## 1.0.1 (2026-11-12)

### For players
- Home page: start a new game, continue a saved one, open lessons, and see the top 5 scores.
- Statistics page: games started, games won, win rate, wins without mistakes, best score, and fastest and average times for each difficulty.
- Paper theme, with a switch to the dark theme.
- "New game" menu for choosing a difficulty.
- Lessons: step-by-step replays, a "New example" button, a basics lesson, and definitions for Sudoku words.

### Behind the scenes
- First version uploaded to the Chrome Web Store by GitHub.

## 1.0.0 (2026-11-11)

- First release: six difficulty levels, notes, hints, undo, pause, scoring, high scores, keyboard play and 12 technique lessons.
