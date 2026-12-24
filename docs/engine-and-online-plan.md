# Shared C++20 Sudoku engine, daily puzzles, leaderboard and sync

> The approved design, written before the work began in December 2026. It is a reference: what is done and what is next is in [projects/](projects/README.md). Where the two disagree, the project file is newer. "The brief" is the original request, which assumed Java code that never existed here.

## Context

The goal is one Sudoku engine, compiled to WebAssembly for the Chrome extension and natively for a server, so both produce the same daily puzzle. Leaderboards and cloud sync build on that.

The brief assumed existing Java. **There is none** on disk or in any fetched branch's history. The logic is JavaScript, in an extension already on the Chrome Web Store (1.0.1). Every "Java" rule in the brief is applied to that JavaScript instead.

### Decisions made

| # | Decision |
|---|---|
| D1 | Port from this repo's JavaScript |
| D2 | Full scope in stages, with a release after offline dailies |
| D3 | Keep the current pages and root `manifest.json`; no `extension/` folder or popup |
| D4 | The C++ engine replaces the JavaScript solver everywhere, lessons included |
| D5 | Dailies work offline; the daily clock never pauses; limited anti-cheat is accepted |
| D6 | Hint still fills a cell. With no selection it picks the easiest next cell and names the technique |
| D7 | Players type their own leaderboard nickname |
| D8 | Sync clash: newest save wins, no dialog |
| D9 | Compiled wasm is committed; CI rebuilds it and fails on a mismatch |

### Where this departs from the brief

| Brief | Plan | Why |
|---|---|---|
| `extension/popup.*`, `extension/wasm/` | Existing pages, `shared/wasm/` | D3; `tools/package.ps1` already ships `shared/` |
| Three engine files | Split further | AGENTS.md's 400-line limit |
| Required `host_permissions` | `optional_host_permissions`, requested on the "Sign in" click | A new required host makes Chrome disable the extension for existing users until they accept a warning |
| Three tables | Adds `daily_sessions`, `daily_puzzles`, `nickname_reports` | Session starts, caching and moderation need storage |
| Five endpoints | Adds sign-in, nickname, report and account deletion | Needed by D7 and the privacy policy |

## Architecture

```
            engine/ (C++20, integers only, no I/O, no clock)
            /                                        \
    Emscripten                                      native
        |                                              |
 shared/wasm/sudoku.{js,wasm}                    server/ (cpp-httplib)
   |                    |                         |           |
 shared/engine.js   shared/engine-worker.js     SQLite     Google
 current game       generation (never blocks)   (WAL)      token check
   |                    |                         |
 game/ learn/ home/ ----+--- shared/cloud.js -----+  HTTPS via proxy
   |                                              |
 chrome.storage.local --- background.js (alarms: retry submits)
```

```
CMakeLists.txt
engine/     sudoku.hpp, prng.hpp, sudoku.cpp (grid, search, propagation),
            techniques.cpp, advanced-techniques.cpp, puzzle-maker.cpp,
            game-state.cpp, state-format.cpp, api.cpp
server/     main.cpp, routes-daily.cpp, routes-sync.cpp, routes-account.cpp,
            auth.cpp, database.cpp, rate-limit.cpp, schema.sql, Dockerfile
shared/     + wasm/, engine.js, engine-worker.js, levels.js, grid.js,
            save-upgrade.js, cloud.js        - solver-*.js, puzzle-maker.js
daily/      daily.html, daily.css, daily.js (pick a level, leaderboard)
tests/      reference-js/ (old solver), fixtures/, engine/, server/, extension/
tools/      + export-fixtures.mjs, build-wasm.ps1, emsdk-version.txt
```

`daily/` must be added to `tools/package.ps1`, AGENTS.md and README.md.

## 1. JavaScript to C++20 mapping

