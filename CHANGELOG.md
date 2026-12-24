# Change log

What changed in each version, newest first. "For players" is what someone using the extension notices. "Behind the scenes" is everything else.

Add a line under **Unreleased** with every change. When a version is released, rename that section to the version and date, and start a new one. Work that isn't finished is in [docs/projects/](docs/projects/README.md).

## Unreleased

### For players
- Run Sudoku for Fun as a standalone web app (and installable Safari home-screen app) in addition to the Chrome extension, using the same boards, daily puzzle and interface.
- Share spoiler-free result cards for daily puzzles (a 3×3 grid of solved boxes, time and streak) and ranked games (rank, points gained and progress bar).
- Challenge a friend to race your exact puzzle with a compact, tamper-checked challenge code or link, including your time to beat and a winner comparison when they finish. Paste a code from the home page or open a link directly.
- On iPhone, starting a friend challenge now warns you if it would replace a game you haven't finished. A link opened from another app asks first.
- Completing a row, column or 3×3 box now triggers a celebratory ripple across those cells (skipped when Reduced Motion is enabled).
- The number pad now shows how many of each digit remain to be placed. Double-click (or double-tap / long-press on iPhone) a digit to lock it for rapid one-tap entry.
- Optional tactile board sounds on the web and Chrome extension (off by default in Settings) and Taptic Engine haptics on iPhone (on by default in Settings).
- On iPhone: native share sheets, friend challenge deep links and paste sheet, Home Screen quick actions (Play Ranked, Daily Puzzle, Continue Game), and a two-column layout on wider screens.
- Choose where to start in ranked. Before your first ranked game you can pick Bronze (Easy puzzles, the usual start), Silver (Medium), Gold (Hard) or Emerald (Expert). Five placement games then decide your rank, up to Emerald III, and wins count double. Your third loss moves you down a rank; you then play two more games, and each loss moves you down again. You join the leaderboard when your placement is finished.
- One wrong digit now loses a ranked game. It used to take three. A ranked game started before the update keeps its three mistakes.
- A ranked win now earns 20 points before the speed and streak bonuses. That is the old 15 plus the 5 for no mistakes, which every win now has.
- In Diamond and above, you now lose 10 points a day after 30 days without a finished ranked game. It stops at Emerald III, or as soon as you finish a game, won or lost. The Ranked page shows how long you have, and the home page warns you in the last week. Your best rank never drops.

### Behind the scenes
- The iPhone app tells iOS that it opens `sudokuforfun://` links, so tapping a challenge link in another app opens the puzzle. The Mac build now also runs for the `shared-rules` branch and when `rules/` changes.
- Added a shared C++ `rules/` library (dates, streaks, levels, scores, statistics, ranks, game/lesson wording, sync decisions, completion wave bitmasks, spoiler-free share cards and Base62 + CRC-16 friend challenge codes with unique-solution verification) compiled into `shared/wasm/sudoku.wasm` and included directly by the iPhone app via `ios/ios/Engine/rules-*.cpp` and `RulesBridge.swift`.
- Added dual-mode JS shell support: `shared/save-data.js` and `shared/cloud.js` + `shared/web-cloud.js` run identically on `chrome.storage.local` + service worker in extension mode and `localStorage` + direct HTTPS `/v1/*` in standalone web app mode. Added root `index.html`, `site.webmanifest` and `tools/web-server.mjs` (outside extension packaging folders).
- Added multi-origin CORS support to `server/` (comma-separated `SUDOKU_ORIGIN` for extension, HTTPS web app and localhost dev) alongside Sign in with Apple (`server/apple.*`) and multi-client Google verification from the `ios-app` branch.
- Added `docs/apple-and-web-architecture.md` documenting product benchmarks, C++/CSS/Swift/JS architecture, viral loops and multi-model delegation.
- Updated `tools/checks/project.mjs` to enforce the 400-line limit on `.h` and `.swift` files and track `rules/` in `README.md`.
- The server works out points lost by not playing whenever it needs them, so nothing has to run every day.
- The server runs placements and applies the one-mistake rule itself, so a changed extension can't claim a rank. It must be updated before this version is released.
- A new test upgrades a 1.2.0 database with a ranked game under way and checks that nothing in it changes.

## 1.2.0 (in review at the Chrome Web Store)

Includes everything listed under 1.1.0, which was never released on its own.

