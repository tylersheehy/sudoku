# Project rules for Sudoku for Fun

Read and follow these every time you edit code in this project. They apply to every AI tool (Codex, Antigravity, Claude Code) and every person. `CLAUDE.md` only points here, so edit this file, not that one.

## Starting and handing over work
- Unfinished work is in `docs/projects/`, one file per project. Read `docs/projects/README.md` and the project's file before starting.
- Before you stop, even partway, update that file's status, date, done and next, so someone else can continue. Say what is broken or unchecked.
- Add every notable change to `CHANGELOG.md` under "Unreleased", in words a player or non-technical reader understands.
- Commit or push only when the owner asks. This repository is public: never commit passwords, keys or personal details.

## File size
- Every code file must stay **under 400 lines**. Check line counts after each edit.
- If a file would go over, split it into separate files by purpose (for example `game-rules.js`, `game-screen.js`), not at an arbitrary line.

## Folder structure
- Keep the layout easy for a non-technical person to follow. The map is in `README.md`; update it whenever files are added, renamed or moved.
- `manifest.json` stays in the project root (Chrome requires it). Everything else lives in a folder named for what it is:
  - `home/`: the home page (what the toolbar icon opens). `game/`: the game page. `ranked/`: the Ranked page. `daily/`: the daily puzzle page. `learn/`: the lessons page. `stats/`: the statistics page. `settings/`: the Settings page.
  - `shared/`: code and styles used by more than one page. Saved-data names live in `SAVE_KEYS` in `shared/save-data.js`.
  - `engine/`: the C++ Sudoku engine. `tests/`: automatic checks. `docs/`: plans and project statuses. None of these ship in the extension; `shared/wasm/` holds the compiled engine.
  - `background/`: the service worker. `icons/`: icon images. `tools/`: scripts such as packaging.
- Use plain, descriptive file names (`save-data.js`, not `utils.js`).
- Pages load plain `<script>` files in order and share top-level names, with no build step. When splitting a file, keep the load order in the HTML correct and avoid duplicate top-level names across files.

## Engine rules
- The order in which `engine/` looks for patterns and draws random numbers decides every daily puzzle. Never change it without raising `kGeneratorVersion` and keeping the old behaviour for earlier days.
- After any engine change, rebuild `shared/wasm/` and run the tests (commands in `RUNNING_LOCALLY.md`). `tests/reference-js/` is the original 1.0 solver, kept only to record the answers in `tests/fixtures/`; don't change it. `tests/fixtures/` is generated, so it may exceed 400 lines; don't edit it by hand.

## Checks (CI)
- `.github/workflows/ci.yml` checks every pull request and `main`; `security.yml` scans both. A branch without a pull request isn't checked. Run `npm run lint` before committing.
- CI skips the page, engine, original solver and server checks when exactly the same files have already passed. If one of those checks starts to depend on another file, add that file to its group in the `plan` job. Releases and the weekly run skip nothing.
- C++ is formatted with clang-format and checked with clang-tidy. Fix findings; use `NOLINT(rule-name)` with a reason only when the rule is wrong.
- `main` is protected: work on a branch and merge with a pull request once **CI passed** is green.
- Only commits on `main` are published to the Chrome Web Store. Keep the `on-main` check in `publish.yml`.
- Pin GitHub Actions to a full commit hash, with the version in a comment.

## Chrome extension rules (Manifest V3)
- No inline scripts or inline event handlers in HTML: Chrome's extension security policy blocks them. Use separate `.js` files.
- All paths in `manifest.json`, `chrome.runtime.getURL()` and HTML links are relative to the project root or the page's own folder. Update them whenever files move.
- New files must be inside `background/`, `home/`, `game/`, `ranked/`, `daily/`, `learn/`, `stats/`, `settings/`, `shared/` or `icons/` to be included by `tools/package.ps1`.
- Keep `CHROMEWEBSTORE.md` in the project root and update it when features, permissions or the version change.
- Don't move `privacy.md`; the published privacy policy URL depends on it.
