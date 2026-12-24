import SwiftUI

/// Today's puzzle, the streak, the week's levels and today's leaderboard (see daily/daily.js).
struct DailyScreen: View {
    let model: GameModel
    let onPlay: () -> Void
    @State private var board: DailyBoard?
    @State private var boardText = ""

    private var cloud: Cloud { model.cloud }

    var body: some View {
        // Redrawn every ten seconds, for the countdown and the change of day.
        TimelineView(.periodic(from: .now, by: 10)) { context in
            let day = DailyDates.day(of: context.date)
            ScrollView {
                VStack(spacing: 14) {
                    today(day, now: context.date)
                    streak(day)
                    unfinished(day)
                    week(day)
                    Text("Everyone gets the same puzzle. The clock starts when you open it and keeps running until you finish, even if you pause or close the app.")
                        .font(.caption).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                    leaderboard(day)
                }
                .padding()
            }
            .task(id: LoadKey(day: day, isSignedIn: cloud.account.isSignedIn, name: cloud.account.details.nickname,
                              isSent: result(day)?.state == .sent)) {
                model.reloadDaily()
                await load(day)
            }
            .refreshable { await load(day) }
        }
        .background(Theme.page)
        .navigationTitle("Daily puzzle")
        .navigationBarTitleDisplayMode(.inline)
    }

    /// The leaderboard is asked for again when one of these changes.
    private struct LoadKey: Equatable { let day: Int, isSignedIn: Bool, name: String, isSent: Bool }

    private func result(_ day: Int) -> DailyResult? {
        cloud.dailyResults[DailyResults.key(day, DailyDates.level(on: day))]
    }

    private func today(_ day: Int, now: Date) -> some View {
        let saved = model.savedDaily?.day == day ? model.savedDaily : nil
        let note = cloud.account.isSignedIn ? result(day)?.note ?? "" : ""
        return Card(kicker: DailyDates.name(of: day), title: DailyDates.level(on: day).label) {
            Text(state(saved)).foregroundStyle(saved?.status == "won" ? Theme.good : Theme.muted)
            if !note.isEmpty { Text(note).font(.subheadline) }
            Button(saved.map { $0.isUnfinished ? "Continue" : "View" } ?? "Play") {
                onPlay()
                Task { await model.openDaily() }
            }
            .buttonStyle(PaperButtonStyle(isMain: saved?.isUnfinished ?? true))
            if let saved, saved.status == "won" {
                dailyShareLinks(for: saved, day: day)
            }
            Text("Next puzzle in \(DailyDates.untilNext(now: now))").font(.caption).foregroundStyle(Theme.muted)
        }
    }

    @ViewBuilder
    private func dailyShareLinks(for saved: SavedGame, day: Int) -> some View {
        if let card = GameModel.dailyShareCard(for: saved, streak: model.records.streak, on: day) {
            ShareLink(item: card) {
                Label("Share result", systemImage: "square.and.arrow.up")
            }
            .buttonStyle(PaperButtonStyle())
        }
        if let reader = SaveReader(saved),
           let code = RulesBridge.encodeChallenge(level: saved.level.rawValue, clues: reader.clues,
                                                  targetSeconds: saved.seconds),
           let url = URL(string: "\(GameModel.challengeScheme)://challenge/\(code)") {
            ShareLink(item: url, subject: Text("Sudoku for Fun challenge"),
                      message: Text("Can you beat my \(saved.level.label) daily Sudoku time of \(Scores.time(saved.seconds))?")) {
                Label("Challenge a friend", systemImage: "person.2")
            }
            .buttonStyle(PaperButtonStyle())
        }
    }

    private func state(_ saved: SavedGame?) -> String {
        guard let saved else { return "Not started. The clock runs from start to finish." }
        if saved.isUnfinished { return "In progress. The clock is running." }
        if saved.status == "gaveup" { return "Solution revealed" }
        return "Solved in \(Scores.time(saved.seconds)) · \(GameText.count(saved.mistakes, "mistake")) · "
            + GameText.count(3 - saved.hints, "hint")
    }

