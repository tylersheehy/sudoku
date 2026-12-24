# Apple & Web Product Architecture

> Multi-platform product and technical architecture for **Sudoku for Fun** across the Chrome Extension (Manifest V3), Standalone Web App / PWA, and native iPhone/iPad SwiftUI app.

---

## 1. Product Design Benchmark Analysis

Sudoku for Fun combines tactile newspaper craftsmanship with proven retention, competition, and clarity mechanics from leading puzzle and skill platforms:

| Benchmark | Mechanic Adapted | Implementation in Sudoku for Fun |
| --- | --- | --- |
| **NYT Games / Wordle** | Spoiler-free share cards, daily UTC cadence, visible streaks | `rules_daily_share_card` renders a 3×3 emoji grid (white for clue-only boxes, blue for clean solved boxes, yellow if a hint was used) alongside elapsed time, mistakes, and streak. `rules_day_number` and `rules_daily_level` drive one shared daily puzzle that escalates from Monday/Tuesday (Easy) to Sunday (Evil). |
| **Chess.com** | Multi-tier Elo ladder, placement choice, sudden-death stakes, speed bonus, high-elo decay | 8 ranks × 3 divisions (`Bronze I` to `Legend III`, 100 pts/division via `rules_rank_of`). New players choose Bronze, Silver, Gold, or Emerald once (`rules_rank_start_text`) and play 5–7 placement games (2× win points, capped at `1199` Emerald III; 3rd loss drops a rank). Ranked games enforce 1-mistake sudden death (`kOneMistake`), a per-rank `target_ms` speed bonus curve, and `10` pts/day decay in Diamond+ (`1200+`) after 30 idle days. |
| **Duolingo** | Habit momentum, clear progress bars, approachable micro-lessons | Daily streaks (`rules_streak_current`, `rules_streak_add`), division progress bars (`into / 100` in UI and `rules_ranked_share_card`), and 12 bite-sized technique lessons plus a Basics vocabulary lesson with interactive replays and matching practice boards. |
| **Good Sudoku** | Newsprint + blue ballpoint typography, completion waves, digit pips, fast-fill lock | Warm newsprint palette (`--bg: #ece6d9`, `--cell: #faf7f0`, `--pen: #1f4fb8`) pairing serif clues (`--font-clue`) with crisp UI pen digits (`--font-num`) and a dark slate mode. Completing a row, column, box, or all 9 of a digit triggers completion waves (`rules_completed_houses`, `rules_completed_digits`); the pad tracks remaining counts and supports double-click / double-tap digit lock. |
| **Apple HIG** | Taptic Engine feedback, VoiceOver, Dynamic Type, Reduced Motion, native sharing | Native iOS `UIImpactFeedbackGenerator` / `UINotificationFeedbackGenerator` on placements, completions, and mistakes; per-cell `accessibilityLabel` and trait states in `BoardView.swift`; `.minimumScaleFactor(0.5)` on pencil marks; Reduced Motion-safe wave feedback; native `ShareLink` for result cards and challenge URLs; and Home Screen Quick Actions. |

---

## 2. Unified C++20 / CSS / Swift / JS Shell Architecture

To guarantee identical puzzle generation, scoring, rank math, streak boundaries, sync conflict resolution, and share formatting across Chrome, Safari/Web, and iPhone without duplicating business rules, pure logic lives in C++20 and compiles directly to both WebAssembly and native ARM64 Mach-O.

```mermaid
flowchart TD
  subgraph Core["Shared C++20 Core"]
    E["engine/ (Frozen Generator, Solver & kGeneratorVersion)"]
    R["rules/ (Dates, Scores, Ranks, Text, Sync, Share & Challenges)"]
    H["rules/rules-api.h & engine/api.cpp (Plain C ABI)"]
    E --> H
    R --> H
  end

  subgraph WebTargets["Web & Chrome Targets (WebAssembly)"]
    W["shared/wasm/sudoku.wasm & sudoku.js (Emscripten)"]
    RW["shared/rules-wasm.js & shared/puzzle-worker.js"]
    EXT["Chrome Extension MV3 (home, game, ranked, daily, learn, stats, settings)"]
    PWA["Standalone Web App / PWA (index.html, site.webmanifest)"]
    SD["shared/save-data.js (chrome.storage.local or localStorage)"]
    BG["background/*.js (MV3 Service Worker)"]
    WC["shared/cloud.js + shared/web-cloud.js"]
    H --> W --> RW
    RW --> EXT
    RW --> PWA
    EXT --> SD
    PWA --> SD
    EXT --> BG
    PWA --> WC
  end

  subgraph AppleTarget["Apple Target (Native ARM64 Mach-O)"]
    IE["ios/ios/Engine/engine-*.cpp & rules-*.cpp"]
    EH["ios/ios/Engine/EngineAPI.h (Swift Bridging Header)"]
    SW["SwiftUI App (GameModel, RankedPlay, BoardView, Cloud)"]
    H --> IE --> EH --> SW
  end

  subgraph Backend["C++20 Server (Oracle Cloud / Local)"]
    SRV["server/ (HTTPS API /v1/*, Move Replay, Ranked & Daily Logic)"]
    DB["SQLite WAL (users, daily_puzzles, daily_scores, ranked_players, cloud_saves)"]
    SRV --> DB
  end

  BG -->|"HTTPS /v1/*"| SRV
  WC -->|"HTTPS /v1/* (or tools/web-server.mjs proxy)"| SRV
  SW -->|"URLSession HTTPS /v1/*"| SRV
```

