# Sudoku for Fun

[![CI](https://github.com/tylersheehy/sudoku/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/tylersheehy/sudoku/actions/workflows/ci.yml)

A Chrome extension, standalone web app and iPhone app for playing Sudoku and learning solving techniques.

- How to run it on your computer: [RUNNING_LOCALLY.md](RUNNING_LOCALLY.md)
- Product design and multi-platform architecture: [docs/apple-and-web-architecture.md](docs/apple-and-web-architecture.md)
- Chrome Web Store listing details: [CHROMEWEBSTORE.md](CHROMEWEBSTORE.md)
- What changed in each version: [CHANGELOG.md](CHANGELOG.md)
- Unfinished projects and their status: [docs/projects/](docs/projects/README.md)
- Rules for anyone, or any AI tool, editing the code: [AGENTS.md](AGENTS.md)

## What's in each folder

```
sudoku/
├── manifest.json      The extension's ID card. Chrome reads this first. Must stay here.
├── index.html         Standalone web app entry point (opens home/home.html; not shipped in the extension zip).
├── site.webmanifest   Web app / Safari home-screen manifest (not shipped in the extension zip).
│
├── home/              The home page (opens when you click the extension's icon)
│   ├── home.html          the page itself: new game, continue, ranked, daily puzzle, lessons, statistics, top 5 scores
│   ├── home.css           how it looks (newspaper front page)
│   └── home.js            the new game menu, saved game, lesson progress and scores
│
├── ranked/            The Ranked page (opened from the home page)
│   ├── ranked.html        the page itself: your rank, the main leaderboard, your latest games and how ranks work
│   ├── ranked.css         how it looks
│   ├── ranked.js          shows your rank and the leaderboard
│   └── placement.js       lets a new player choose where to start
│
├── daily/             The Daily puzzle page (opened from the home page)
│   ├── daily.html         the page itself
│   ├── daily.css          how it looks
│   ├── leaderboard.js     today's leaderboard
│   └── daily.js           today's puzzle, how far you've got, and your streak
│
├── settings/          The Settings page (opened from the gear on the home and game pages)
│   ├── settings.html      the page itself: account, keyboard and preferences
│   ├── settings.css       how it looks
│   └── settings.js        saves your choices
│
├── stats/             The Statistics page (opened from the home page)
│   ├── stats.html         the page itself: a summary of all levels, and each level's numbers
│   ├── stats.css          how it looks
│   └── stats.js           works out games started, won, win rate, best score and times
│
├── game/              The Sudoku game page
│   ├── game.html          the page itself
│   ├── game.css           how the game looks
│   ├── game-engine.js     talks to the engine, which knows the rules
│   ├── save-upgrade.js    opens games saved by version 1.0.x
│   ├── game-rules.js      your moves, new games, saving and opening
│   ├── game-scores.js     scoring and the high-scores window
│   ├── game-screen.js     drawing the board and buttons
│   ├── ranked-game.js     ranked games: starting one, and the result
│   ├── ranked-game.css    how the ranked result looks
│   ├── game-challenge.js  friend challenges, row/column/box completion waves and share buttons
│   ├── game-menu.js       the "New game" menu for picking a difficulty
│   └── game-controls.js   mouse, keyboard, clock, start-up (loads last)
│
├── learn/             The "Learn techniques" page
│   ├── learn.html         the page itself
│   ├── learn.css          how the lessons look
│   ├── lesson-list.js     the lessons' names, descriptions and prompts
│   ├── lesson-explain.js  how each technique is explained and highlighted
│   ├── lesson-terms.js    Sudoku words: the basics lesson and the word tooltips
│   ├── lesson-steps.js    reads the engine's step-by-step solution
│   ├── lesson-examples.js makes a fresh example for the "New example" button
│   ├── lessons-data.js    the first (hand-checked) example puzzle for each lesson
│   └── learn.js           how the lesson page works, including the replay (loads last)
│
├── shared/            Used by more than one page
│   ├── theme.css          colours, fonts, buttons, menus and score lists (paper and dark themes)
│   ├── theme.js           the paper / dark switch
│   ├── save-data.js       saving games, scores and progress on your computer
│   ├── scores.js          high-score lines, times, and the statistics record
│   ├── dialogs.js         pop-up menu helper (closing when you click outside)
│   ├── levels.js          the names of the difficulty levels and techniques
│   ├── grid.js            which row, column and box each cell is in
│   ├── daily-dates.js     which day it is, how hard its puzzle is, and streaks
│   ├── ranks.js, ranks.css, ranks.svg   the rank badges, from Bronze to Legend
│   ├── preferences.js     your keyboard shortcuts and board options
│   ├── player-rows.js     names on a leaderboard, and reporting one
│   ├── new-puzzle.js      asks for a new puzzle
│   ├── account-window.js  the account button at the top of the home, Ranked and Daily pages, and its windows
│   ├── account-window.css how they look
│   ├── cloud.js           lets pages ask the background worker (or web-cloud.js in web app mode)
│   ├── web-cloud.js       direct HTTPS server client when running as a standalone web app
│   ├── sound.js           optional synthesized pen, note and completion sounds
│   ├── share.js           spoiler-free share cards, friend challenge codes and clipboard feedback
│   ├── puzzle-worker.js   makes the puzzle in the background, so the page doesn't freeze
│   ├── rules-wasm.js      loads the shared C++ rules from wasm/ once per page
│   └── wasm/              the C++ engine and shared rules, compiled for Chrome and web (made by tools/build-wasm.ps1; don't edit)
│
├── server/            Local server for daily scores and saved games, separate from the extension
│   ├── CMakeLists.txt, Dockerfile    native build and optional container
│   ├── Dockerfile.dockerignore       limits container builds to server inputs
│   ├── deploy/                       puts the server on a public machine
│   │   ├── setup.sh                  installs or updates everything
│   │   ├── compose.yaml, Caddyfile   what runs there, and HTTPS
│   │   └── backup.sh                 the nightly backup
│   ├── main.cpp, http.hpp, http.cpp  settings, web requests and health check
│   ├── access.hpp, access.cpp        sessions, sign-in interface and request limits
│   ├── google.hpp, google.cpp        asks Google who is signing in
│   ├── apple.hpp, apple.cpp          verifies Sign in with Apple for the iPhone app
│   ├── database.hpp, database.cpp    SQLite tables, transactions and backups
│   ├── routes.hpp, daily.cpp         request checks, puzzles and move replay
│   ├── ranked.cpp                    ranked games: puzzles, points, ranks and the main leaderboard
│   └── leaderboard.cpp, sync.cpp     the daily leaderboard, nicknames, reports and cloud saves
├── engine/            The Sudoku engine, in C++: makes and rates puzzles, and knows the rules
│   ├── sudoku.hpp             a summary of everything the engine can do
│   ├── prng.hpp               the random numbers, so the same seed always makes the same puzzle
│   ├── sudoku.cpp             the grid and the search
│   ├── techniques.cpp         rating puzzles: singles and locked candidates
│   ├── advanced-techniques.cpp    rating puzzles: pairs, triples, X-Wing and harder
│   ├── puzzle-maker.cpp       new puzzles and daily puzzles
│   ├── game-state.cpp         the rules: entering digits, undo, hints, score
│   ├── state-format.cpp       saved games
│   └── api.cpp                the functions the extension calls
├── rules/             Shared game rules, in C++ (compiled into WebAssembly for Chrome and linked into the iPhone app)
│   ├── rules.hpp              shared types and declarations
│   ├── rules-api.h            plain C header for WebAssembly and Swift
│   ├── dates.cpp              UTC daily dates, weeks and streaks
│   ├── scores.cpp             levels, time formatting, top-50 scores and statistics
│   ├── ranks.cpp              ranks, placements, decay and ranked result wording
│   ├── text.cpp               game messages and lesson explanations
│   ├── sync.cpp               saved-game header reading and sync conflict decisions
│   ├── share.cpp              completion waves, spoiler-free share cards and friend challenge codes
│   └── api.cpp                the C/WebAssembly exports
├── ios/               Native iPhone / iPad app (SwiftUI), sharing engine/ and rules/ directly
│   └── ios/                   Engine/ (C++ wrappers & RulesBridge.swift), Game/ (board, Haptics, GameChallenge),
│                              Learn/, Online/, Rules/ (thin Swift wrappers), Screens/, Storage/
├── CMakeLists.txt     Instructions for compiling the engine and shared rules
│
├── tests/             Automatic checks (not part of the extension)
│   ├── fixtures/              recorded answers from the original solver, which the engine must match
│   ├── reference-js/          the original solver from version 1.0, used to record those answers
│   ├── server/                check.html, check.mjs and sign-in.test.mjs test the Google sign-in assumptions
│   ├── server/                server-tests.cpp, http-tests.cpp, ranked-tests.cpp, ranked-http-tests.cpp,
│   │                          placement-tests.cpp, decay-tests.cpp (with ladder.hpp and ranked-play.hpp) and restart.py (with the
│   │                          before-*.sql databases of earlier versions) check the server offline; deploy.sh rehearses the public setup
│   ├── engine/                checks for the C++ engine
│   ├── rules/                 checks for the shared C++ rules
│   ├── extension/             checks for the compiled engine
│   └── browser/               plays the extension in a real Chrome, with screenshots and video; includes
│                              interrupted syncing (cloud-recovery.spec.mjs) and keyboard use (daily-accessibility.spec.mjs);
│                              playthrough.spec.mjs plays a whole session against the real server (real-server.mjs starts it)
│
├── background/        Runs behind the scenes
│   ├── background.js      opens the home page when you click the toolbar icon, and loads the files below
│   ├── server-address.js  where the server is
│   ├── cloud.js           decides when to talk to the server (only after signing in)
│   ├── account.js         signing in and out, and sending requests
│   ├── ranked.js          starting ranked games and sending their results
│   ├── cloud-sync.js      keeps games and scores the same on every computer
│   ├── daily-results.js   finished dailies waiting to go on the leaderboard
│   └── saved-games.js     reads the parts of a saved game that syncing needs
│
├── icons/             The extension's icon in 4 sizes
├── package.json       The code-checking tools CI uses (nothing here ships)
├── tools/
│   ├── checks/            the project's own checks: file length, broken links, test coverage, ready to release
│   ├── prepare-sign-in.mjs    makes a copy of the game for trying real Google sign-in, with a local or the public server
│   ├── download-backup.ps1    copies the public server's newest backup to this PC
│   ├── local-server.py    builds, tests and runs the local server on Windows
│   ├── web-server.mjs     zero-dependency local web server for running the standalone web app
│   ├── make-ios-files.mjs copies lessons and rank badges into ios/
│   ├── package.ps1        builds the zip to upload to the Chrome Web Store
│   ├── draw-icons.mjs         draws the icon in 4 sizes and the store's promo tile
│   ├── store-screenshots.mjs  takes the pictures for the Chrome Web Store
│   ├── build-wasm.ps1     compiles the engine for Chrome
│   ├── emsdk-version.txt  which version of the compiler to use
│   ├── export-fixtures.mjs    records the original solver's answers
│   └── fixtures/          the parts of export-fixtures.mjs
│
├── docs/
│   ├── projects/          one status file per unfinished project
│   ├── oracle-setup.md            step-by-step guide for putting the server online
│   ├── apple-and-web-architecture.md  product benchmarks, C++/CSS/Swift/JS architecture and growth loops
│   └── engine-and-online-plan.md  the full design for the new engine, daily puzzles and online features
├── CHANGELOG.md       What changed in each version
├── AGENTS.md          Rules for AI tools and people editing the code
├── CLAUDE.md          Points Claude Code to AGENTS.md
├── privacy.md         Privacy policy (published at tylersheehy.github.io/sudoku/privacy)
└── .github/workflows/ Automatic tests (ci.yml), security checks, a server check every 6 hours (server-health.yml), and publishing to the Chrome Web Store
```

Every code file is kept under 400 lines so each one stays easy to read.
