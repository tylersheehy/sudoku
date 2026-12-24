import SwiftUI

/// Mistakes, score and time.
struct StatusBar: View {
    let model: GameModel

    var body: some View {
        HStack(alignment: .top) {
            item("Mistakes", mistakes)
            // Practice and ranked games have no score.
            if model.practice == nil && !model.isRanked {
                Spacer()
                item("Score \(model.level.multiplierText)", model.score.formatted())
                    .overlay(alignment: .topTrailing) { GainLabel(gain: model.gain).offset(x: 34, y: 14) }
            }
            Spacer()
            // The final time is always shown.
            if model.records.preferences.showClock || model.isFinished {
                item("Time", Scores.time(model.seconds))
            }
        }
    }

    private var mistakes: String {
        guard let game = model.view else { return model.isRanked ? "0 / 1" : "0 / 3" }
        return game.unlimited ? "\(game.mistakes)" : "\(game.mistakes) / \(game.oneMistake ? 1 : 3)"
    }

    private func item(_ label: String, _ value: String) -> some View {
        VStack(spacing: 2) {
            Text(label).font(.caption).foregroundStyle(Theme.muted)
            Text(value).font(.headline).monospacedDigit()
        }
        .accessibilityElement(children: .combine)
    }
}

/// "+10", shown for a moment after a correct digit.
private struct GainLabel: View {
    let gain: GameModel.Gain
    @State private var isShown = false

    var body: some View {
        Text("+\(gain.points)")
            .font(.subheadline.weight(.bold))
            .foregroundStyle(Theme.good)
            .fixedSize()
            .opacity(isShown ? 1 : 0)
            .accessibilityHidden(true)
            .task(id: gain.id) {
                guard gain.points > 0 else { return }
                isShown = true
                try? await Task.sleep(for: .seconds(1.2))
                if !Task.isCancelled { withAnimation { isShown = false } }
            }
    }
}

/// Undo, erase, notes and hint.
struct ToolRow: View {
    let model: GameModel

    var body: some View {
        HStack(spacing: 8) {
            tool("Undo", "arrow.uturn.backward") { model.undo() }
                .disabled(!model.isActive || model.view?.undoCount == 0)
            tool("Erase", "eraser") { model.erase() }
                .disabled(!model.canErase)
            tool(model.notesMode ? "Notes on" : "Notes off", "pencil", isOn: model.notesMode) { model.toggleNotes() }
                .accessibilityAddTraits(model.notesMode ? .isSelected : [])
                .disabled(model.view == nil)
            if !model.isRanked { // no hints there
                tool("Hint (\(model.view?.hints ?? 3))", "lightbulb") { model.hint() }
                    .disabled(!model.isActive || model.view?.hints == 0)
            }
        }
    }

    private func tool(_ title: String, _ icon: String, isOn: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 4) {
                Image(systemName: icon).font(.title3)
                Text(title).font(.caption).lineLimit(1).minimumScaleFactor(0.7)
            }
            .padding(.vertical, 6)
        }
        .buttonStyle(PaperButtonStyle(isMain: isOn))
    }
}

/// The digits 1 to 9. A digit disappears once all nine are placed correctly.
struct NumberPad: View {
    let model: GameModel

    var body: some View {
        HStack(spacing: 5) {
            ForEach(1...9, id: \.self) { digit in
                let isDone = model.view?.placedCount(of: digit) == 9
                Button { model.press(digit) } label: {
                    Text("\(digit)")
                        .font(.title.weight(model.notesMode ? .regular : .semibold))
                        .minimumScaleFactor(0.5)
                        .foregroundStyle(Theme.pen)
                        .frame(maxWidth: .infinity, minHeight: 54)
                        .background(Theme.surface, in: .rect(cornerRadius: 8))
                }
                .buttonStyle(.plain)
                .opacity(isDone ? 0 : model.isActive ? 1 : 0.45)
                .disabled(isDone || !model.isActive)
                .accessibilityLabel(model.notesMode ? "Note \(digit)" : "Enter \(digit)")
            }
        }
    }
}