### For players
- A new icon in the colours of the game: one Sudoku box on paper, with a blue cell in the middle.
- Ranked games. Press "Play ranked", and the game picks a puzzle to match your rank. Win points to climb from Bronze to Legend, with three divisions in each rank. Speed, no mistakes and winning in a row earn more. There are no hints, and three mistakes is a loss. Your first five games count double and can't lose you points. Needs signing in.
- A main leaderboard, ordered by rank points.
- One daily puzzle instead of six. It is the same for everyone and gets harder from Monday to Sunday. It has its own leaderboard, right on the page, and counts how many days in a row you've solved it.
- A Settings page. Change your leaderboard name, sign out or delete your account. Choose your own keys for undo, erase, notes, hint and pause. Pick the theme, how the board is shaded, whether the clock shows, and whether leaving the tab pauses the game.
- Your rank and the top of the main leaderboard are on the home page.
- Optional sign-in with Google, from a button at the top of the home, Ranked and Daily puzzle pages. Everyone starts as a guest. Playing without it works as before, and nothing is sent anywhere until you sign in.
- A leaderboard for the daily puzzle, under a name you choose. Puzzles finished offline, or up to a week before signing in, are sent later.
- Saved games, scores, statistics and finished lessons follow you between computers. The newest save wins.
- You can sign out, or delete your account and everything stored with it.
- The Daily puzzle page works better with a keyboard, a screen reader and narrow windows. The Report links are easier to read.
- Leaderboard names that disguise blocked words with digits or spaces are refused. Innocent names such as "BadmintonFan" are allowed.
- New privacy policy, covering what is stored if you sign in.
- When a game is finished, the number pad and the board's shading go away, so the solved board and your result stand out.
- If Chrome is still using an older version's settings after an update, the game now says so and shows how to fix it.

### Behind the scenes
- A new test plays a whole session like a real player, on a made-up account and against the real server program: a guest game, signing in, a ranked win and loss, the daily puzzle, settings and a second computer.
- A ranked game lost within a second or two now counts as a loss. The server used to refuse it as "too fast", a rule meant only for wins.
- The server hands out each ranked puzzle, times it, replays the moves and works out the points itself, so a changed extension can't claim a score.
- A test upgrades a database from before ranked games and checks that nothing in it changes.
- The server container now uses the same compiler family as the engine tests to avoid a build failure.
- The server can now check a real Google sign-in. It only accepts sign-ins made for this game, and never receives a name or email address. Signing in, the leaderboard and deleting the account worked with a real Google account on 2026-12-23.
- Publishing now stops if the server has no public address, or if the privacy policy still says nothing is sent.
- Added a one-command setup for putting the server on a free Oracle machine, with HTTPS and nightly backups. GitHub rehearses it on every change. The server is now online at sudoku-for-fun.duckdns.org, and the extension uses it.
- Backups are deleted before they are 14 days old, as the privacy policy promises.
- GitHub checks every six hours that the server is running.
- New tests: Chrome stopping the extension in the middle of sending, and computers whose clocks are ten minutes wrong.
- Store pictures of the sign-in and leaderboard, made with invented players.
- Checking a sign-in with Google no longer holds up other players' requests.
- Moderators can review nickname reports, hide a name or restore it and clear its reports.
- The server can now apply request limits separately for players behind a trusted HTTPS proxy.
- The server prepares tomorrow's puzzles in advance. Other requests can continue while it makes a puzzle.
- Compared free hosting options for the server. No player data has been moved online.
- The server now returns the player's account number and chosen nickname at sign-in so another computer can recognize them.
- Prepared a separate test to check whether Google can identify the same player twice without requesting their name or email.
- Added a Windows launcher and a check that saved puzzles survive replacing the server.
- Built a local server to check daily results move by move, rank players, handle nickname reports and sync saved games between devices. Nothing is online yet.
- Added server checks for account deletion, session security, simultaneous saves and restoring backups. These checks will run before changes can be merged.
- All contact with the server is in `background/`. Pages save as they always have.
- Browser tests with two computers sharing one account and a stand-in server.

## 1.1.0 (released as part of 1.2.0)

### For players
- Daily puzzles: a new puzzle every day for each of the six levels, the same for everyone. They work offline. The clock runs from the moment you open one until you finish, even while paused or closed.
- Hints teach more: with no cell selected, a hint fills in the easiest next cell and names the technique that finds it, instead of picking a random cell.
- Making a puzzle no longer freezes the page.
- If a saved game can't be opened, the game says so and keeps a copy, instead of silently starting a new one.
- On a Mac, the Erase button's tooltip says "Delete", the key's name on Mac keyboards, instead of "Backspace".

### Behind the scenes
- New Sudoku engine in C++ (`engine/`), compiled for Chrome in `shared/wasm/`. It gives the same answers as the old JavaScript solver, and the game and lessons now use it.
- Games saved by 1.0.x are converted when first opened. The old save is left in place.
- The old solver moved to `tests/reference-js/` and no longer ships.
- Recorded answers from the JavaScript solver (`tests/fixtures/`), used to prove the two match.
- Automatic checks on every push: code style, bug patterns, engine tests, memory checks, test coverage, and the real extension played in Chrome with screenshots and video.
- Security checks for code, dependencies and leaked passwords or keys.
- `npm run screenshots` takes the store screenshots.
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