| Source | Symbols | C++ equivalent | Behavior to preserve or change |
|---|---|---|---|
| `shared/solver-basics.js` | `POP`, `ROW`, `COL`, `BOX`, `UNITS`, `PEERS`, `sees`, `digitOf` | `constexpr std::array` tables, `std::popcount`, `std::countr_zero` | Same unit order: rows 0-8, columns 9-17, boxes 18-26. UI copies of the tables stay in `shared/grid.js` |
| | `shuffle` (`Math.random`) | `shuffle(span, SplitMix64&)` | Same Fisher-Yates order and number of draws |
| | `search(grid, limit, randomize)` | `SearchResult search(const Grid&, int, SplitMix64*)` | Fewest candidates first; lowest index wins ties; stops early below 2 |
| | `elim`, `assign` | Same names on `std::array<uint16_t,81>` | Same recursion order, because traces depend on it |
| | global `TRACE`, `traceAssign` | Optional `Trace*` argument | Global removed |
| `shared/solver-techniques.js` | `rate` and its technique functions, `TECHS`, `pat`, `used`, `steps` | `Rating rate(const Grid&, StepSink*)`, `struct Pattern` | Same technique order. Singles sweep the whole board in one step; others stop at the first pattern |
| | `forcing` | `forcing()` | Keeps testing against the board snapshot from the start of the sweep |
| `shared/puzzle-maker.js` | `DIFFS` | `constexpr Difficulty[6]`; labels and multipliers in `shared/levels.js` | Level/cap: Easy 1/1, Medium 2/2, Hard 3/3, Expert 4/4, Evil 5/5, Insane 6/99 |
| | `attempt` | `Attempt attempt(int, SplitMix64&)` | Same removal rule |
| | `generate`, `generatePractice` | `generate_puzzle` | **Changes:** 4,096-attempt limit replaces the 4-15 second budgets. Closest-level fallback unchanged |
| | `TYPE_LEVEL`, `PRACTICE_BUDGET_MS` | Technique IDs 0-11; budgets removed | |
| `game/game-rules.js` | `fresh`, `S` | `struct Game`; `S` becomes a view of it | `sel`, `notesMode`, `busy` stay in JavaScript |
| | `snapshot`, `undo` | Ring of 300 `{values, notes}` snapshots | Undo keeps hints, mistakes, tries and score. Saves keep the last 100 |
| | `input`, `erase`, `locked`, `clearPeerNotes`, `giveUp`, `afterChange` | `Game::apply(Action)` | Points 10/3/1, three mistakes, "Keep playing" |
| | `hint` | `Game::hint` | **Changes** when nothing is selected (D6) |
| | `save`, `load` | `export_state`, `import_state` | JSON becomes binary; old saves are upgraded |
| `game/game-scores.js`, `shared/scores.js` | scoring and statistics | Stay in JavaScript | Not engine logic. Random entry IDs may stay |
| `learn/lesson-examples.js` | `makeExample`, `exampleFromPuzzle` | Call `generate_puzzle` and `rate_steps` | Same example object shape |

### Random numbers

SplitMix64. A bounded draw is `(uint64_t(next() >> 32) * n) >> 32`.

This allows stronger parity than the brief expected. If the test harness feeds the old JavaScript `u32 / 2^32` from the same generator, `(Math.random() * n) | 0` gives exactly the same integer. So **the same seed must give the same board in both languages**, not just similar statistics.

**Intentional differences**
- Live games were never seeded, so past boards can't be regenerated. Saved games keep their stored boards.
- The time budget is gone, so slow computers no longer get different results.
- The unselected hint is no longer random.

**Seeds:** `mix64(yyyymmdd << 16 | difficulty << 8 | GENERATOR_VERSION)` for dailies and 64 bits from `crypto.getRandomValues` for normal games. Attempt `k` gets its own stream, `mix64(seed + k * 0x9E3779B97F4A7C15)`.

**Freeze rule:** any generator or grader change alters future dailies. It needs a new `GENERATOR_VERSION` with a future start date, and older versions keep working for older dates. Frozen fixtures enforce this.

**Attempt limit evidence** (current JavaScript, 2,000 attempts per level):

| Level | On target | ms per attempt |
|---|---|---|
| Easy | 100% | 2.5 |
| Medium | 98.2% | 4.4 |
| Hard | 32.9% | 4.6 |
| Expert | 0.85% | 4.6 |
| Evil | 9.4% | 4.9 |
| Insane | 34.5% | 3.5 |

At 0.85%, missing 4,096 times in a row is about a 1-in-10^15 event. Expert averages roughly 120 attempts, or half a second, so generation runs in a worker.

## 2. Binary formats (version 1, little-endian)

### `export_state` / `import_state`

