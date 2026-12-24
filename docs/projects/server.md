# Server

**Status:** Local server tests pass on Windows. The server is online at https://sudoku-for-fun.duckdns.org (Oracle, set up 2026-12-23, updated for ranked games 2026-12-24). Merging code does not update it: run `cd ~/sudoku && git pull && sudo server/deploy/setup.sh` there.

**Updated:** 2026-12-24

**Before launch:** Release daily puzzles and check that players want leaderboards.

## Hosting requirements

Keep hosting free beyond any trial. Tyler uses Windows. Keep the game in Chrome with no separate website or domain purchase planned. Online features will need an HTTPS address and persistent SQLite storage. See the [dated hosting comparison](hosting.md). Tyler chose Oracle Cloud Always Free on 2026-12-23, after ruling out Railway. The steps are in the [Oracle setup guide](../oracle-setup.md).

## Done

- For the iPhone app (2026-12-23): The public settings in `server/deploy/compose.yaml` now list the iPhone app's Google client (same Google Cloud project as Chrome's) and its bundle ID `com.tylersheehy.sudokuforfun`; they take effect at the next redeploy. `SUDOKU_GOOGLE_CLIENT` now takes several client IDs separated by commas, so the Chrome extension and the iPhone app reach the same account with the same Google account. `POST /v1/auth/apple {token, nonce}` adds Sign in with Apple, which the App Store requires next to Google; it answers like `/v1/auth/google`. `apple.cpp` checks the identity token's RS256 signature against Apple's published keys (fetched at most every 10 minutes), the issuer, the app's bundle ID from `SUDOKU_APPLE_CLIENT`, the expiry and the SHA-256 of the nonce. Apple accounts are stored as `apple:` plus Apple's account number in the existing `google_sub` column, so no database change was needed and they can never match a Google account. Linux only: on Windows Apple sign-in returns 503. Checked on a Mac with stand-ins for OpenSSL: everything compiles with `-Wall -Wextra -Wshadow -Werror` and all server tests pass except the Apple signature test, which needs real OpenSSL and runs in CI; its sample token was checked separately. Not yet checked: clang-tidy, the Linux build and the container.

- One-command installation for a public Ubuntu machine in `server/deploy/`, with HTTPS from Caddy, nightly backups and a restore procedure. CI rehearses all of it with `tests/server/deploy.sh`.
- Switched the Docker build to Clang 16. GCC 12 reported out-of-bounds access while expanding the recursive search, but all callers pass 2 or 3 and the search stops at that depth. Engine code and warning settings are unchanged. Both Windows server tests, formatting, clang-tidy and lint passed on December 23.