### Why `engine/` and `rules/` Stay Separate

- **Frozen puzzle determinism:** `engine/` contains `kGeneratorVersion` and the PRNG/search order that generates every daily puzzle. Keeping `rules/` in its own directory guarantees that evolving rank wording, share cards, or challenge codecs never alters historical or future daily puzzle seeds.
- **Single C ABI surface (`rules/rules-api.h`):** All text functions write UTF-8 into caller-owned buffers and return byte counts (`-1` bad argument, `-2` buffer too small), matching `engine/api.cpp`:
  - **Dates & streaks:** `rules_day_number`, `rules_day_before`, `rules_daily_level`, `rules_week_of`, `rules_ms_to_next_day`, `rules_until_next`, `rules_streak_current`, `rules_streak_add`.
  - **Levels & scores:** `rules_level_total`, `rules_level_multiplier_text`, `rules_format_time`, `rules_count_word`.
  - **Ranks & placements:** `rules_rank_of`, `rules_rank_name`, `rules_points_to_next`, `rules_placement_progress`, `rules_placement_stakes`, `rules_first_games_text`, `rules_decay_text`, `rules_signed_points`, `rules_rank_change_text`, `rules_rank_news_text`, `rules_rank_loss_text`, `rules_rank_after_text`, `rules_rank_start_text`.
  - **Game text & lesson explanations:** `rules_hint_text`, `rules_solved_text`, `rules_practice_solved_text`, `rules_gave_up_text` (supporting Markdown `**bold**` for SwiftUI and `<b>bold</b>` for DOM).
  - **Save & sync arbitration:** `rules_read_save_meta` (`SDKU` v1 binary header reader) and `rules_choose_sync_copy` (clock-skew-aware conflict resolver returning keep-both, keep-cloud, or keep-local).
  - **Completion waves, sharing & challenges:** `rules_completed_houses` (27-bit row/col/box mask), `rules_completed_digits` (9-bit digit mask), `rules_daily_share_card`, `rules_ranked_share_card`, `rules_encode_challenge`, and `rules_decode_challenge`.

### Shared Assets Across Chrome & iOS

- **Visual design tokens:** `shared/theme.css` defines the newsprint and dark-slate CSS custom properties; `ios/ios/Assets.xcassets/*.colorset` mirrors the exact same semantic palette (`PaperPage`, `PaperSurface`, `PaperCell`, `PaperInk`, `PaperPen`, `PaperPeer`, `PaperSame`, `PaperSelected`, `PaperWrong`, `PaperGood`).
- **Automated asset sync:** `tools/make-ios-files.mjs` transforms `learn/lesson-list.js` and `learn/lessons-data.js` into `ios/ios/Learn/lessons.json` (adapting desktop `"Click"` prompts to `"Tap"`) and rasterizes `shared/ranks.svg` at 288×288 into `ios/ios/Assets.xcassets/rank-*.imageset/`.
- **Thin wrappers:** JS pages load `shared/wasm/sudoku.wasm` once via `shared/rules-wasm.js`; the iOS target compiles `engine/*.cpp` and `rules/*.cpp` directly as C++20 translation units via `ios/ios/Engine/EngineAPI.h`.

---

## 3. Dual-Mode JS Shell Design

The web codebase runs unchanged as both a **Chrome Extension (MV3)** and a **Standalone Web App / PWA** by isolating browser-specific persistence and network transport behind two thin boundaries:

1. **Persistence (`shared/save-data.js`):**
   - Defines canonical `SAVE_KEYS` (`sudoku.game.v2`, `sudoku.daily.v1.`, `pencilmark.scores.v1`, `pencilmark.stats.v1`, `sudoku.learn.v1`, `sudoku.daily-streak.v1`, `sudoku.preferences.v1`, plus online keys `sudoku.account.v1`, `sudoku.sync.v1`, `sudoku.results.v1`, `sudoku.ranked.v1`, `sudoku.ranked-result.v1`, `sudoku.rank.v1`, `sudoku.retry.v1`, `sudoku.before-sign-in.v1`).
   - When `chrome.storage.local` is present (extension mode), `storeGet` / `storeSet` read and write asynchronously and perform a one-time migration from `localStorage`.
   - When `chrome.storage` is absent (standalone web / mobile Safari), the shell falls back transparently to JSON-serialized `localStorage` under the same `SAVE_KEYS`.
