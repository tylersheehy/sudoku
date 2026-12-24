import SwiftUI

/// The pages that open from the home page.
enum Page: Hashable { case game, daily, ranked, learn, lesson(Lesson), scores, stats, settings }

/// The home page: ranked games, a new game or the saved one, the daily puzzle, lessons, statistics and high scores.
struct HomeScreen: View {
    let model: GameModel
    @Binding var path: [Page]
    @State private var isChoosingLevel = false
    @State private var isChallengeOpen = false
    @State private var isAccountOpen = false

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                Text(Date.now, format: .dateTime.weekday(.wide).month(.wide).day().year())
                    .font(.subheadline).foregroundStyle(Theme.muted)
                ranked
                puzzles
                daily
                lessons
                statistics
                HomeLeaderboard(cloud: model.cloud) { path.append(.ranked) }
                scores
            }
            .padding()
        }
        .background(Theme.page)
        .navigationTitle("Sudoku for Fun")
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button(model.cloud.account.isSignedIn ? "Your account" : "Sign in", systemImage: "person.crop.circle") {
                    isAccountOpen = true
                }
            }
            ToolbarItem(placement: .primaryAction) {
                Button("Settings", systemImage: "gearshape") { path.append(.settings) }
            }
        }
        .sheet(isPresented: $isChoosingLevel) {
            LevelPicker(current: model.savedGame?.level ?? .medium, replacesGame: savedGame != nil) { level in
                isChoosingLevel = false
                path.append(.game)
                Task { await model.startNew(level) }
            }
        }
        .sheet(isPresented: $isChallengeOpen) {
            ChallengeSheet(model: model) { path.append(.game) }
        }
        .sheet(isPresented: $isAccountOpen) { AccountScreen(cloud: model.cloud) }
        .onAppear { model.reloadDaily() }
    }

    private var savedGame: SavedGame? { model.savedGame.flatMap { $0.isUnfinished ? $0 : nil } }

    private var puzzles: some View {
        Card(kicker: "Play", title: "Puzzles") {
            Text("Six levels, from Easy to Insane. Play at your own pace.").foregroundStyle(Theme.muted)
            if let savedGame {
                Button("Continue · \(continueLabel(savedGame)) · \(Scores.time(savedGame.seconds))") {
                    model.continueGame()
                    path.append(.game)
                }
                .buttonStyle(PaperButtonStyle(isMain: true))
            }
            Button("New game") { isChoosingLevel = true }
                .buttonStyle(PaperButtonStyle(isMain: savedGame == nil))
            Button("Friend challenge") { isChallengeOpen = true }
                .buttonStyle(PaperButtonStyle())
        }
    }

    private func continueLabel(_ saved: SavedGame) -> String {
        if !saved.practice.isEmpty, let lesson = LessonBook.shared.lessons.first(where: { $0.id == saved.practice }) {
            return "Practice: \(lesson.title)"
        }
        return saved.level.label
    }

    /// The player's rank, from what the server last said.
    private var ranked: some View {
        let cloud = model.cloud, player = cloud.account.isSignedIn ? cloud.player : nil
        return Card(kicker: "Ranked", title: player.map { Rank(points: $0.points).name } ?? "Climb from Bronze to Legend") {
            HStack(spacing: 14) {
                RankEmblem(rank: player.map { Rank(points: $0.points).rank } ?? 7, size: 52)
                if let player {
                    let decay = RankText.decay(player, soon: true, nowMs: Engine.nowMs)
                    VStack(alignment: .leading, spacing: 6) {
                        RankBar(points: player.points)
                        if let placement = player.placement {
                            Text("Placement: \(RankText.progress(placement))").font(.subheadline)
                        } else if !decay.isEmpty {
                            Text(decay).font(.subheadline)
                        }
                    }
                } else {
                    Text("Win ranked games to earn points. The puzzles get harder as you rise.").foregroundStyle(Theme.muted)
                }
            }
            Button(cloud.account.isSignedIn && model.hasRankedGame ? "Continue ranked" : "Play ranked") { path.append(.ranked) }
                .buttonStyle(PaperButtonStyle(isMain: true))
        }
    }

    private var daily: some View {
        let day = DailyDates.today, streak = Streak.current(model.records.streak, on: day)
        return Card(kicker: "Today", title: "Daily puzzle") {
            Text("\(DailyDates.level(on: day).label) today. \(dailyState)").foregroundStyle(Theme.muted)
            if streak > 0 {
                Text("\(streak)-day streak" + (model.records.streak?.day == day ? "" : ". Solve today to keep it."))
                    .font(.subheadline.weight(.semibold)).foregroundStyle(Theme.good)
            }
            Button("Open the daily puzzle") { path.append(.daily) }.buttonStyle(PaperButtonStyle())
        }
    }

    private var dailyState: String {
        switch model.savedDaily?.status {
        case nil: "The same puzzle for everyone."
        case "won": "Solved."
        case "gaveup": "Solution revealed."
        default: "In progress. The clock is running."
        }
    }

    private var lessons: some View {
        let all = LessonBook.shared.lessons, done = model.records.finishedLessons(in: all)
        let next = all.first { model.records.lessons[$0.id] != true }
        return Card(kicker: "Learn", title: "Lessons") {
            Text(done == 0 ? "\(all.count) lessons, from the basics to forcing chains."
                : "\(done) of \(all.count) done. " + (next.map { "Next: \($0.title)." } ?? "All finished."))
                .foregroundStyle(Theme.muted)
            ProgressView(value: Double(done), total: Double(max(1, all.count))).accessibilityHidden(true)
            Button("Open the lessons") { path.append(.learn) }.buttonStyle(PaperButtonStyle())
        }
    }

    private var statistics: some View {
        let total = model.records.stats.summary()
        return Card(kicker: "Your record", title: "Statistics") {
            Text(total.started > 0
                ? "\(total.solved.formatted()) won of \(total.started.formatted()) started · \(StatsScreen.percent(total.winRate)) win rate"
                : "Games, wins and times for every difficulty.")
                .foregroundStyle(Theme.muted)
            Button("See statistics") { path.append(.stats) }
                .buttonStyle(PaperButtonStyle())
        }
    }

    private var scores: some View {
        Card(kicker: "High scores", title: "Your top 5 scores") {
            if model.records.scores.isEmpty {
                Text("No solved puzzles yet. Finish a game without giving up and it will be listed here.")
                    .foregroundStyle(Theme.muted)
            } else {
                ScoreList(entries: Array(model.records.scores.prefix(5)))
                Button("All high scores") { path.append(.scores) }
                    .buttonStyle(PaperButtonStyle())
            }
        }
    }
}