- The [Google experiment](#google-account-experiment) passed on 2026-12-23 with Tyler's account and an OAuth client of the type "Chrome Extension". A "Web application" client does not work with it.
- `google.cpp` asks Google's token information endpoint over HTTPS and accepts a token only if it was issued to our client ID, has the `openid` scope and has not expired. If Google can't be reached, sign-in returns 503 and can be retried. Windows uses its built-in HTTPS, Linux uses OpenSSL. The database lock is not held meanwhile. On Windows, real Google refused a made-up token as expected. CI repeats that in the container.
- `SUDOKU_GOOGLE_CLIENT` holds the public OAuth client ID. Without it sign-in returns 503 and everything else works. The local launcher sets it.
- Added local moderation commands and optional trust for one proxy. Moved puzzle generation outside the shared database lock and added preparation for tomorrow. See the measurements below.

- Prepared the isolated sign-in experiment using the public Chrome and OAuth identifiers. Verified the installed public key matches the supplied store ID. The game manifest and real server are unchanged.

- Consolidated the native C++20 server, tests and extension in the shared `sudoku` folder. The server is excluded from WebAssembly.
- Successful `POST /v1/auth/google` replies contain the session `token`, the numeric local `user_id` and the saved `nickname` (an empty string until chosen). The Google subject stays on the server.
- Pinned cpp-httplib 0.28.0, SQLite 3.53.2 and nlohmann/json 3.12.0 by SHA-256. SQLite uses WAL, foreign keys and a five-second busy timeout. Writes use immediate transactions. User IDs are never reused after deletion.
- Added daily puzzles, move replay, rankings, reports, nicknames, revision-based sync, deletion, signed sessions, request limits, CORS and a health check. The server stores a Google subject ID, never an email or real name. A careful cheat can still compute a solution.
- Google verification is an interface. Tests use a fake, which is never part of the real server.
- Added a container recipe, backups, a restore test and a required server job in CI. Nothing deployed.
- Added a Windows launcher and a Python restart test. CI also replaces a Docker container using the same volume and checks a fresh backup for the original cached puzzle before requesting it again.

## Next

1. Back up and update the public server. It runs the version from before ranked games (`86ef007`), and still keeps the newest 14 backups instead of deleting them by age.
2. Decide who reviews nickname reports. Review the starter blocklist and policy for restoring hidden names. Three distinct reports hide a player until review.
3. Check on the public server: a real Google sign-in, sync between two computers, and that the nightly backup ran. A downloaded backup, a restart, HTTPS, request limits, response times and all 18 compared daily puzzles were fine on 2026-12-23.

## Google account experiment

Use a separate Chrome profile with extension sync off and no installed copy of the game. This experiment shares the store ID, so loading it into the regular game profile could interfere with the installed game. Keep the OAuth client tied to the Chrome Web Store item ID if the listing changes.

1. The prepared unpacked folder is `build/sign-in-check`. To rebuild on Windows run `node tools/prepare-sign-in.mjs --check`. It verifies the installed public key against the item ID. Generated configuration stays under ignored build output.
2. In the separate profile, open `chrome://extensions`, enable Developer mode and use Load unpacked. Select the prepared folder. Open Details and Extension options. Sign into Chrome with the test account if needed. Keep extension sync off.
3. Run both checks with the same Google account. Share only the status message. Never send tokens, account IDs or screenshots containing account details. Remove the test extension from that profile afterwards.
4. A pass requires distinct access tokens, the same nonempty subject, a matching audience, a positive lifetime and only the openid scope. The page checks Google's token information endpoint directly and asks Chrome to evict each token from its cache. It sends nothing to the Sudoku server. This is an observation only. The server must still verify Google tokens independently before issuing sessions.

Both offline tests passed with `node --test tests/server/sign-in.test.mjs`. A temporary headless Chromium profile loaded the page with the expected item ID, client ID, openid scope and identity API. That run used no real account. The later run with a real account passed.

## Windows quick start

From the shared `sudoku` folder in PowerShell, run the following to build and test without leaving a service running.

```powershell
& "$HOME\cpp-tools\pyenv\Scripts\python.exe" tools/local-server.py --check
```

Omit `--check` to start the server after testing. Use `--port 18793` if 8080 is busy. Check `http://127.0.0.1:8080/health` with the chosen port and press Ctrl+C to stop. This local launcher uses `build/local-server.db`, generates a fresh session key on each run and ignores inherited server settings, including any public bind option. It needs the Windows tools described below and Python 3.9 or later. No Linux installation, hosting account or website is required.

## Daily request timings

Measured 2026-12-23 on this Windows PC, Release build in `build/codex`. Each run used a fresh SQLite database, a two-second startup wait and Python HTTP clients on loopback. For each level in order, request December 1 through 5, 2026 once each. Start a separate health check after a two-millisecond delay while each request is pending, then repeat the puzzle request and check identical clues. Values below are medians in milliseconds for the five dates. The baseline was commit `4bbc853`.

| Level | First request before | First request after | Cached after |
| --- | ---: | ---: | ---: |
| Easy | 10.79 | 8.89 | 15.16 |
| Medium | 29.16 | 8.84 | 1.62 |
| Hard | 27.31 | 8.55 | 1.02 |
| Expert | 132.90 | 68.41 | 1.46 |
| Evil | 19.22 | 40.29 | 1.99 |
| Insane | 8.26 | 11.20 | 2.40 |

Across 30 concurrent health checks the median fell from 6.59 to 1.80 ms and the maximum fell from 237.82 to 36.73 ms. These short samples include connection and scheduling delays. Some levels were slower in the second run. The engine is unchanged. The main benefit is less waiting for unrelated requests.

The executable prepares all six puzzles for tomorrow at startup and checks for UTC rollover once a minute. It retries failed preparation on the next check. Future puzzles still return 400. A cache miss on a daily or submission releases the database lock before generating. Cache misses at the same difficulty queue together, and the server rechecks the cache before doing the work.

## Moderating nicknames

Run the server executable on the host with `SUDOKU_DB` pointing to the existing database. Keep database access limited to authorized operators. These commands run locally without session keys. There is no public moderation endpoint.

- `server reports` lists local player numbers, distinct report counts, visibility and nicknames. It includes manually hidden names with zero reports.
- `server hide PLAYER` removes the named player from the leaderboard and keeps the reports for review.
- `server restore PLAYER` restores visibility and clears reports against that player in one transaction. This works after automatic hiding at three reports. New reports start from zero.

## HTTPS proxy

Leave `SUDOKU_TRUSTED_PROXY` unset for direct connections. For one reverse proxy set it to the exact numeric IPv4 or IPv6 address seen on its backend connection. Reject direct public access to the backend. The proxy must overwrite `X-Forwarded-For` with the actual client IP or append it on the right. Prefer overwriting. See [MDN on selecting a trusted address](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Forwarded-For).

The server uses only the rightmost address in a single header from that peer. Missing, repeated or invalid final addresses fall back to the socket address. The server ignores `X-Real-IP`. Do not enable this for a changing proxy pool, an unverified forwarding policy or a multi-hop chain. The local development launcher clears inherited server settings.

## Local checks

On 2026-12-23 the server CTest label passed in `build/codex`, including the command-line and restart checks. The offline sign-in tests, clang-format, clang-tidy on server sources and npm lint passed. The moderation test recreates the three-report hidden state and checks restoration. The HTTP proxy tests use loopback. Actual HTTPS ingress, live Google sign-in, a 24-hour soak, Linux containers, hosting and production load were not checked in this pass. No API response fields changed.

### Earlier checks and standard build

Run the native commands in [the plan](../engine-and-online-plan.md) with Ninja and clang++. On Windows put llvm-mingw and the CMake tools on PATH. Linux needs OpenSSL development headers. Pass `-DSUDOKU_SERVER=OFF` for engine-only builds.

```
cmake -S . -B build/native -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_COMPILER=clang++
cmake --build build/native --parallel
ctest --test-dir build/native -L server --output-on-failure
ctest --test-dir build/native --output-on-failure --parallel 8
```

On December 23, the [Linux server job](https://github.com/tylersheehy/sudoku/actions/runs/51355204148/job/158661159368) passed. It confirmed that saved data survived container replacement and that Google rejected a made-up token over HTTPS. Docker was unavailable on the Windows PC.

Windows checks passed for the server label, all 22 native CTest entries, clang-format, clang-tidy on server sources and npm lint after npm ci. The launcher passed both check-only mode and a loopback health check on port 18793. The restart check passed on Windows. A loopback check against the executable confirmed health, disabled sign-in and backup creation. Tests restore a backup into a new file and read a saved result. Two independent HTTP servers writing the same revision produced one success and one conflict.

## Running locally

- Set `SUDOKU_DB` to a private database path, `SUDOKU_KEY_ID` to a short identifier and `SUDOKU_KEY` to a fresh secret generated from at least 32 random bytes and encoded as text. Supply these through the environment. For rotation, set `SUDOKU_PREVIOUS_ID` and `SUDOKU_PREVIOUS_KEY` while old sessions expire.
- Run `build/native/server/server` (with `.exe` on Windows). It listens on loopback port 8080 by default. Set `SUDOKU_PORT` to change the port. Check `GET /health`. Set `SUDOKU_ORIGIN` to the exact Chrome extension origin to allow it. Other origins are rejected. Forwarded IP headers are ignored by default. Per-IP and per-user counters are held in memory.
- Build from the repository root with `docker build -f server/Dockerfile .`. The container sets `SUDOKU_BIND_ALL=1` and needs a persistent `/data` directory writable by UID 10001. Keep it on a private network.
- Run the executable with `backup <new-file>` and the same `SUDOKU_DB` to take a consistent SQLite copy and check integrity. To restore, stop the service, preserve the old database and sidecars, copy the backup to a fresh path and point `SUDOKU_DB` there. Check health and saved data before reopening access.

## API choices for the extension

Use JSON, Unix milliseconds, integer UTC dates (YYYYMMDD) and difficulty 0–5. Protected requests use `Authorization: Bearer <token>`. After seven days store the replacement from `X-Session-Token`. Tokens expire after 30 days. Incrementing a user's `token_epoch` revokes all sessions.

- `GET /v1/daily` and `GET /v1/leaderboard` take `day` and `difficulty` query parameters. Clues are 81 numbers. The board returns `entries` and `me`, with a default limit of 50. Only visible named players qualify. Equal hints and time share rank, then finish time and user ID order the display.
- `POST /v1/daily/submit` takes `day`, `difficulty`, `finished_at` and `move_log` as hex of the engine's six-byte records. The seven-day upload window starts at finish. Keep-playing results are stored as unranked so retries return the first verified result.
- `PUT /v1/me/nickname` takes `nickname`. `POST /v1/leaderboard/report` takes the board's `user_id`. `DELETE /v1/me` cascades to that player's data.
- `GET /v1/sync` returns `slots` and `server_time`. PUT to `/v1/sync/{slot_key}` with `base_revision` (initially zero), `edited_at` and `state_blob`. Use hex of the engine save for game and daily-0 through daily-5, or a JSON string for progress. On 409 compare the returned copy's edit time and revision as described in section 4 of the plan.
