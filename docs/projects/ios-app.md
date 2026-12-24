# iPhone app

**Status:** In progress on the branch `ios-app`, which stays separate from `main`. Every page is written: home, game, daily puzzle, ranked, lessons, high scores, statistics, settings and the account. It was written on Windows and is **not yet compiled**; `.github/workflows/ios.yml` builds it on a GitHub Mac.

**Updated:** 2026-12-24

**Plan:** a native SwiftUI app with every extension feature, sharing the same Google account through the server. The full plan is in the Claude plan file `system-reminder-the-user-entered-plan-partitioned-adleman.md`; its build order is: 1 engine, 2 storage and game screen, 3 home, new game, high scores, stats, settings, learn, 4 server, sign-in, sync, daily and ranked, 5 App Store readiness. The server part (several Google client IDs, Sign in with Apple) is done; see Sign-in settings below.

## Done

- `ios/ios.xcodeproj`, target `ios`: iPhone only, portrait, iOS 26+, Swift 6, C++20 with `-Wall -Wextra`.
- The app compiles the repo's `engine/*.cpp` directly (each `ios/ios/Engine/engine-*.cpp` just includes one), so there is one copy of the engine. `EngineAPI.h` is the bridging header.
- `Engine/` also has the Swift wrapper (`Engine.swift`) and what the screen reads (`GameView.swift`), including daily games, hints and the one-mistake rule that ranked needs.
- `Game/`: `GameModel.swift` (opening, moves, clock, pause, saving, counting wins), `RankedPlay.swift` (ranked games), the board, controls, covers and the ranked result, in the extension's wording.
- `Rules/`: ported from the extension: level multipliers, scores (top 50), statistics, daily dates and streak, ranks, messages. The planned shared C++ rules (branch `shared-rules`) are meant to replace these and `Learn/LessonText.swift`, so keep them free of screen code.
- `Learn/`: the 13 lessons with worked examples, trying it yourself, new examples and practice games. `lessons.json` and the rank badges are copies made by `tools/make-ios-files.mjs`: run it again after changing the extension's.
- `Online/`: requests, Google and Apple sign-in, syncing (same rules as `background/cloud-sync.js`), daily results, leaderboards and ranked games with placements, one mistake and decay. The session token is in the Keychain. Guests send nothing.
- `Storage/`: saved data under the extension's names and in its JSON shapes. `Preferences` leaves out the extension's keyboard shortcuts and adds the theme; it isn't synced.
- `Screens/`: the other pages. The paper and dark colours are colour sets in `Assets.xcassets`.
- The bundle IDs are the real ones, the shared `ios` scheme builds the app and runs its tests, and `tools/draw-icons.mjs` draws the app icon.
- `.github/workflows/ios.yml` builds, tests and photographs the app on a GitHub Mac for every push to `ios-app` or `shared-rules` that touches it. The pictures are attached to the run as `iphone-screens`. In debug builds, `-showPage game` (or another page) opens a page straight away.
- Tests (`ios/iosTests`, Swift Testing): the daily puzzles in `tests/fixtures/dailies.txt` match exactly; new puzzles are valid; moves, scoring, save and reload; three mistakes then keep playing. Those 4 passed on 2026-12-23 on the iPhone 17 simulator. The others are newer and have not run yet: rules, games, lessons, and going online against a pretend server (`FakeServer.swift`).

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