/// The five best ranked players and the player's own place (see home/home.js). Asked for only when signed in.
private struct HomeLeaderboard: View {
    let cloud: Cloud
    let onOpenFull: () -> Void
    @State private var board: RankedBoard?
    @State private var note = ""

    private struct LoadKey: Equatable {
        let isSignedIn: Bool, name: String, outcome: RankedOutcome?
    }

    var body: some View {
        Card(kicker: "All players", title: "Leaderboard") {
            if !cloud.account.isSignedIn {
                Text("See the best players and where you stand.").foregroundStyle(Theme.muted)
                AccountButton(cloud: cloud, label: "Sign in to see the leaderboard")
            } else {
                if !note.isEmpty { Text(note).foregroundStyle(Theme.muted) }
                if let board {
                    ForEach(rows(board)) { entry in
                        let isMine = entry.id == board.me?.id
                        HStack(spacing: 10) {
                            Text("\(entry.rank)").foregroundStyle(Theme.muted).frame(minWidth: 24, alignment: .trailing)
                            RankEmblem(points: entry.points, size: 22, showsDivision: false)
                            VStack(alignment: .leading) {
                                Text(verbatim: isMine ? "\(entry.nickname) (you)" : entry.nickname)
                                    .fontWeight(isMine ? .bold : .regular).lineLimit(1)
                                Text(Rank(points: entry.points).name).font(.caption).foregroundStyle(Theme.muted)
                            }
                            Spacer()
                            Text("\(entry.points.formatted()) points").font(.subheadline).monospacedDigit()
                        }
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .background(isMine ? Theme.selected : .clear, in: .rect(cornerRadius: 8))
                        .accessibilityElement(children: .combine)
                    }
                }
                Button("Full leaderboard", action: onOpenFull).buttonStyle(PaperButtonStyle())
            }
        }
        .task(id: LoadKey(isSignedIn: cloud.account.isSignedIn, name: cloud.account.details.nickname, outcome: cloud.outcome)) {
            await load()
        }
    }

