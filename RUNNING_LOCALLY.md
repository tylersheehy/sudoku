# Running Sudoku locally

This project is a Chrome extension (Manifest V3). There is nothing to install or build to run it: you load the folder straight into Chrome. Only changes to the C++ engine need extra tools (see "Changing the engine").

## Load the extension

1. Open Chrome and go to `chrome://extensions`.
2. Turn on **Developer mode** (top-right toggle).
3. Click **Load unpacked**.
4. Select this project folder (the one containing `manifest.json`).
5. The "Sudoku for Fun" extension now appears in your list.

## Play

- Click the extension's toolbar icon, or press **Alt+Shift+S**.
- The home page opens in its own tab (`home/home.html`). If a Sudoku tab is already open (home, game or lessons), that tab is focused instead.
- From home you can continue a saved game, start a new one, open the lessons, or check your high scores. The game page is `game/game.html`.
- If the icon is hidden, click the puzzle-piece menu in Chrome's toolbar and pin **Sudoku for Fun**.
- The learning section is `learn/learn.html`. Open it from the game's UI.

The folder layout is explained in [README.md](README.md).

## Edit and reload

After changing any file, go to `chrome://extensions` and click the **reload** (circular arrow) button on the Sudoku card, then refresh the game tab.

- Changes inside `home/`, `game/`, `ranked/`, `daily/`, `learn/`, `stats/`, `settings/` and `shared/` only need a tab refresh once the extension has been reloaded.
- If the game says it could not start after you update the files, Chrome is still using the old `manifest.json`. Click **reload** on the extension's card.
- Changes to `manifest.json` or anything in `background/` always need the reload button.

## Debugging

- **Game page:** right-click the page, then **Inspect**.
- **Background service worker:** on the extension's card in `chrome://extensions`, click **service worker** to open its DevTools.
- **Load errors:** an **Errors** button appears on the extension card if something fails to load.

## Quick preview without Chrome's extension loader (optional)

The pages are plain HTML, so you can also open `game/game.html` directly as a file to inspect layout, though WebAssembly and storage require HTTP or the extension loader.

## Run as a standalone web app (desktop or mobile Safari)

To run Sudoku for Fun in any browser (including desktop Safari or iPhone Safari via Add to Home Screen) with full WebAssembly engine support and `localStorage` persistence:

```
node tools/web-server.mjs
```