| Offset | Size | Field |
|---|---|---|
| 0 | 4 | Magic `SDKU` |
| 4 | 1 | Version = 1 |
| 5 | 1 | Flags: 0 daily, 1 unlimited mistakes, 2 practice, 3 practice technique not found, 4 log overflow, 5 one mistake ends the game (ranked, only with flag 0); the rest 0 |
| 6 | 1 | Difficulty 0-5 |
| 7 | 1 | Status: 0 playing, 1 won, 2 failed, 3 gave up |
| 8 | 4 | Day `YYYYMMDD`, or 0 |
| 12 | 2 | Generator version |
| 14 | 1 | Practice technique 0-11, or 0xFF |
| 15 | 1 | Hardest technique 0-11; 0xFE nested guessing |
| 16 | 4 | Elapsed seconds (normal games) |
| 20 | 8 | Started at, Unix ms |
| 28 | 8 | Last event at, Unix ms |
| 36 | 2 | Score before multiplier |
| 38 | 2 | Mistakes (saturating) |
| 40 | 1 | Hints left 0-3 |
| 41 | 1 | Reserved 0 |
| 42 | 2 | Undo count, max 100 |
| 44 | 2 | Log count, max 2,048 |
| 46 | 2 | Reserved 0 |
| 48 | 4 | Body length |
| 52 | 123 | Clues, solution, values: 41 bytes each, 4 bits per cell |
| 175 | 92 | Notes, 9 bits per cell |
| 267 | 33 | Hinted, revealed, awarded: 11-byte bitsets |
| 300 | 81 | Tries per cell |
| 381 | 133 x undo | Snapshots: values (41) + notes (92) |
| then | 6 x log | Move log |
| end | 4 | CRC-32 of everything before it |

Largest blob: 25,973 bytes. Buffers and server limit: 32,768.

**Import checks**, all done on a temporary copy so a failure leaves the current game untouched:
- Length at least 385, at most 32,768, and exactly equal to the length implied by the counts. Check counts before multiplying.
- Magic, version, CRC, enum ranges, and all reserved and padding bits zero.
- Solution is a valid full grid, clues match it, and given cells still hold their clue.
- Values 0-9. The CRC catches corruption only; it is not a security check.

### Move log (dailies only)

6 bytes: `uint32 dt_ms`, `uint8 cell`, `uint8 value`.

| Value | Meaning |
|---|---|
| 0 | Erase |
| 1-9 | Enter digit |
| 0x11-0x19 | Toggle note |
| 0x21-0x29 | Hint filled this digit |
| 0x40 | Undo (cell = 0xFF) |
| 0x41 | Keep playing after three mistakes (cell = 0xFF) |

Notes are included because undo can revert a note, so replay needs them. Backwards clock jumps record 0. After 2,048 entries the game continues but is unranked, and the player is told.

## 3. C ABI and memory rules

All are `extern "C" EMSCRIPTEN_KEEPALIVE`. Zero or more is success. Errors: -1 bad argument, -2 buffer too small, -3 corrupt data, -4 unsupported version, -5 action not allowed.

```cpp
uint32_t engine_version();   // ABI << 16 | GENERATOR_VERSION

// Pure; run in the worker. Clues and solution are 81 bytes each.
int32_t generate_daily(uint32_t yyyymmdd, int32_t difficulty,
                       uint8_t* out_clues, uint8_t* out_solution);
int32_t generate_puzzle(uint32_t seed_lo, uint32_t seed_hi, int32_t difficulty,
                        int32_t technique /* -1 = any */, uint32_t max_attempts,
                        uint8_t* out_clues, uint8_t* out_solution,
                        uint8_t* out_meta /* 8: hit, level, hardest, clue count, 0... */);
int32_t rate_steps(const uint8_t* clues, uint8_t* out, uint32_t cap);

// One current game per wasm instance.
int32_t game_new(const uint8_t* clues, const uint8_t* solution, int32_t difficulty,
                 uint32_t day, int32_t technique, uint32_t flags, double now_ms);
int32_t game_action(int32_t action, int32_t cell, int32_t value, double now_ms);
int32_t game_view(uint8_t* out, uint32_t cap);
int32_t get_hint(int32_t selected_cell /* -1 = none */,
                 uint8_t* out /* 4: cell, digit, technique, unit */);
int32_t export_move_log(uint8_t* out, uint32_t cap);
int32_t export_state(uint8_t* out, uint32_t cap);
int32_t import_state(const uint8_t* in, uint32_t len);
```

- `get_hint` only looks; `game_action` with the hint action applies the same choice.
- `rate_steps` returns -2 if the buffer is too small, never a cut-off list.
- `now_ms` is an integer-valued double, converted to `uint64_t` on entry.