    private func rows(_ board: RankedBoard) -> [RankedBoard.Entry] {
        let top = Array(board.entries.prefix(5))
        guard let me = board.me, !top.contains(where: { $0.id == me.id }) else { return top }
        return top + [me]
    }

    private func load() async {
        guard cloud.account.isSignedIn else {
            (board, note) = (nil, "")
            return
        }
        if board == nil { note = "Loading…" }
        do {
            let loaded = try await cloud.rankedBoard()
            board = loaded
            note = loaded.entries.isEmpty && loaded.me == nil ? "Nobody is on the leaderboard yet."
                : cloud.account.details.nickname.isEmpty ? "Choose a name in your account to be listed." : ""
        } catch {
            if Task.isCancelled || board != nil { return }
            note = (error as? RequestError)?.status == 404 ? "Ranked games are not open yet."
                : "The leaderboard could not be loaded. Try again later."
        }
    }
}

/// Choosing the level of a new game.
struct LevelPicker: View {
    let current: Engine.Level
    let replacesGame: Bool
    let onChoose: (Engine.Level) -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 10) {
                    if replacesGame {
                        Text("Your current game will be replaced.").foregroundStyle(Theme.wrong)
                    }
                    ForEach(Engine.Level.allCases) { level in
                        Button("\(level.label)  \(level.multiplierText)") { onChoose(level) }
                            .buttonStyle(PaperButtonStyle(isMain: level == current))
                    }
                }
                .padding()
            }
            .background(Theme.page)
            .navigationTitle("New game")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            }
        }
        .presentationDetents([.medium, .large])
    }
}

/// Lets a player paste a friend's challenge code or link to race that exact board.
private struct ChallengeSheet: View {
    let model: GameModel
    let onStart: () -> Void
    @State private var input = ""
    @State private var error = ""
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 14) {
                Text("Paste a friend’s challenge code or link to race the exact same puzzle.")
                    .foregroundStyle(Theme.muted)
                if model.hasUnfinishedGame {
                    Text("Your current game will be replaced.").foregroundStyle(Theme.wrong)
                }
                TextField("Challenge code or link", text: $input, axis: .vertical)
                    .lineLimit(2...4)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .padding(12)
                    .background(Theme.surface, in: .rect(cornerRadius: 10))
                PasteButton(payloadType: String.self) { items in
                    if let first = items.first {
                        input = first
                        error = ""
                    }
                }
                .buttonBorderShape(.roundedRectangle(radius: 10))
                if !error.isEmpty {
                    Text(error).font(.subheadline).foregroundStyle(Theme.wrong)
                }
                Button("Start challenge") {
                    if model.startChallenge(code: input) {
                        dismiss()
                        onStart()
                    } else {
                        error = "That code or link isn’t a valid Sudoku for Fun challenge."
                    }
                }
                .buttonStyle(PaperButtonStyle(isMain: true))
                .disabled(input.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                Spacer()
            }
            .padding()
            .background(Theme.page)
            .navigationTitle("Friend challenge")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            }
        }
        .presentationDetents([.medium])
    }
}
