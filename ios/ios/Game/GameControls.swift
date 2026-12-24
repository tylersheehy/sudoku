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

/// The digits 1 to 9 with remaining counts. Double-tap or long-press a digit to lock it for fast-fill entry.
struct NumberPad: View {
    let model: GameModel
    var grid = false

    var body: some View {
        if grid {
            Grid(horizontalSpacing: 8, verticalSpacing: 8) {
                ForEach(0..<3, id: \.self) { row in
                    GridRow {
                        ForEach(1...3, id: \.self) { col in
                            digitKey(row * 3 + col)
                        }
                    }
                }
            }
        } else {
            HStack(spacing: 5) {
                ForEach(1...9, id: \.self) { digit in
                    digitKey(digit)
                }
            }
        }
    }

    private func digitKey(_ digit: Int) -> some View {
        let remaining = max(0, 9 - (model.view?.placedCount(of: digit) ?? 0))
        let isDone = remaining == 0
        let isLocked = model.lockedDigit == digit
        let enabled = !isDone && model.isActive
        return VStack(spacing: 1) {
            Text("\(digit)")
                .font((grid ? Font.title : Font.title2).weight(model.notesMode ? .regular : .semibold))
                .minimumScaleFactor(0.5)
                .foregroundStyle(isLocked ? Theme.onPen : Theme.pen)
            Text(isDone ? " " : "\(remaining)")
                .font(.system(size: grid ? 12 : 10, weight: .medium))
                .monospacedDigit()
                .foregroundStyle(isLocked ? Theme.onPen.opacity(0.85) : Theme.muted)
        }
        .frame(maxWidth: .infinity, minHeight: grid ? 62 : 56)
        .background(isLocked ? Theme.pen : Theme.surface, in: .rect(cornerRadius: 8))
        .overlay(alignment: .topTrailing) {
            if isLocked {
                Image(systemName: "lock.fill")
                    .font(.system(size: 8, weight: .bold))
                    .foregroundStyle(Theme.onPen)
                    .padding(4)
                    .accessibilityHidden(true)
            }
        }
        .contentShape(.rect(cornerRadius: 8))
        .onTapGesture(count: 2) { model.toggleLockDigit(digit) }
        .onTapGesture {
            if model.selected == nil && isLocked {
                model.toggleLockDigit(digit)
            } else {
                model.press(digit)
            }
        }
        .onLongPressGesture(minimumDuration: 0.4) { model.toggleLockDigit(digit) }
        .opacity(isDone ? 0 : model.isActive ? 1 : 0.45)
        .allowsHitTesting(enabled)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(model.notesMode ? "Note \(digit)" : "Enter \(digit)")
        .accessibilityValue(isLocked ? "Locked, \(remaining) left" : "\(remaining) left")
        .accessibilityAddTraits(enabled ? .isButton : [])
        .accessibilityAddTraits(isLocked ? .isSelected : [])
        .accessibilityAction(named: isLocked ? "Unlock digit" : "Lock digit") { model.toggleLockDigit(digit) }
        .accessibilityHidden(isDone)
    }
}