Open the `http://localhost:...` address it prints (or your PC's LAN IP from an iPhone on the same Wi-Fi). To forward `/v1/*` API calls (daily leaderboards, ranked games, and sync) to a local or public backend during web testing, set `SUDOKU_API_URL`:

```
SUDOKU_API_URL=http://127.0.0.1:8080 node tools/web-server.mjs
```

## Building the iPhone app

1. On macOS, open `ios/ios.xcodeproj` in Xcode (iOS 26+, Swift 6, C++20) and run the `ios` scheme on a simulator or iPhone. The project compiles `engine/*.cpp` and `rules/*.cpp` directly via `ios/ios/Engine/`.
2. Whenever you change `learn/lesson-list.js`, `learn/lessons-data.js`, or `shared/ranks.svg`, regenerate the iPhone lesson data and rank badge assets before building:
   ```
   node tools/make-ios-files.mjs
   ```
3. On Windows or without a local Mac, pushes touching `ios/` on `ios-app` are automatically built, tested, and photographed on GitHub Actions macOS runners by [.github/workflows/ios.yml](.github/workflows/ios.yml) (uploading the `iphone-screens` screenshot artifact).

## Changing the engine

The Sudoku engine in `engine/` is C++. You need CMake, Ninja, a C++20 compiler, Node 24, and the Emscripten version in `tools/emsdk-version.txt`.

```
cmake -S . -B build/native -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_COMPILER=clang++
cmake --build build/native --parallel
ctest --test-dir build/native --output-on-failure --parallel 8

powershell -ExecutionPolicy Bypass -File tools/build-wasm.ps1 -Emsdk C:\path\to\emsdk
node --test "tests/extension/*.test.mjs"
node tools/export-fixtures.mjs --check
```

On the main Windows PC, the tools are in `%USERPROFILE%\cpp-tools`: add `llvm-mingw\bin` and `pyenv\Scripts` to `PATH`, and pass `emsdk` to `tools/build-wasm.ps1`. If you ever reinstall Emscripten there, set `EMSDK_ARCH=x86_64` first, because the PC has an ARM processor.

Check the code before pushing (run `npm ci` once first):

```
npm run lint
clang-format -i engine/*.cpp engine/*.hpp tests/engine/*.cpp
```

Play the extension automatically in a real browser (run `npx playwright install chromium` once first), then open the report with its screenshots and videos:

```
npm run test:browser
npx playwright show-report build/browser-report
```

On GitHub the same report is attached to every CI run, in four parts (`browser-report-1` to `-4`), plus `browser-report-server` for the games played against the server.

GitHub runs the same checks on every pull request, plus clang-tidy, memory checks, test coverage and a test package. If it says `shared/wasm/` is out of date, download the `wasm` artifact from that run and copy its two files into `shared/wasm/`.

## Packaging for the Chrome Web Store

```
powershell -ExecutionPolicy Bypass -File tools/package.ps1
```

This creates `dist/sudoku-<version>.zip` containing only what Chrome needs: `manifest.json` and the `background/`, `home/`, `game/`, `ranked/`, `daily/`, `learn/`, `stats/`, `settings/`, `shared/` and `icons/` folders. A new file in one of those folders is included automatically. Bump `version` in `manifest.json` before each upload. Listing text, permission justifications and the privacy policy live in `CHROMEWEBSTORE.md`.

Requires Chrome 116 or later.

To take new store screenshots, run `npm run screenshots`. They go to `dist/screenshots/`.

## Automatic publishing (GitHub Actions)

[.github/workflows/publish.yml](.github/workflows/publish.yml) uploads a new version and submits it for review when you push a version tag. Credentials live only in GitHub's encrypted secrets, never in the repo.

### One-time setup

1. **Google Cloud:** create a project, enable the **Chrome Web Store API**, and create a **service account** (no roles needed). Under the account's **Keys** tab, create a JSON key. It downloads a file; save it **outside** this project folder.
2. **Developer Dashboard:** in **Account**, add the service account's email (only one is allowed). Note your **Publisher ID** and the extension's **item ID**.
3. **GitHub:** in the repo, go to **Settings → Environments → New environment**, name it `chrome-web-store`, and tick **Required reviewers** (add yourself). In that environment, add the secrets:
   - `CWS_SERVICE_ACCOUNT_JSON`: paste the entire JSON key file contents
   - `CWS_PUBLISHER_ID`
   - `CWS_EXTENSION_ID`
4. In the same environment, set **Deployment branches and tags** to **Selected branches and tags**, and add the branch `main` and the tag `v*`. This keeps the secrets away from other branches.
5. Delete the downloaded JSON key file from your computer.

### Releasing a new version

1. On a branch, bump `version` in `manifest.json` (e.g. `1.0.1`). Open a pull request to `main` and merge it once **CI passed** is green. GitHub doesn't accept pushes straight to `main`.
2. Tag the merged commit and push the tag:
   ```
   git switch main
   git pull
   git tag v1.0.1
   git push origin v1.0.1
   ```
3. On GitHub, open **Actions → Publish to Chrome Web Store**, review and click **Approve**.

Only commits on `main` can be published: a tag on an unmerged branch, or a run started from another branch, stops before anything is uploaded. The job also fails without uploading if the tag doesn't match the manifest version. Don't release while a previous version is still in review.

**If a key is ever exposed:** delete it in Google Cloud (service account → Keys) immediately, create a new one and update the secret. Removing it from git history is not enough.

## Windows note

If `npx` or `npm` fail in PowerShell with "running scripts is disabled", use `npx.cmd` / `npm.cmd`, or run:

```
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```