**Memory**
1. `shared/engine.js` allocates one 256 KB scratch buffer with `_malloc` at start-up and keeps it for the page's life. No allocation per call.
2. JavaScript owns the buffer. C++ never returns or keeps pointers to it.
3. JavaScript copies results out with `slice()` before the next call.
4. Fixed 16 MB memory with growth off, so `HEAPU8` views stay valid.
5. **1 MB stack.** Emscripten's 64 KB default is risky because `elim` and `assign` call each other recursively.

**Build flags:** the brief's, plus `-s ENVIRONMENT=web,worker -s ALLOW_MEMORY_GROWTH=0 -s INITIAL_MEMORY=16777216 -s STACK_SIZE=1048576 -s FILESYSTEM=0` and explicit exports, including `_malloc` and `HEAPU8`.

Pages keep plain scripts: `engine.js` loads the module with `import()`. The service worker never loads wasm, because dynamic import isn't supported there.

## 4. Server

### Tables

```sql
PRAGMA journal_mode=WAL;  PRAGMA foreign_keys=ON;  PRAGMA busy_timeout=5000;

users(id INTEGER PRIMARY KEY, google_sub TEXT UNIQUE NOT NULL, nickname TEXT,
      nickname_key TEXT UNIQUE, nickname_changed_at INTEGER,
      hidden INTEGER NOT NULL DEFAULT 0, token_epoch INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL)
daily_puzzles(day, difficulty, generator_version, clues BLOB, solution BLOB,
      PRIMARY KEY(day, difficulty))
daily_sessions(day, difficulty, user_id, started_at,
      PRIMARY KEY(day, difficulty, user_id))
daily_scores(day, difficulty, user_id, hints_used, elapsed_ms, mistakes, finished_at,
      move_log BLOB, PRIMARY KEY(day, difficulty, user_id))
  INDEX daily_rank(day, difficulty, hints_used, elapsed_ms, finished_at)
cloud_saves(user_id, slot_key, revision, updated_at, edited_at, state_blob BLOB,
      PRIMARY KEY(user_id, slot_key))
nickname_reports(reporter_id, reported_id, created_at,
      PRIMARY KEY(reporter_id, reported_id))
```

All user references use `ON DELETE CASCADE`.

### Endpoints

| Endpoint | Behavior |
|---|---|
| `POST /v1/auth/google` | Google token in, session token out |
| `PUT /v1/me/nickname`, `DELETE /v1/me` | Set nickname; delete account and all its data |
| `GET /v1/daily` | Clues, server time, generator version. First signed-in request records the start. Future days return 400 |
| `POST /v1/daily/submit` | Replays and checks the log; first verified finish wins; repeats return the stored result |
| `GET /v1/leaderboard` | `limit` 1-100, plus the caller's rank and time |
| `POST /v1/leaderboard/report` | Report a nickname, once per reporter |
| `GET /v1/sync`, `PUT /v1/sync/{slot_key}` | Slots: `game`, `progress`, `daily-0` to `daily-5`. A `base_revision` mismatch returns 409 with the server's blob, revision and `edited_at` |

### Submit checks

1. The replayed log ends on the solution, and every logged hint matches it.
2. The server counts hints and mistakes itself. Games using "Keep playing" are unranked.
3. At least 400 ms per placed digit on average.
4. `elapsed_ms` is the larger of the log total and `finished_at - session start`, so opening the puzzle early can't shorten the time.
5. `finished_at` is at most 2 minutes ahead of the server and before 12:00 UTC the next day. Late submissions are accepted for 7 days, to cover offline play.

### Sync with newest-save-wins

```
move -> save locally -> wait 3 s (or tab hidden) -> PUT with base_revision
                                                     |-- 200: store revision
                                                     '-- 409: compare edited_at
        local newer: PUT again using the server's revision (3 tries, then wait)
        server newer or equal: replace the local save and redraw
```

- `edited_at` is corrected by the measured server clock difference, and the server caps it at its own time.
- The `game` and `daily-N` slots hold `export_state` blobs, and the server checks them with `import_state`. `progress` holds JSON for scores, statistics and lessons, max 64 KB.
- **Consequence of D8:** if two devices both progress while offline, the older one's changes are lost. That includes its scores and statistics.

## 5. Security gaps and open decisions

