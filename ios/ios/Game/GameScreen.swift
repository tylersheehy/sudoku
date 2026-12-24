import SwiftUI

/// The game screen: status bar, board, tools and number pad.
struct GameScreen: View {
    let model: GameModel
    @State private var isAskingToGiveUp = false
    @State private var isChoosingLevel = false
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                if model.isDaily {
                    Text("Daily puzzle: \(model.level.label), \(DailyDates.name(of: model.day)).")
                        .font(.subheadline).foregroundStyle(Theme.muted)
                }
                StatusBar(model: model)
                board
                if let message = model.message {
                    Text(message)
                        .font(.subheadline)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(12)
                        .background(model.isFinished ? Theme.surface : Theme.selected, in: .rect(cornerRadius: 10))
                }
                if model.isFinished {
                    finishedButtons
                } else {
                    ToolRow(model: model)
                    NumberPad(model: model)
                }
            }
            .foregroundStyle(Theme.ink)
            .padding()
            .frame(maxWidth: 600)
            .frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
        .background(Theme.page)
        .navigationTitle(model.level.label)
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
        }
        .sheet(isPresented: $isChoosingLevel) {
            LevelPicker(current: model.level, replacesGame: model.view.map { $0.status == .playing } ?? false) { level in
                isChoosingLevel = false
                Task { await model.startNew(level) }
            }
        }
    }

    private var board: some View {
        BoardView(game: model.view, hidesDigits: model.cover == .paused, selected: model.selected,
                  preferences: model.records.preferences) { model.select($0) }
            .accessibilityHidden(model.cover != nil)
            .overlay {
                if let cover = model.cover {
                    BoardCover(model: model, cover: cover) { isChoosingLevel = true }
                }
            }
    }

    private var finishedButtons: some View {
        VStack(spacing: 10) {
            if !model.isDaily {
                Button("New game") { isChoosingLevel = true }.buttonStyle(PaperButtonStyle(isMain: true))
            }
            Button("Home") { dismiss() }.buttonStyle(PaperButtonStyle(isMain: model.isDaily))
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
                    if !model.isDaily {
                        Button("New game", systemImage: "plus") { isChoosingLevel = true }
                    }
                    Button("Give up", systemImage: "flag", role: .destructive) { isAskingToGiveUp = true }
                }
            }
        }
    }
}

/// Covers the board while a puzzle is made, when paused, after three mistakes, or if something went wrong.
private struct BoardCover: View {
    let model: GameModel
    let cover: GameModel.Cover
    let onNewGame: () -> Void

    var body: some View {
        VStack(spacing: 14) {
            Text(title).font(.system(.title, design: .serif, weight: .bold)).accessibilityAddTraits(.isHeader)
            Text(text).multilineTextAlignment(.center).foregroundStyle(Theme.muted)
            actions.frame(maxWidth: 240)
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.surface.opacity(0.95))
    }

    private var title: String {
        switch cover {
        case .settingUp: "Setting up"
        case .paused: "Paused"
        case .threeMistakes: "Three mistakes"
        case .problem(.noPuzzle): "The game could not start"
        case .problem(.unreadableSave): "Saved game not opened"
        }
    }

    private var text: String {
        let level = model.level.label
        return switch cover {
        case .settingUp:
            model.isDaily ? "Opening the \(level) puzzle for \(DailyDates.name(of: model.day))."
                : "Finding a \(level) puzzle. Harder levels can take a few seconds."
        case .paused:
            model.isDaily ? "The board is hidden. The clock keeps running in a daily puzzle."
                : "The board is hidden and the clock is stopped."
        case .threeMistakes:
            model.isDaily ? "Keep playing without a limit. The clock is still running."
                : "Keep playing without a limit, or start a new puzzle."
        case .problem(.noPuzzle): "No puzzle turned up. Please try again."
        case .problem(.unreadableSave):
            "Your saved game could not be read. A copy has been kept, and you can start a new puzzle."
        }
    }

    @ViewBuilder
    private var actions: some View {
        switch cover {
        case .settingUp: ProgressView()
        case .paused:
            Button("Resume") { model.resume() }.buttonStyle(PaperButtonStyle(isMain: true))
        case .threeMistakes:
            Button("Keep playing") { model.keepPlaying() }.buttonStyle(PaperButtonStyle(isMain: true))
            if !model.isDaily { Button("New game", action: onNewGame).buttonStyle(PaperButtonStyle()) }
        case .problem(let problem):
            Button(problem == .noPuzzle ? "Try again" : model.isDaily ? "Start this puzzle again" : "New game") {
                Task { await model.retry() }
            }
            .buttonStyle(PaperButtonStyle(isMain: true))
        }
    }
}
