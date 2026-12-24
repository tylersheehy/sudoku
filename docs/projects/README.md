# Unfinished projects

One file per project. Each starts with its status, then says what is done, what is next and how to check it.

Suggested order:

1. [Release 1.2.0](release-1.2.0.md): everything below in one version, in review at the store
1. [Daily puzzles and the new engine](daily-puzzles.md): finished, ships in 1.2.0
1. [Server](server.md): the online part behind leaderboards and sync
1. [Accounts, leaderboard and sync](accounts-and-sync.md): the online features players see (1.2.0)
1. [Ranked games and one daily puzzle](ranked.md): ranks from Bronze to Legend, and the main leaderboard
1. [Ranked placements](placements.md): new players choose where to start, and one wrong digit loses a ranked game (after 1.2.0)
1. [Rank decay](rank-decay.md): Diamond and above lose points after 30 days without a ranked game (after 1.2.0)
1. [Shared C++ rules](shared-rules.md): shared C++ rules for dates, scores, ranks, wording, lessons, sync, share cards and friend challenges, used by Chrome, web app and iPhone
1. [iPhone app](ios-app.md): the native SwiftUI app on iPhone, now sharing both `engine/` and `rules/` with Chrome and the web app

The full design for the engine, server and accounts is in [engine-and-online-plan.md](../engine-and-online-plan.md).

## Keeping these current

- Before starting, read the project's file. Before stopping, even partway, update its **Status**, **Updated** date, **Done** and **Next**, so another person or AI tool can carry on.
- Write down anything half-finished, broken or not checked. Only list a check as passing if it was run.
- When a project is finished, make sure `CHANGELOG.md` covers it, then delete its file and its line above.

Statuses: **Not started**, **In progress**, **Blocked** (say on what), **Ready to release**.
