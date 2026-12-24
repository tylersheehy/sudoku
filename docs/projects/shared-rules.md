# Shared C++ rules

**Status:** In progress on branch `shared-rules`. C++20 `rules/` library (including `rules/share.cpp` for completion waves, spoiler-free share cards, and friend challenge codes with unique-solution verification), WebAssembly rebuild, dual-mode JS shell wrappers, and iPhone `ios/ios/Engine/RulesBridge.swift` bridge are all implemented.

**Updated:** 2026-12-24

## Done

- Pure C++20 `rules/` library (kept separate from `engine/` so `kGeneratorVersion` and daily puzzle seeds never change):
  - `rules/rules.hpp`, `rules/rules-api.h`: shared C++ declarations and flat C ABI for WebAssembly and Swift.
  - `rules/dates.cpp`, `rules/scores.cpp`, `rules/ranks.cpp`, `rules/text.cpp`, `rules/sync.cpp`, `rules/api.cpp`.
  - `rules/share.cpp`: newly completed row/column/box/digit bitmasks, spoiler-free Daily & Ranked share cards, and Base62 + CRC-16-CCITT friend challenge encode/decode with embedded unique-solution backtracking solver.
- Rebuilt `shared/wasm/sudoku.js` (7,661 B) and `shared/wasm/sudoku.wasm` (105,368 B) with `tools/build-wasm.ps1`.
- Wired `shared/rules-wasm.js`, `shared/share.js`, `shared/sound.js`, `shared/web-cloud.js`, `game/game-challenge.js`, and existing pages (`daily/`, `game/`, `home/`, `ranked/`, `settings/`, `stats/`) to the compiled C++ rules.
- Wired `rules/*.cpp` directly into the iPhone app (`ios/ios/Engine/rules-*.cpp`, `EngineAPI.h`, `RulesBridge.swift`) and refactored `ios/ios/Rules/*.swift`, `SaveReader.swift`, and `CloudSync.swift` to delegate to C++.
- Passing checks on Windows: `clang-format`, `ctest` (`engine-tests`, `rules-tests`, `server-tests`, all 18 `parity-*` tests), `npm test` (`daily-dates`, `rules-wasm`, `wasm-parity`), `node tools/export-fixtures.mjs --check`, `node tools/checks/release.mjs`.

## Next

1. Run `.github/workflows/ios.yml` on macOS to compile and test the updated `ios/` SwiftUI + C++ `rules/` bridge and inspect simulator screenshots.
2. Migrate `learn/lesson-explain.js` and `background/saved-games.js` / `background/cloud-sync.js` (where service worker cannot dynamically import WASM) if desired; `shared/web-cloud.js` already uses `_rules_read_save_meta` and `_rules_choose_sync_copy`.
3. Configure a web OAuth client ID if live Google sign-in is wanted in standalone web app mode.

## Broken or not checked

- iOS Swift/C++ compilation and Swift Testing suite have not been run locally (Windows host) and await the GitHub Actions macOS runner.
- `learn/lesson-explain.js` and MV3 `background/` service worker remain on their existing JS implementations (MV3 service workers don't support dynamic WASM `import()`).
