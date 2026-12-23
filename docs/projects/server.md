# Server

**Status:** Blocked. Three decisions are needed (below)
**Updated:** 2026-12-22
**Needs first:** [Daily puzzles](daily-puzzles.md) released, and signs that players want leaderboards

A small C++ server that uses the same engine, stores data in SQLite, and provides sign-in, leaderboards and sync.

## Decisions needed from Tyler
1. Where to host it.
2. Which web address (domain) it uses.
3. Who handles reports of offensive nicknames.

## Decided
- C++ with `cpp-httplib` and SQLite, linked directly to `engine/`.
- Players type their own nickname. The server stores Google's account ID, never a name or email.
- Limited protection against cheating is accepted: a careful cheat can still compute the answer.

## Suggested, not confirmed
- No Kubernetes. SQLite allows one server writing at a time, so there is nothing for it to manage. A standard container with a health check keeps the option open.

## Next
1. A small experiment proving that Google sign-in returns a stable account ID. Do this before anything else.
2. Database tables, then the web addresses the extension calls, each with tests in `tests/server/`.
3. Container, backups with a tested restore, and a health check.
4. Add a server job to `.github/workflows/ci.yml`.

## Good to know
- Passwords and keys go in environment variables, never in this repository, which is public.
- Design details: sections 4, 5 and 6 (M4) of the [plan](../engine-and-online-plan.md).