| Topic | Default in this plan |
|---|---|
| Google sign-in | `getAuthToken` with only the `openid` scope. Server checks the token was issued to **our** client ID, otherwise another app's token would work. M4 starts with a spike proving that Google's check returns a stable account ID; fallback is `launchWebAuthFlow` with an ID token and nonce |
| Session token | HMAC-SHA256 over version, key ID, user, epoch, issue and expiry times. 30 days, renewed after 7. Raising `token_epoch` signs out everywhere |
| Secrets | Environment variables only; two active keys allow rotation. Never log tokens |
| Rate limits | Per IP and per user: sign-in 10/min, submit 10/min, sync 60/min, reads 120/min. Trust forwarded IPs only from our proxy |
| CORS | Allow only the extension's origin. This is not authentication |
| Clock skew | 2 minutes; the UTC day comes from the server |
| Nicknames | 3-20 ASCII letters, digits, spaces, `_` or `-`; unique ignoring case; blocklist; one change a day; hidden after 3 reports pending review; shown with `textContent` |
| Fake scores | Accepted limit (D5): a careful cheat can still compute the answer |
| Old JavaScript solver | Move to `tests/reference-js/`, not delete: it regenerates fixtures. It never ships |
| Extension ID | Add the store item's public `key` to the manifest for local sign-in; `package.ps1` strips it |

**Needed from you before M4:** where to host, which domain, and who handles nickname reports. M0-M3 don't depend on this.

## 6. Milestones

Finish and merge the pending 1.0.2 branch first. No C++ tools are installed here, so M1 begins with CMake, Ninja, Visual Studio Build Tools and the pinned Emscripten SDK. CI covers Linux.

**M0. Fixtures from the JavaScript.** `tools/export-fixtures.mjs` loads the three solver files in Node with a seeded `Math.random`. It exports at least 1,000 seeded boards per level (200 for Expert) with full ratings, steps and traces. It also exports unique, multiple-solution, unsolvable and invalid grids, plus scripted games covering input, undo, hints and mistakes.
```
node tools/export-fixtures.mjs --check
```

**M1. C++ engine.** Must match every fixture exactly. Run with address and undefined-behavior sanitizers, and fuzz `import_state`.
```
cmake -S . -B build/native -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build/native --parallel
ctest --test-dir build/native --output-on-failure --parallel 8
```

**M2. WebAssembly.** The same fixtures run through wasm. Native and wasm must agree on every daily for 2026-2028, compared by hash. CI's Linux build is the canonical one to commit, avoiding differences between operating systems.
```
emcmake cmake -S . -B build/wasm -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build/wasm --parallel
node --test tests/extension/
```

**M3. Extension on the new engine, with offline dailies. Release 1.1.0.** Upgrade saved games, switch the game and lessons over, add `daily/`. Dailies use their own save, so they never replace the game in progress. Update the manifest CSP, `package.ps1`, README, AGENTS.md, RUNNING_LOCALLY.md and CHROMEWEBSTORE.md. The privacy promise stays true.

**Checkpoint:** see how players respond before running a server.

**M4. Server.** Sign-in spike first, then schema, endpoints, Dockerfile, backups with a tested restore, and a health check.
```
ctest --test-dir build/native -L server --output-on-failure
```

**M5. Accounts, leaderboard and sync. Release 1.2.0.** Add `identity`, `alarms`, `oauth2` and the optional host. Queue failed submits in `chrome.storage.local`; retry after 1 minute, backing off to 60. Retry on network errors, 401 (after signing in), 408, 429 and 5xx; drop other 4xx and tell the player. **Publish the new privacy policy and store disclosures before release.**

**CI:** new `.github/workflows/ci.yml` runs the native, sanitizer, wasm, server and browser suites as parallel jobs. `publish.yml` must require it to pass.

## 7. Tests

The repo has no tests today. Use doctest for C++, Node's built-in runner for JavaScript, and Playwright for the loaded extension.

