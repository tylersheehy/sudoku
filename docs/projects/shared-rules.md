# Shared C++ rules

**Status:** In progress on branch `shared-rules`. Phase 1 (C++20 `rules/` library, C/WASM API, native tests, clang-format, clang-tidy, WebAssembly build and Node WASM test) is built and passing. Thin JS and Swift wrappers are next.

**Updated:** 2026-12-24

## Done

- Added pure C++20 `rules/` library (kept separate from `engine/` so `kGeneratorVersion` and daily puzzle seeds never change):
  - `rules/rules.hpp`, `rules/rules-api.h`: shared C++ declarations and flat C ABI for WebAssembly and Swift.
  - `rules/dates.cpp`: UTC day numbers, `day_before`, Monday-first week, daily level by weekday, countdown text and streak rules.
  - `rules/scores.cpp`: difficulty levels, multipliers, time formatting, top-50 high scores and per-level statistics summaries.
  - `rules/ranks.cpp`: rank/division math, points to next, placement progress/stakes, decay text and ranked result wording.
  - `rules/text.cpp`: hint explanations, solved/practice/gave-up messages and lesson explanations (Markdown or HTML bold).
  - `rules/sync.cpp`: saved-game header inspection (`SDKU` v1) and cloud-sync conflict resolution (`choose_sync_copy`).
  - `rules/api.cpp`: `extern "C"` exports compiled into `shared/wasm/sudoku.wasm`.
- Wired `rules/` into `CMakeLists.txt`, `.clang-tidy`, `.github/workflows/ci.yml` (`plan`, `clang-format`, `clang-tidy`) and `README.md`.
- Added native `doctest` suite `tests/rules/rules-tests.cpp` and Node WebAssembly test `tests/extension/rules-wasm.test.mjs`.
- Rebuilt `shared/wasm/sudoku.js` (6,907 B) and `shared/wasm/sudoku.wasm` (82,566 B) with `tools/build-wasm.ps1`.
- Passing checks on Windows: `clang-format`, `clang-tidy`, `ctest` (`engine-tests`, `rules-tests`), `node --test tests/extension/rules-wasm.test.mjs`, `npm run lint`.

## Next

1. Replace duplicated pure logic in Chrome extension JS (`shared/levels.js`, `shared/daily-dates.js`, `shared/scores.js`, `shared/ranks.js`, `learn/lesson-explain.js`, `background/saved-games.js`, `background/cloud-sync.js`) with thin wrappers calling `shared/wasm/sudoku.wasm`, keeping JS only for DOM, events, `chrome.storage` and `fetch`.
2. Run full `npm test` and Playwright browser suite (`npm run test:browser`) to confirm zero regressions.
3. On `ios-app`, compile `rules/*.cpp` directly into the iPhone app (matching `ios/ios/Engine/engine-*.cpp`), include `rules/rules-api.h` in `EngineAPI.h`, and replace `ios/ios/Rules/*.swift`, `LessonText.swift`, `SaveReader.swift` and `CloudSync.swift` decisions with thin Swift wrappers.

## Broken or not checked

- Extension JS pages and `background/` still use their existing JS implementations until step 1 above.
- Full Playwright browser suite and `tests/extension/wasm-parity.test.mjs` have not been re-run on `shared-rules` yet (only `rules-wasm.test.mjs` and `daily-dates.test.mjs`).
- Not yet wired into `ios-app`.
