import SwiftUI

/// The game screen: status bar, board, tools and number pad.
struct GameScreen: View {
    let model: GameModel
    @State private var isAskingToGiveUp = false
    @State private var isChoosingLevel = false
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ScrollView {
            Group {
                if horizontalSizeClass == .regular {
                    HStack(alignment: .center, spacing: 24) {
                        board.frame(maxWidth: 540)
                        VStack(spacing: 14) {
                            headline.font(.subheadline).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                            StatusBar(model: model)
                            messageBox
                            controls(grid: true)
                        }
                        .frame(minWidth: 280, maxWidth: 400)
                    }
                    .frame(maxWidth: 1000)
                } else {
                    VStack(spacing: 14) {
                        headline.font(.subheadline).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                        StatusBar(model: model)
                        board
                        messageBox
                        controls(grid: false)
                    }
                    .frame(maxWidth: 600)
                }
            }
            .foregroundStyle(Theme.ink)
            .padding()
            .frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
        .background(Theme.page)
        .navigationTitle(model.isRanked ? "Ranked" : model.level.label)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { toolbar }
        // The clock only runs while the game is on screen and the app is open.
        .task(id: scenePhase) {
            while scenePhase == .active && !Task.isCancelled {
                try? await Task.sleep(for: .seconds(1))
                if !Task.isCancelled { model.tick() }
            }
        }
        .onChange(of: scenePhase) { _, phase in
            guard phase != .active else { return }
            if phase == .background && model.records.preferences.pauseAway { model.pause() }
            model.save()
        }
        .onDisappear { model.leave() }
        .confirmationDialog("Give up and show the solution?", isPresented: $isAskingToGiveUp, titleVisibility: .visible) {
            Button("Give up", role: .destructive) { model.giveUp() }
        } message: {
            if model.isRanked { Text("This game then counts as a loss.") }
        }
        .sheet(isPresented: $isChoosingLevel) {
            LevelPicker(current: model.level, replacesGame: model.view.map { $0.status == .playing } ?? false) { level in
                isChoosingLevel = false
                Task { await model.startNew(level) }
            }
        }
    }

    /// What kind of game this is.
    @ViewBuilder
    private var headline: some View {
        if model.isDaily {
            Text("Daily puzzle: \(model.level.label), \(DailyDates.name(of: model.day)).")
        } else if model.isRanked {
            if let player = model.rankedPlayer, !model.isFinished {
                let placement = player.placement.map { "Placement, \(RankText.progress($0))" } ?? "Ranked"
                Text("\(placement): \(Rank(points: player.points).name) · \(model.level.label)")
                if let target = player.targetMs {
                    Text("Full speed bonus: under \(Scores.time(Int(target / 2000)))")
                }
            }
            if model.view?.oneMistake == true && !model.isFinished { Text("One wrong digit ends the game") }
        } else if let practice = model.practice {
            Text("Practice: \(practice.title). This puzzle needs it.")
        } else if let missed = model.view?.missed {
            Text("No puzzle that needs \(missed.title) turned up in time, so this is a regular \(model.level.label) game.")
        } else if let target = model.challengeTargetSeconds {
            if model.view?.status == .won {
                Text(model.seconds < target
                     ? "You beat your friend’s time of \(Scores.time(target))!"
                     : "Friend challenge · target time: \(Scores.time(target)).")
            } else {
                Text("Friend challenge: beat \(Scores.time(target)).")
            }
        }
    }

    @ViewBuilder
    private var messageBox: some View {
        if let message = model.message {
            Text(message)
                .font(.subheadline)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(12)
                .background(model.isFinished ? Theme.surface : Theme.selected, in: .rect(cornerRadius: 10))
        }
    }

    @ViewBuilder
    private func controls(grid: Bool) -> some View {
        if model.isFinished {
            if model.isRanked { RankedCard(model: model) }
            finishedButtons
        } else {
            ToolRow(model: model)
            NumberPad(model: model, grid: grid)
        }
    }

    private var board: some View {
        BoardView(game: model.view, hidesDigits: model.cover == .paused, selected: model.selected,
                  preferences: model.records.preferences, waveCells: model.waveCells) { model.select($0) }
            .accessibilityHidden(model.cover != nil)
            .overlay {
                if let cover = model.cover {
                    BoardCover(model: model, cover: cover) { isChoosingLevel = true }
                }
            }
    }

    private var finishedButtons: some View {
        VStack(spacing: 10) {
            if !model.isRanked && model.view?.status == .won {
                if let card = model.dailyShareCard() {
                    ShareLink(item: card) {
                        Label("Share result", systemImage: "square.and.arrow.up")
                    }
                    .buttonStyle(PaperButtonStyle())
                }
                if let url = model.challengeURL() {
                    ShareLink(item: url, subject: Text("Sudoku for Fun challenge"),
                              message: Text(model.challengeMessage())) {
                        Label("Challenge a friend", systemImage: "person.2")
                    }
                    .buttonStyle(PaperButtonStyle())
                }
            }
            if !model.isNonStop {
                Button("New game") { isChoosingLevel = true }.buttonStyle(PaperButtonStyle(isMain: true))
            }
            Button("Done") { dismiss() }.buttonStyle(PaperButtonStyle(isMain: model.isDaily))
        }
    }

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        ToolbarItemGroup(placement: .primaryAction) {
            if model.isPlaying {
                Button(model.isPaused ? "Resume" : "Pause", systemImage: model.isPaused ? "play" : "pause") {
                    if model.isPaused { model.resume() } else { model.pause() }
                }
                Menu("More", systemImage: "ellipsis") {
                    if !model.isNonStop {
                        Button("New game", systemImage: "plus") { isChoosingLevel = true }
                    }
                    Button("Give up", systemImage: "flag", role: .destructive) { isAskingToGiveUp = true }
                }
            }
        }
    }
}