2. **Cloud transport (`shared/cloud.js` + `shared/web-cloud.js`):**
   - **Extension mode:** `shared/cloud.js` delegates all server work via `chrome.runtime.sendMessage({ cloud, ... })` to the MV3 service worker (`background/cloud.js`), which serializes sync queues, holds retry alarms (`chrome.alarms`), and performs Google OAuth via `chrome.identity`.
   - **Web / PWA mode:** `shared/web-cloud.js` implements the same `askCloud(command, details)` contract directly in the page over HTTPS `fetch` to `/v1/*` endpoints, handling session tokens (`X-Session-Token`), visibility/online catch-up listeners, and guest-first offline play.
3. **Standalone Web Entry & Local Dev Proxy:**
   - Root `index.html` routes directly into the home/game shell (and preserves `#challenge=<code>` deep links).
   - `site.webmanifest` provides PWA metadata, display mode (`standalone`), theme color, and icons so desktop Chrome/Edge and iOS Safari ("Add to Home Screen") launch it full-screen.
   - `tools/web-server.mjs` serves the repository with correct `.wasm`, `.mjs`, and `.webmanifest` MIME types and optionally proxies `/v1/*` requests to `SUDOKU_API_URL` to avoid CORS friction when testing against a local or staging server.

---

## 4. Viral Growth & Retention Loops

- **Daily Habit Loop:** Every player receives the same UTC puzzle (`rules_daily_level`), sees a live UTC reset countdown (`rules_until_next`), and protects a multi-day streak (`rules_streak_add`).
- **Spoiler-Free Share Cards:**
  - **Daily / Standard (`rules_daily_share_card`):** Outputs the date, difficulty, solve time, mistakes, hints used, streak, and a 3×3 emoji grid representing the 9 Sudoku boxes without leaking a single digit.
  - **Ranked (`rules_ranked_share_card`):** Outputs current rank, point delta, difficulty, time, win streak, promotion callout, and a 10-segment division progress bar.
- **Tamper-Checked Friend Challenges:**
  - Any valid puzzle and target solve time encodes into a compact URL-safe token (`rules_encode_challenge`) via a 46-byte binary frame: 1-byte header (format version `1` + difficulty), 2-byte little-endian `target_seconds`, 41-byte nibble-packed 81-cell clue grid, and 2-byte `CRC-16-CCITT` checksum, Base62-encoded.
  - Opening `#challenge=<code>` on the web/extension or `sudokuforfun://challenge/<code>` on iPhone runs `rules_decode_challenge`, which verifies the Base62 alphabet, byte length, CRC-16 checksum, clue count (`>= 17`), and runs an embedded `FastSolver` check (`count == 1`) to guarantee the puzzle is valid and uniquely solvable before launching the race.
- **Ranked Placement Tension:** Allowing experienced players to opt into Silver, Gold, or Emerald placements eliminates bronze-tier boredom while 1-mistake sudden death (`kOneMistake`) and 2× placement wins create high-stakes shareable outcomes.

---

## 5. Multi-Model Task Delegation Matrix

Work across the multi-platform milestone is partitioned by file ownership and verification complexity so parallel subagents never collide on shared files:

| Tier | Primary Focus | Isolated File Scope | Verification Gate |
| --- | --- | --- | --- |
| **`pro`** | Deterministic C++20 core, SwiftUI architecture, server validation & security | `engine/`, `rules/`, `ios/`, `server/`, `tests/engine/`, `tests/rules/`, `tests/server/` | `ctest`, `clang-format`, `clang-tidy`, `ios.yml` (`xcodebuild test`) |
| **`flash`** | Dual-mode JS shell, web/PWA entry, board UX polish & animations | `shared/save-data.js`, `shared/cloud.js`, `shared/web-cloud.js`, `game/`, `index.html`, `site.webmanifest`, `tools/web-server.mjs` | `npm run lint`, `npm test`, `npm run test:browser` |
| **`flash_lite`** | Product architecture docs, local runbooks, store copy & compliance audits | `docs/apple-and-web-architecture.md`, `RUNNING_LOCALLY.md`, `CHROMEWEBSTORE.md` | `npm run lint` (`tools/checks/project.mjs`), `node tools/checks/release.mjs`, `< 400` line check |

---

## 6. Apple Ecosystem & Future Roadmap

1. **WidgetKit (Home & Lock Screen):** Lightweight timeline widgets reading `SAVE_KEYS.streak` and `SAVE_KEYS.rank` via an App Group container to display today's daily difficulty, streak flame, and rank badge at a glance.
2. **Live Activities & Dynamic Island:** During an active ranked game, display live elapsed time, the remaining window for full speed bonus (`target_ms / 2`), and the 1-mistake sudden-death indicator in the Dynamic Island and Lock Screen.
3. **App Clips & Game Center:** Host an App Clip triggered by Universal Links (`https://.../challenge/<code>`) so iPhone recipients can race a friend's `#challenge=<code>` board immediately in native SwiftUI without installing the full app, paired with optional Game Center achievements.
4. **iCloud Key-Value & Passkeys / CloudKit:** Sync lightweight preferences via `NSUbiquitousKeyValueStore`, support Passkey-backed account recovery alongside Sign in with Apple (including full Apple token revocation via `authorizationCode` on account deletion), and offer optional private CloudKit backup for guests who prefer not to create a server account.
