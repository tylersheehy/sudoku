# Chrome Web Store Listing: Sudoku for Fun

> Last Updated: 2026-12-24

## Store Listing

**Extension Name**
Sudoku for Fun
<!-- Must match manifest.json "name". -->

**Short Description** (≤132 chars, matches manifest.json)
Sudoku with ranked games, a daily puzzle and lessons: six levels, notes, hints, undo, scoring, and full keyboard play.

**Detailed Description**
<!-- CWS strips markdown: paste as plain text with line breaks. -->

Play Sudoku in a full browser tab, and learn the solving techniques behind harder puzzles.

Features:
Six difficulty levels, from Easy to Insane
Ranked games: win points to climb from Bronze to Legend, with puzzles that match your rank. Experienced? Choose a higher start and play five placement games (needs signing in)
A daily puzzle, the same for everyone, that gets harder through the week, with its own leaderboard
Spoiler-free result sharing for daily and ranked games: copy a clean summary grid to share your time and streak without giving away any numbers
Playable friend challenges: share a challenge link or code so friends can race the exact same puzzle and target time
Subtle row, column, and box completion animations when you finish a unit
Remaining digit counts on the number pad so you can see at a glance which numbers still need placing
Double-click a number on the pad to lock it for fast filling across multiple cells
Optional board sounds for entering digits, pencil marks, and finishing a unit or puzzle
Optional sign-in with Google for ranked games and leaderboards, and to keep your games, scores and lessons the same on each computer
Notes (pencil marks) for tracking candidates
Up to three hints per puzzle (none in ranked games), which can name the technique behind the next step
Unlimited undo
Pause, with the clock stopping automatically when you switch tabs (ranked games and the daily puzzle keep the clock running)
Scoring with a difficulty multiplier and a high-score list
Full keyboard play: arrow keys, digits, and single-key shortcuts for every tool
12 interactive lessons that teach solving techniques with worked examples, "try it yourself" exercises and matching practice puzzles
Step-by-step replays that show each technique unfold on the board
Unlimited new examples for every technique
A "basics" lesson that explains Sudoku words like box, unit and candidate, with definitions one click away in every lesson
A home page to start a new game, continue your saved one, and see your top scores
A statistics page with games started, games won, win rate, best score and times for every difficulty
A paper theme and a dark theme
Settings for your own keyboard shortcuts, board shading, sounds and clock

How to use:
1. Click the Sudoku for Fun icon in your toolbar, or press Alt+Shift+S.
2. Pick a difficulty and start playing. Your game is saved automatically, so you can close the tab and pick up later.
3. Open "Learn techniques" to work through the lessons.

Privacy:
You can play without an account, and offline. Unless you choose to sign in, your games, scores, statistics and lesson progress stay on your device. If you sign in, our server stores an account number from Google, the leaderboard name you choose, your ranked and daily results, and your saved progress. It never receives your Google name or email address. You can delete your account at any time.

Support:
Report issues at https://github.com/tylersheehy/sudoku/issues

**Category**
Fun
<!-- Shown on the store as "Games" under Entertainment, depending on the current dashboard taxonomy. -->

**Single Purpose**
Lets you play Sudoku puzzles and learn Sudoku solving techniques in a browser tab.

**Primary Language**
English

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon | 128×128 PNG | ✅ Ready | dist/store-art/store-icon-128x128.png (same as icons/icon128.png) |
| Screenshot 1 | 1280×800 | ✅ Ready | dist/screenshots/1-game.png |
| Screenshot 2 | 1280×800 | ✅ Ready | dist/screenshots/8-ranked.png |
| Screenshot 3 | 1280×800 | ✅ Ready | dist/screenshots/2-daily-puzzles.png |
| Screenshot 4 | 1280×800 | ✅ Ready | dist/screenshots/3-lesson.png |
| Screenshot 5 | 1280×800 | ✅ Ready | dist/screenshots/4-home.png |
| Small Promo Tile | 440×280 | ✅ Ready | dist/store-art/small-promo-tile-440x280.png |
| Marquee Promo Tile | 1400×560 | ⬜ Not created | |

### Icon and promo tile
Both are drawn by `node tools/draw-icons.mjs`: one Sudoku box on paper, with a blue cell in the middle.

### Screenshot Notes
Made by `npm run screenshots`, which plays the extension with sample scores and saves the pictures in `dist/screenshots/` (not kept in git). The store takes at most five; the command also makes spare ones (statistics, sign-in, leaderboard). Run it again whenever the pages change.

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| storage | permissions | Saves the player's games, scores, statistics, completed lessons and theme, so a puzzle can be resumed later. |
| identity | permissions | Lets a player choose to sign in with Google, for ranked games and leaderboards, and to keep progress the same on several computers. Used only after clicking "Sign in with Google". Asks for the `openid` scope only, not a name or email address. |
| alarms | permissions | Sends saved progress and finished ranked and daily puzzles again later if the first try fails, for example while offline. Used only when signed in. |

No host permissions are requested. The extension has no content scripts and does not read or change any website.

## Privacy & Data Use

### Data Collection

**Does the extension collect user data?** Yes, but only after the player chooses to sign in.

