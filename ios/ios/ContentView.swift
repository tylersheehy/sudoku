import SwiftUI

/// The game screen: status bar, board, tools and number pad.
struct ContentView: View {
    @State private var model = GameModel()
    @State private var confirmGiveUp = false
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        NavigationStack {
            Group {
                if let game = model.view {
                    playing(game)
                } else {
                    startScreen
                }
            }
            .navigationTitle(model.view?.level.label ?? "Sudoku")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar { toolbar }
        }
        // The clock only runs while the app is open and a game is under way.
        .task(id: scenePhase == .active && model.isPlaying) {
            guard scenePhase == .active else { return }
            while !Task.isCancelled && model.isPlaying {
                try? await Task.sleep(for: .seconds(1))
                if !Task.isCancelled { model.tick() }
            }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase != .active { model.save() }
        }
        .confirmationDialog("Give up and show the answer?", isPresented: $confirmGiveUp, titleVisibility: .visible) {
            Button("Give Up", role: .destructive) { model.giveUp() }
        }
    }

    // MARK: - Screens

    private var startScreen: some View {
        VStack(spacing: 16) {
            Text("Pick a level to start")
                .font(.title2.bold())
            levelButtons
            if model.isMakingPuzzle { ProgressView("Making a puzzle…") }
            if model.failedToMakePuzzle { Text("Couldn't make a puzzle. Please try again.").foregroundStyle(.red) }
        }
        .padding()
    }

    private var levelButtons: some View {
        ForEach(Engine.Level.allCases) { level in
            Button(level.label) { start(level) }
                .buttonStyle(.bordered)
                .controlSize(.large)
                .frame(maxWidth: 240)
                .disabled(model.isMakingPuzzle)
        }
    }

    private func playing(_ game: GameView) -> some View {
        VStack(spacing: 16) {
            StatusBar(game: game)
            BoardView(game: game, selected: model.selected) { model.select($0) }
                .overlay {
                    if model.isMakingPuzzle { ProgressView().controlSize(.large) }
                }
            if game.status == .playing {
                ToolRow(model: model, game: game)
                NumberPad(model: model, game: game)
            } else {
                EndPanel(game: game, onKeepPlaying: model.keepPlaying) { start(model.level) }
            }
            Spacer(minLength: 0)
        }
        .padding()
        .frame(maxWidth: 600)
    }

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        ToolbarItem(placement: .primaryAction) {
            Menu {
                Section("New Game") {
                    ForEach(Engine.Level.allCases) { level in
                        Button(level.label) { start(level) }
                    }
                }
                if model.isPlaying {
                    Button("Give Up", systemImage: "flag", role: .destructive) { confirmGiveUp = true }
                }
            } label: {
                Label("Menu", systemImage: "ellipsis.circle")
            }
            .disabled(model.isMakingPuzzle)
        }
    }

    private func start(_ level: Engine.Level) {
        Task { await model.newGame(level: level) }
    }
}

/// Mistakes, score and time.
private struct StatusBar: View {
    let game: GameView

    var body: some View {
        HStack {
            Label(game.unlimited ? "\(game.mistakes)" : "\(game.mistakes)/3", systemImage: "xmark.circle")
                .accessibilityLabel("\(game.mistakes) mistakes")
            Spacer()
            Label("\(game.score)", systemImage: "star")
                .accessibilityLabel("Score \(game.score)")
            Spacer()
            Label(Duration.seconds(game.elapsedSeconds).formatted(.time(pattern: .minuteSecond)), systemImage: "clock")
                .monospacedDigit()
        }
        .font(.subheadline.weight(.medium))
        .foregroundStyle(.secondary)
    }
}

/// Undo, erase, notes and hint.
private struct ToolRow: View {
    let model: GameModel
    let game: GameView

    var body: some View {
        HStack {
            tool("Undo", "arrow.uturn.backward") { model.undo() }
                .disabled(game.undoCount == 0)
            tool("Erase", "eraser") { model.erase() }
            tool(model.notesMode ? "Notes On" : "Notes Off", model.notesMode ? "pencil.circle.fill" : "pencil.circle") {
                model.notesMode.toggle()
            }
            tool("Hint (\(game.hints))", "lightbulb") { model.hint() }
                .disabled(game.hints == 0)
        }
    }

    private func tool(_ title: String, _ icon: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 4) {
                Image(systemName: icon).font(.title2)
                Text(title).font(.caption)
            }
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(.borderless)
    }
}

/// The digits 1 to 9. A digit disappears once all nine are placed correctly.
private struct NumberPad: View {
    let model: GameModel
    let game: GameView

    var body: some View {
        HStack(spacing: 6) {
            ForEach(1...9, id: \.self) { digit in
                let done = game.placedCount(of: digit) == 9
                Button { model.press(digit) } label: {
                    Text("\(digit)")
                        .font(.system(.title, design: .rounded, weight: model.notesMode ? .regular : .semibold))
                        .frame(maxWidth: .infinity, minHeight: 52)
                }
                .buttonStyle(.bordered)
                .opacity(done ? 0 : 1)
                .disabled(done || model.selected == nil)
                .accessibilityLabel(model.notesMode ? "Note \(digit)" : "\(digit)")
            }
        }
    }
}

/// Shown when the game is won, lost or given up.
private struct EndPanel: View {
    let game: GameView
    let onKeepPlaying: () -> Void
    let onNewGame: () -> Void

    var body: some View {
        VStack(spacing: 12) {
            Text(title).font(.title.bold())
            Text("Score \(game.score) · \(Duration.seconds(game.elapsedSeconds).formatted(.time(pattern: .minuteSecond)))")
                .foregroundStyle(.secondary)
            if game.status == .failed {
                Button("Keep Playing", action: onKeepPlaying)
                    .buttonStyle(.bordered)
            }
            Button("New \(game.level.label) Game", action: onNewGame)
                .buttonStyle(.borderedProminent)
        }
        .padding()
    }

    private var title: String {
        switch game.status {
        case .won: "Solved!"
        case .failed: "Three mistakes"
        case .gaveUp: "Here's the answer"
        case .playing: ""
        }
    }
}

#Preview {
    ContentView()
}