    private func streak(_ day: Int) -> some View {
        let streak = model.records.streak, days = Streak.current(streak, on: day)
        let next = streak?.day == day ? "Come back tomorrow to make it \(days + 1)."
            : days > 0 ? "Solve today’s puzzle to make it \(days + 1)." : "Solve today’s puzzle to start a streak."
        return Card(kicker: "Streak", title: "\(days) \(days == 1 ? "day" : "days") in a row") {
            Text(next).foregroundStyle(Theme.muted)
            if let best = streak?.best, best > 0 { Text("Best: \(GameText.count(best, "day"))").font(.subheadline) }
        }
    }

    /// Puzzles started on another day. One per level is kept, so today's only replaces one of the same level.
    @ViewBuilder
    private func unfinished(_ day: Int) -> some View {
        let earlier = Engine.Level.allCases.compactMap { level -> SavedGame? in
            guard let saved: SavedGame = model.records.store.get(SaveKeys.daily(level)) else { return nil }
            return saved.isUnfinished && (saved.day < day || (saved.day == day && level != DailyDates.level(on: day))) ? saved : nil
        }
        ForEach(earlier, id: \.diff) { saved in
            Card(kicker: "Not finished", title: "\(saved.level.label), \(DailyDates.name(of: saved.day))") {
                if saved.level == DailyDates.level(on: day) {
                    Text("Starting today’s puzzle replaces it.").foregroundStyle(Theme.muted)
                }
                Button("Finish it") {
                    onPlay()
                    model.finishEarlierDaily(saved)
                }
                .buttonStyle(PaperButtonStyle())
            }
        }
    }

    private func week(_ day: Int) -> some View {
        Card(kicker: "This week", title: "Harder every day") {
            ForEach(DailyDates.week(of: day), id: \.self) { other in
                HStack {
                    Text(DailyDates.date(of: other), format: Date.FormatStyle(timeZone: .gmt).weekday(.wide))
                    Spacer()
                    Text(DailyDates.level(on: other).label)
                }
                .fontWeight(other == day ? .bold : .regular)
                .foregroundStyle(other == day ? Theme.pen : Theme.ink)
                .accessibilityElement(children: .combine)
            }
        }
    }

    private func leaderboard(_ day: Int) -> some View {
        Card(kicker: "Leaderboard", title: "Today’s fastest") {
            if !cloud.account.isSignedIn {
                Text("Compare your time with other players.").foregroundStyle(Theme.muted)
                AccountButton(cloud: cloud, label: "Sign in to see the leaderboard")
            } else {
                Text("Fewer hints come first, then the faster time.").font(.caption).foregroundStyle(Theme.muted)
                if cloud.account.details.nickname.isEmpty {
                    Text("Only players with a name are listed.").font(.subheadline)
                    AccountButton(cloud: cloud, label: "Choose your name")
                }
                if !boardText.isEmpty { Text(boardText).foregroundStyle(Theme.muted) }
                if let board {
                    ForEach(rows(board)) { entry in
                        PlayerRow(place: entry.rank, name: entry.nickname, isMine: entry.id == board.me?.id,
                                  onReport: { try await cloud.report(entry.id) }) {
                            Text("\(Scores.time(Int(entry.elapsedMs / 1000))) · \(GameText.count(entry.hintsUsed, "hint"))")
                                .font(.subheadline)
                        }
                    }
                }
            }
        }
    }

    /// The best 50, and the player's own time if it is below them.
    private func rows(_ board: DailyBoard) -> [DailyBoard.Entry] {
        guard let me = board.me, !board.entries.contains(where: { $0.id == me.id }) else { return board.entries }
        return board.entries + [me]
    }

    private func load(_ day: Int) async {
        guard cloud.account.isSignedIn else {
            (board, boardText) = (nil, "")
            return
        }
        if board == nil { boardText = "Loading…" }
        do {
            let loaded = try await cloud.dailyBoard(day, DailyDates.level(on: day))
            (board, boardText) = (loaded, loaded.entries.isEmpty && loaded.me == nil ? "Nobody is on the leaderboard yet." : "")
        } catch {
            if Task.isCancelled { return }
            boardText = "The leaderboard could not be loaded. Pull down to try again."
        }
    }
}
