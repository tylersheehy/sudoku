# Automatic checks

**Status:** In progress. All checks pass on GitHub and `main` is protected. Pull request #1 brings all of this into `main`
**Updated:** 2026-12-22

GitHub checks the code on every push, and nothing reaches the Chrome Web Store unless the checks pass.

## Done
- `ci.yml`: code style (clang-format, clang-tidy, ESLint, the project's own rules), engine tests, memory checks, test coverage, the Chrome version of the engine, and the packaged extension played in a real Chrome.
- `security.yml`: risky code (CodeQL), leaked passwords or keys, and vulnerable dependencies. Runs on pull requests, on `main` and every Monday.
- `dependabot.yml`: monthly update suggestions.
- `publish.yml` waits for the checks and refuses any commit that isn't on `main`.
- First full pass on GitHub: 2026-12-22, commit `a02e615`.
- `main` only accepts pull requests with **CI passed** green.
- First security scan (2026-12-22): one warning, in the checking tool `tools/checks/project.mjs`, now fixed. It never affected the extension.
- The store passwords on GitHub can only be used from `main` and `v*` tags.
- Confirmed that each style check rejects deliberately bad code.

## Next
1. Merge pull request #1 once every check is green, including CodeQL. Only **CI passed** blocks merging, so look at the others yourself.

## Good to know
- To see the extension being played, open a run under **Actions** and download **browser-report**. It has screenshots and videos.
- Commands for running the checks yourself are in `RUNNING_LOCALLY.md`.