- **Updated on 2026-12-24 (`shared-rules` branch):** Integrated `ios/` alongside `shared-rules` and added direct C++ `rules/` compilation (`ios/ios/Engine/rules-*.cpp`, `RulesBridge.swift`), Taptic Engine haptics (`Game/Haptics.swift` + Settings toggle), house completion spring wave (`BoardView.swift`), remaining digit counts + double-tap/long-press digit lock (`GameControls.swift`), native `ShareLink` cards (`RankedCard.swift`, `DailyScreen.swift`, `GameScreen.swift`), Friend Challenge deep links (`sudokuforfun://challenge/<code>`) & `ChallengeSheet` (`HomeScreen.swift`), Home Screen Quick Actions (`MyApp.swift`), and adaptive regular-width two-column layout (`GameScreen.swift`). Expanded `iosTests/RulesTests.swift` and `iosTests/GameModelTests.swift`.
- **Challenge links:** `ios/Info.plist` registers `sudokuforfun` in `CFBundleURLTypes`, so other apps can open `sudokuforfun://challenge/<code>`. Xcode adds the rest of the settings to it. It sits beside the `ios/` folder because Xcode would copy it in as an ordinary file otherwise. A test checks the built app has it; opening a link from another app has not been tried. If a link would replace an unfinished game, the app asks first (`GameModel.readChallenge`, `MyApp.swift`); the paste sheet shows a warning line, like "New game".
- **Mac runs so far:** none has compiled anything. Runs `51657678222`, `51661974366` and `51676531634` all ended with "The job was not acquired by Runner of type hosted". GitHub is short of Macs (https://github.com/actions/runner-images/issues/15291). `macos-26` machines only have Xcode 26, which can't read this project. Re-run until a Mac is assigned.
- **macOS CI checklist:** double-check `SceneDelegate` quick-action witness under Swift 6 `MainActor` isolation, `PasteButton(payloadType: String.self)` imports, and `NumberPad` tap latency with `.onTapGesture(count: 2)`.
- Everything written on 2026-12-24 (including the static review fixes below) is uncompiled and untested until the Mac workflow passes. Run `51657678222` failed after 15 minutes with `The job was not acquired by Runner of type hosted even after multiple attempts` on `xcode-27`; push run `51660016778` was still queued at handoff.
- Local edits (not yet committed or pushed, so not in run `51660016778`):
  - `ios/ios/Online/GoogleSignIn.swift`: added `import SwiftUI` so `WebAuthenticationSession` resolves from `_AuthenticationServices_SwiftUI`.
  - `ios/ios/Learn/LessonScreen.swift`: wrapped `"**How to spot it.** " + model.lesson.look` in `Text(.init(...))` so Markdown bold renders instead of literal `**`.
  - `ios/ios/Online/Cloud.swift`: added a `beginBackgroundTask(withName:expirationHandler:)` expiration handler, `.invalid` check, cancellation of `backgroundWork`, and single-end cleanup in `catchUpBeforeSleep()`.
  - `ios/ios/Online/SaveReader.swift`: checked save format version byte `b[4] == 1` to match `engine/state-format.cpp`.
  - `ios/ios/Screens/SettingsScreen.swift`: updated the "Pause when I leave the app" footer to mention ranked games alongside daily puzzles, added the signed-in rank summary row linking to Ranked, and added an About section (Privacy policy link and app version).
  - `ios/ios/Screens/HomeScreen.swift`: showed `"Practice: <lesson title>"` on the Continue button when resuming a practice game, and added the `HomeLeaderboard` card (top 5 ranked players, own row if outside top 5, full leaderboard link) to match `home/home.html`.
  - `ios/ios/Screens/AccountScreen.swift`: captured `rawNonce` locally before the async sign-in task in `signInWithApple(_:)`.
  - `ios/ios/Screens/DailyScreen.swift`: added the daily clock rules note matching `daily/daily.html`.
  - `ios/ios/Game/BoardView.swift` and `ios/ios/Learn/LessonBoard.swift`: added `.minimumScaleFactor(0.5)` to pencil-mark digits for narrower screens.
  - `ios/iosTests/OnlineTests.swift`: added tests for `GoogleSignIn.fingerprint(of:)` (matching `server/apple.cpp` SHA-256 hex) and `SaveReader` version validation.
- App Store icon check: `ios/ios/Assets.xcassets/AppIcon.appiconset/icon-1024.png` is `1024x1024`, 8-bit RGB (no alpha channel).
- Apple token revocation note: deleting an Apple-signed-in account will need `AccountScreen.swift` to also send `credential.authorizationCode` so the server can exchange it for a refresh token and call Apple's revoke endpoint using the Team ID, Key ID, and `.p8` key once a paid Apple Developer account exists.
- Signing in with a real Google or Apple account, and anything against the real server. The public server first needs its update for the iPhone client, Apple, placements and one mistake.
- Nobody has played the app by hand, or tried it with VoiceOver or large text.
- `ENABLE_DEBUG_DYLIB` is off in the app so the tests can link to it. Xcode's previews refuse the project.
- The project is called `ios`; the plan's name was `SudokuForFun`.
- Cross-checked (no issues found): `lessons.json` schema vs `Lesson.swift`, all `Color("...")` names vs `Assets.xcassets`, `StepReader` byte layout vs `engine/techniques.cpp`, `GameView` byte offsets vs `engine/state-format.cpp`, `RankText` wording vs `shared/ranks.js`, nickname validation vs `server/leaderboard.cpp`, and OAuth/bundle IDs in `GoogleSignIn.swift` and `project.xcproj` vs `server/deploy/compose.yaml`.

## Next

1. Fix what the Mac build, tests and pictures show.
2. Update the public server (owner), then sign in with a real account on an iPhone and play a ranked game.
3. App Store. Needs a paid Apple Developer account, also for Sign in with Apple:
   - `privacy.md` only describes the Chrome extension. It has to mention the iPhone app and Apple before release. The owner approves the wording.
   - Deleting an account that signed in with Apple should also revoke Apple's token, which Apple asks for. The server doesn't do that yet.
   - `PrivacyInfo.xcprivacy` declares the account number and saved games. The same answers go in App Store Connect.
   - Screenshots, description, age rating and signing.
