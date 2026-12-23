# iPhone app

**Status:** In progress. Step 1 (engine) is done, and an early version of step 2 (game screen) builds. Nothing has been watched running in the simulator yet.

**Updated:** 2026-12-23

**Plan:** a native SwiftUI app with every extension feature, sharing the same Google account through the server. The full plan is in the Claude plan file `system-reminder-the-user-entered-plan-partitioned-adleman.md`; its build order is: 1 engine, 2 storage and game screen, 3 home, new game, high scores, stats, settings, learn, 4 server, sign-in, sync, daily and ranked, 5 App Store readiness. The server part (several Google client IDs, Sign in with Apple) is being done separately in `server/`.

## Done

- `ios/ios.xcodeproj`, target `ios`: iPhone only, portrait, iOS 26+, Swift 6, C++20 with `-Wall -Wextra`.
- The app compiles the repo's `engine/*.cpp` directly (each `ios/ios/Engine/engine-*.cpp` just includes one), so there is one copy of the engine. `EngineAPI.h` is the bridging header.
- `Engine.swift` wraps the engine and reads `game_view`. `GameModel.swift`, `BoardView.swift` and `ContentView.swift` are a first playable game screen: pick a level, enter digits and notes, undo, erase, hint, give up, three mistakes, keep playing, clock, and the game is kept between launches.
- Tests (`ios/iosTests`, Swift Testing): the daily puzzles in `tests/fixtures/dailies.txt` match exactly; new puzzles are valid; moves, scoring, save and reload; three mistakes then keep playing. All 4 passed on 2026-12-23 on the iPhone 17 simulator.

## Broken or not checked

- The game screen has only been built, not played: the simulator didn't attach and Xcode's previews refuse this project.
- Run the tests with the **iosTests** scheme. It doesn't build the app first, so build the `ios` scheme before it. Fix: in Xcode, add `ios` under iosTests' Target Dependencies, or add iosTests to the `ios` scheme's Test action. `ENABLE_DEBUG_DYLIB` is off in the app so the tests can link to it.
- The game screen doesn't yet use the extension's wording, saved-data names (`SAVE_KEYS`), scores, stats, theme or keyboard shortcuts.
- The project is called `ios`; the plan's name was `SudokuForFun`.

## Next

1. Play a game in the simulator and fix what turns up.
2. Port `game/game-rules.js`, `game-scores.js`, `game-controls.js` and `game-screen.js`: wording, scores (total = score × level multiplier), top 50, stats v2, paper and dark themes, pause.
3. Save data in the extension's JSON shapes so cloud sync can share it.
4. Then the Home, Daily, Ranked, Learn and You tabs.