```
ENGINE                                      PLAYER FLOWS (browser)
[M1] search: 0, 1, 2+ solutions             [M3] CRITICAL: 1.0.1 save opens in 1.1.0
[M1] rate: each technique, nested guessing  [M3] CRITICAL: game rules unchanged
[M1] generate: hit, closest fallback        [M3] CRITICAL: all 12 lessons, new example, replay
[M1] daily: bad date, bad level             [M3] new game twice quickly: first one cancelled
[M1] actions: every type, every refusal     [M3] daily offline; clock runs while hidden
[M1] state: round trip, each check, fuzz    [M3] wasm fails to load: clear message, save kept
[M2] native = wasm for all dailies          [M5] sign in, cancel, expire, delete account
SERVER                                      [M5] finish offline, reconnect, appears once
[M4] sign-in: wrong audience, expired       [M5] double submit; browser closed while queued
[M4] submit: forged, too fast, late, repeat [M5] two devices: newer wins, both directions
[M4] sync: 409, bad blob, too large         [M5] empty leaderboard; player outside top 50
[M4] leaderboard ties, rank, hidden user    [M5] nickname taken, blocked, reported
[M4] rate limits, CORS, two writers
```

Current coverage: 0 of 24 groups. Each is written alongside its milestone.

### Failure modes

| Failure | Handling | Player sees |
|---|---|---|
| Upgrade can't read an old save | Old key kept for one release | Message; save not erased |
| Extension and server disagree on a daily | Compare clues; use the server's before the first move | Nothing, or "can't be ranked" if already playing |
| Generation stalls the page | Worker; cancel ends it | "Setting up" with working buttons |
| Service worker stops mid-submit | Queue saved first; submit is repeatable | Score appears later |
| Flood of old-day requests | Dailies only from launch date; cached; one generation at a time; tomorrow's made early | Nothing |
| Database lost | Backups and tested restore | Local games unaffected |

No critical gaps remain if these are built as listed.

### End-to-end verification

1. Load 1.0.1 unpacked, start a game, switch to the new build, and confirm the board, notes, undo, score and time survive.
2. Compare one daily across the extension, the native test and `GET /v1/daily`.
3. Finish a daily offline, close Chrome, reconnect, and confirm exactly one leaderboard entry.
4. Corrupt a stored blob and confirm it is refused without losing the current game.
5. Change the same game in two profiles and confirm the newer one wins on both.

## What already exists

- **Reused:** solver rules, pages, scoring, statistics, `storeGet`/`storeSet`, themes, packaging and publishing.
- **Replaced:** the JavaScript solver, kept as the test reference.
- **New:** tests, C++ build, server and accounts.

## NOT in scope

- Strong anti-cheat: a solver app defeats it anyway.
- A conflict dialog or merged statistics: D8 chose newest-wins.
- Friends, streaks, notifications and other browsers: not requested.
- Multiple servers: SQLite on one machine is enough until usage shows otherwise.

## Implementation tasks

- [x] **T1 (P1)** Fixture exporter. Files: `tools/`, `tests/`. Verify: `--check`
- [x] **T2 (P1)** Engine with exact parity. Files: `engine/`, `CMakeLists.txt`. Verify: `ctest`
- [x] **T3 (P1)** State format and fuzzing. Files: `engine/state-format.cpp`. Verify: sanitizer job
- [x] **T4 (P1)** Wasm build, 1 MB stack, CI match check. Files: `shared/wasm/`, `.github/`. Verify: `ci.yml`
- [ ] **T5 (P1)** Saved-game upgrade. Files: `shared/save-upgrade.js`. Verify: 1.0.1 save test
- [ ] **T6 (P1)** Move the game and lessons to the engine. Files: `game/`, `learn/`, `shared/`. Verify: browser tests
- [ ] **T7 (P1)** Offline dailies, then release 1.1.0. Files: `daily/`, `home/`. Verify: offline browser test
- [ ] **T8 (P1)** Sign-in spike, then server. Files: `server/`. Verify: server tests
- [ ] **T9 (P1)** Accounts, submit queue and sync. Files: `shared/cloud.js`, `background/`. Verify: two-profile test
- [ ] **T10 (P1)** Privacy policy and store disclosures. Files: `privacy.md`, `CHROMEWEBSTORE.md`. Verify: before the 1.2.0 tag

### Parallel work

| Step | Modules | Depends on |
|---|---|---|
| Fixtures, engine | `tools/`, `tests/`, `engine/` | none |
| Extension | `game/`, `learn/`, `shared/`, `daily/` | wasm build |
| Server | `server/` | engine, hosting choice |
| Accounts and sync | `shared/`, `background/`, `daily/` | extension, server |

T1 to T4 run in order. The extension and server could then run in parallel worktrees, but the M3 checkpoint suggests waiting before starting the server.
