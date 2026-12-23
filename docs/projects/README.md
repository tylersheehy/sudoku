# Unfinished projects

One file per project. Each starts with its status, then says what is done, what is next and how to check it.

Suggested order:

1. [Release 1.1.0](daily-puzzles.md): daily puzzles and the new engine, ready to ship
2. [Server](server.md): the online part behind leaderboards and sync
3. [Accounts, leaderboard and sync](accounts-and-sync.md): the online features players see (1.2.0)
4. [Ranked games and one daily puzzle](ranked.md): ranks from Bronze to Legend, and the main leaderboard
5. [iPhone app](ios-app.md): the game on iPhone, sharing accounts with the extension

The full design for the first three is in [engine-and-online-plan.md](../engine-and-online-plan.md).

## Keeping these current

- Before starting, read the project's file. Before stopping, even partway, update its **Status**, **Updated** date, **Done** and **Next**, so another person or AI tool can carry on.
- Write down anything half-finished, broken or not checked. Only list a check as passing if it was run.
- When a project is finished, make sure `CHANGELOG.md` covers it, then delete its file and its line above.

Statuses: **Not started**, **In progress**, **Blocked** (say on what), **Ready to release**.
