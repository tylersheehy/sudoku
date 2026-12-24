# iPhone app

**Status:** In progress on the branch `ios-app`, which stays separate from `main`. The game screen, home page, daily puzzle, high scores, statistics and settings are written, but **not yet compiled**: they were written on Windows. The next push builds them on a Mac.

**Updated:** 2026-12-24

**Plan:** a native SwiftUI app with every extension feature, sharing the same Google account through the server. The full plan is in the Claude plan file `system-reminder-the-user-entered-plan-partitioned-adleman.md`; its build order is: 1 engine, 2 storage and game screen, 3 home, new game, high scores, stats, settings, learn, 4 server, sign-in, sync, daily and ranked, 5 App Store readiness. The server part (several Google client IDs, Sign in with Apple) is done; see Sign-in settings below.

## Done

- `ios/ios.xcodeproj`, target `ios`: iPhone only, portrait, iOS 26+, Swift 6, C++20 with `-Wall -Wextra`.
- The app compiles the repo's `engine/*.cpp` directly (each `ios/ios/Engine/engine-*.cpp` just includes one), so there is one copy of the engine. `EngineAPI.h` is the bridging header.
- `Engine/` also has the Swift wrapper (`Engine.swift`) and what the screen reads (`GameView.swift`), including daily games, hints and the one-mistake rule that ranked needs.
- `Game/`: `GameModel.swift` (opening, moves, clock, pause, saving, counting wins), the board, the controls and the screen, in the extension's wording.
- `Rules/`: ported from the extension: level multipliers, scores (top 50), statistics, daily dates and streak, ranks, messages.
- `Storage/`: saved data under the extension's names and in its JSON shapes. It is only on the phone until sync exists. `Preferences` leaves out the extension's keyboard shortcuts and adds the theme.
- `Screens/`: home, level picker, high scores, statistics, settings. The paper and dark colours are colour sets in `Assets.xcassets`.
- The bundle IDs are the real ones, the shared `ios` scheme builds the app and runs its tests, and `tools/draw-icons.mjs` draws the app icon.
- `.github/workflows/ios.yml` builds, tests and photographs the app on a GitHub Mac for every push to `ios-app` that touches it. The pictures are attached to the run as `iphone-screens`. In debug builds, `-showPage game` (or another page) opens a page straight away.
- Tests (`ios/iosTests`, Swift Testing): the daily puzzles in `tests/fixtures/dailies.txt` match exactly; new puzzles are valid; moves, scoring, save and reload; three mistakes then keep playing. Those 4 passed on 2026-12-23 on the iPhone 17 simulator. `RulesTests` and `GameModelTests` are newer and have not run yet.

## Sign-in settings

- **Bundle ID:** `com.tylersheehy.sudokuforfun`, registered with Google. The Xcode project uses it.
- **Google:** iOS OAuth client `621723618058-faosa03qgpklshi9eukkgjupmecuon2t.apps.googleusercontent.com`, in the same Google Cloud project as the Chrome extension's, so the same Google account is the same player.
  - Sign in with `ASWebAuthenticationSession`, OAuth with PKCE, scope `openid`.
  - The redirect is `com.googleusercontent.apps.621723618058-faosa03qgpklshi9eukkgjupmecuon2t:/oauth2redirect`.
  - Exchange the code at `https://oauth2.googleapis.com/token` (no client secret), then send the **access token**: `POST /v1/auth/google {"token"}` → `{user_id, nickname, token}`.
- **Apple:** `POST /v1/auth/apple {"token": identityToken, "nonce": raw nonce}` → the same reply.
  - Set the Apple request's `nonce` to the lowercase hex SHA-256 of the raw nonce.
  - Needs the Sign in with Apple capability.
- **Server:** `https://sudoku-for-fun.duckdns.org`. Send no `Origin` header, and keep the newer session from the `X-Session-Token` reply header.
  - The live server accepts the iPhone client and Apple only after the owner redeploys with the new `server/deploy/compose.yaml`.
  - `tests/server/test-server` accepts any Apple token, for trying it locally.

## Broken or not checked

- Everything written on 2026-12-24 is uncompiled and untested, and so is the Mac workflow itself.
- Nobody has played the app by hand, on a simulator or an iPhone, or tried it with VoiceOver or large text.
- `ENABLE_DEBUG_DYLIB` is off in the app so the tests can link to it. Xcode's previews refuse the project.
- The project is called `ios`; the plan's name was `SudokuForFun`.

## Next

1. Push, then fix what the Mac build, tests and pictures show.
2. Learn: the lessons and practice games.
3. Server: sign-in, cloud sync, the daily leaderboard, and ranked with placements, one mistake and rank decay (see [ranked.md](ranked.md), [placements.md](placements.md) and [rank-decay.md](rank-decay.md)). `Rules/Rank.swift` and the engine's one-mistake flag are ready for it.
4. App Store: privacy answers, screenshots, signing. Needs an Apple Developer account.
