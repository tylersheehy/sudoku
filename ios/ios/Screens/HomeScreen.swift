import SwiftUI

/// The pages that open from the home page.
enum Page: Hashable { case game, scores, stats, settings }

/// The home page: a new game or the saved one, the daily puzzle, statistics and high scores.
struct HomeScreen: View {
    let model: GameModel
    @Binding var path: [Page]
    @State private var isChoosingLevel = false

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                Text(Date.now, format: .dateTime.weekday(.wide).month(.wide).day().year())
                    .font(.subheadline).foregroundStyle(Theme.muted)
                puzzles
                daily
                statistics
                scores
            }
            .padding()
        }
        .background(Theme.page)
        .navigationTitle("Sudoku for Fun")
        .toolbar {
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
        .onAppear { model.reloadDaily() }
    }

    private var savedGame: SavedGame? { model.savedGame.flatMap { $0.isUnfinished ? $0 : nil } }

    private var puzzles: some View {
        Card(kicker: "Play", title: "Puzzles") {
            Text("Six levels, from Easy to Insane. Play at your own pace.").foregroundStyle(Theme.muted)
            if let savedGame {
                Button("Continue · \(savedGame.level.label) · \(Scores.time(savedGame.seconds))") {
                    model.continueGame()
                    path.append(.game)
                }
                .buttonStyle(PaperButtonStyle(isMain: true))
            }
            Button("New game") { isChoosingLevel = true }
                .buttonStyle(PaperButtonStyle(isMain: savedGame == nil))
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
            Button(dailyButton) {
                path.append(.game)
                Task { await model.openDaily() }
            }
            .buttonStyle(PaperButtonStyle())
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

    private var dailyButton: String {
        guard let saved = model.savedDaily else { return "Play today’s puzzle" }
        return saved.isUnfinished ? "Continue" : "See the board"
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
