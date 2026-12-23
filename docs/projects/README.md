# Unfinished projects

One file per project. Each starts with its status, then says what is done, what is next and how to check it.

Suggested order:

1. [Automatic checks](automatic-checks.md): checks on every push, and tidy branches
2. [Release 1.0.2](release-1.0.2.md): the small Mac fix that is waiting to ship
3. [C++ engine](cpp-engine.md): the new Sudoku engine
4. [Daily puzzles](daily-puzzles.md): move the game to the new engine and add offline dailies (1.1.0)
5. [Server](server.md): the online part behind leaderboards and sync
6. [Accounts, leaderboard and sync](accounts-and-sync.md): the online features players see (1.2.0)

The full design for 3 to 6 is in [engine-and-online-plan.md](../engine-and-online-plan.md).

## Keeping these current

- Before starting, read the project's file. Before stopping, even partway, update its **Status**, **Updated** date, **Done** and **Next**, so another person or AI tool can carry on.
- Write down anything half-finished, broken or not checked. Only list a check as passing if it was run.
- When a project is finished, make sure `CHANGELOG.md` covers it, then delete its file and its line above.

Statuses: **Not started**, **In progress**, **Blocked** (say on what), **Ready to release**.