Without signing in, everything is stored with `chrome.storage.local` on the device and no requests are made. After signing in, the data below is sent over HTTPS to the game's own server (`sudoku-for-fun.duckdns.org`, hosted on Oracle Cloud in the United States). There are no analytics or ads.

| Data Type | Collected? | Transmitted Off-Device? | Purpose | Shared with Third Parties? |
|-----------|-----------|------------------------|---------|---------------------------|
| Personally identifiable info | Yes | Yes | An account number from Google to recognize the player, and a leaderboard name they choose | Not sold or shared. The chosen name is public |
| Health info | No | No | | No |
| Financial info | No | No | | No |
| Authentication info | Yes | Yes | The short-lived sign-in code from Google, checked once with Google and not kept, and our own sign-in token | Google only, to check its own code |
| Personal communications | No | No | | No |
| Location | Yes | Yes | IP address only, held in memory for a short time to limit requests. The form counts it as location | No |
| Web history | No | No | | No |
| User activity | Yes | Yes | Moves and times in ranked games and daily puzzles, saved games, scores, statistics and lessons, for the leaderboard and sync | Not sold or shared. Rank points, wins, and daily times and hints are public |
| Website content | No | No | | No |

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

## Privacy Policy

**Privacy Policy URL**
https://tylersheehy.github.io/sudoku/privacy
<!-- Source: privacy.md in this repo (GitHub Pages, main branch root). The full text is only there, so there is one copy to keep correct. -->

## Distribution

**Visibility**: Public
**Regions**: All regions

## Developer Info

**Publisher Name**
Tyler Sheehy

**Contact Email**
tyler.sheehy3@gmail.com (shown publicly and must be monitored)

**Support URL**
https://github.com/tylersheehy/sudoku/issues

**Homepage URL**
https://github.com/tylersheehy/sudoku

## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 1.2.0 | 2026-12-24 | Optional Google sign-in, ranked games with a leaderboard, one daily puzzle with its own leaderboard and streak, and games, scores and lessons that follow the player between computers. Adds the `identity` and `alarms` permissions. New privacy policy, data answers, description and screenshots. Includes everything listed for 1.1.0. | Submitted 2026-12-24, in review. Uploaded by GitHub Actions (tag v1.2.0); submitted in the dashboard, because the new permissions needed their reasons first |
| 1.1.0 | not yet | Daily puzzles for every level; hints that name the technique; puzzles made without freezing the page; new engine behind the game and lessons. Adds `wasm-unsafe-eval` to the extension's security policy so it can run its own bundled WebAssembly file. No new permissions. Includes the 1.0.2 Mac tooltip fix. Upload the new screenshots and description. | Skipped: included in 1.2.0 |
| 1.0.2 | not yet | Erase tooltip says "Delete" on Mac (the key's Mac name) instead of "Backspace". | Skipped: included in 1.1.0 |
| 1.0.1 | 2026-11-12 | Home page (new game, continue, lessons, top 5 scores); Statistics page (games started, won, win rate, no-mistake wins, best score, fastest and average time, per difficulty); paper theme with dark toggle; New game difficulty menu; lesson replays, New example button, basics lesson and word tooltips. Screenshots need refreshing. | Submitted via GitHub Actions (tag v1.0.1) |
| 1.0.0 | 2026-11-11 | Initial release: six difficulty levels, notes, hints, undo, pause, scoring, high scores, keyboard play, 12 technique lessons. | Published (approved by 2026-11-12) |

## Review Notes

### Known Issues / Limitations
- Requires Chrome 116 or later.
- Saves made by pre-release builds in `localStorage` are migrated automatically on first launch.

### Pre-submit TODO
- [x] Search the Web Store to confirm "Sudoku for Fun" isn't already taken (checked 2026-11-11: no exact match)
- [x] Take screenshots (at least one at 1280×800)
- [x] Host the privacy policy and fill in its URL
- [x] Register as a developer; contact email set
- [x] Fill in the publisher name
- [x] Run `tools/package.ps1` and upload `dist/sudoku-1.0.0.zip`
- [x] Submit for review (2026-11-11)

### Automatic publishing from GitHub (done)
Workflow is written (`.github/workflows/publish.yml`); full steps in RUNNING_LOCALLY.md, "Automatic publishing".
- [x] Wait for 1.0.0 to be approved before any automated upload (published 2026-11-12)
- [x] Push branch `connect-git-to-chrome` and merge it into `main` (contains the workflow; merged 2026-11-11)
- [x] Google Cloud (project `sudoku-for-fun-514503`): enable **Chrome Web Store API**
- [x] Create a service account (no roles) and a JSON key; save it outside the repo
  - Skip the OAuth consent screen (`/auth/overview`); it isn't needed for service accounts. If console pages fail to load, use an Incognito window signed into one account.
- [x] Developer Dashboard → **Account**: add the service account email; note Publisher ID and item ID
- [x] GitHub → Settings → Environments → `chrome-web-store` with yourself as Required reviewer; add secrets `CWS_SERVICE_ACCOUNT_JSON`, `CWS_PUBLISHER_ID`, `CWS_EXTENSION_ID`
- [x] Delete the local JSON key file
- [x] First test: 1.0.1 uploaded by the workflow (2026-11-12, run 43277067546)
