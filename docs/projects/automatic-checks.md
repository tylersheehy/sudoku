# Automatic checks

**Status:** In progress. Built and passing on the main PC; first full run on GitHub still to confirm
**Updated:** 2026-12-22

GitHub checks the code on every push, and nothing reaches the Chrome Web Store unless the checks pass.

## Done
- `ci.yml`: code style (clang-format, clang-tidy, ESLint, the project's own rules), engine tests, memory checks, test coverage, the Chrome version of the engine, and the packaged extension played in a real Chrome.
- `security.yml`: risky code (CodeQL), leaked passwords or keys, and vulnerable dependencies. Runs on pull requests, on `main` and every Monday.
- `dependabot.yml`: monthly update suggestions.
- `publish.yml` waits for the checks and refuses any commit that isn't on `main`.
- Confirmed that each style check rejects deliberately bad code.

## Next
1. Confirm the first full run on GitHub passes.
2. Open a pull request from `cpp-engine` to `main`. This also gives `security.yml` its first run.
3. In GitHub, **Settings → Rules → Rulesets**, require a pull request and the check named **CI passed** for `main`. Only the repository owner can do this.
4. In GitHub, **Settings → Environments → chrome-web-store → Deployment branches and tags**, allow only the branch `main` and the tag `v*`. Only the repository owner can do this.

## Good to know
- To see the extension being played, open a run under **Actions** and download **browser-report**. It has screenshots and videos.
- Commands for running the checks yourself are in `RUNNING_LOCALLY.md`.
