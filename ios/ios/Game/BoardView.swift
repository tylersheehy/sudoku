import SwiftUI

/// The 9×9 Sudoku board. Tapping a cell selects it; the row, column and box of the selection are shaded,
/// and every cell holding the same digit is highlighted.
struct BoardView: View {
    /// Nil while a puzzle is being made: the board is then empty.
    let game: GameView?
    var hidesDigits = false
    let selected: Int?
    let preferences: Preferences
    var waveCells: Set<Int> = []
    let onTap: (Int) -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        Grid(horizontalSpacing: 0, verticalSpacing: 0) {
            ForEach(0..<9, id: \.self) { row in
                GridRow {
                    ForEach(0..<9, id: \.self) { col in
                        let cell = row * 9 + col
                        CellView(game: hidesDigits ? nil : game, cell: cell, shade: shade(for: cell),
                                 selectedDigit: selected.flatMap { game?.values[$0] }.map(Int.init) ?? 0,
                                 isWave: !hidesDigits && waveCells.contains(cell),
                                 reduceMotion: reduceMotion)
                            .contentShape(Rectangle())
                            .onTapGesture { onTap(cell) }
                    }
                }
            }
        }
        .overlay { BoxLines() }
        .aspectRatio(1, contentMode: .fit)
    }

    private func shade(for cell: Int) -> CellView.Shade {
        guard let game, !hidesDigits, let sel = selected else { return .none }
        if cell == sel { return .selected }
        let digit = game.values[sel]
        if preferences.highlightSame && digit != 0 && game.values[cell] == digit { return .sameDigit }
        guard preferences.highlightLines else { return .none }
        let (r, c, sr, sc) = (cell / 9, cell % 9, sel / 9, sel % 9)
        if r == sr || c == sc || (r / 3 == sr / 3 && c / 3 == sc / 3) { return .peer }
        return .none
    }
}

/// One square of the board: a digit, or the player's notes in a small 3×3 layout.
private struct CellView: View {
    enum Shade { case none, peer, sameDigit, selected }

    let game: GameView?
    let cell: Int
    let shade: Shade
    let selectedDigit: Int
    let isWave: Bool
    let reduceMotion: Bool

    var body: some View {
        ZStack {
            background
            Theme.good.opacity(isWave ? 0.28 : 0)
            if let game {
                let value = Int(game.values[cell])
                if value != 0 {
                    Text("\(value)")
                        .font(.system(size: 24, weight: isClue ? .bold : .medium, design: isClue ? .serif : .default))
                        .underline(game.hinted[cell] != 0 && !isClue)
                        .foregroundStyle(digitColor)
                        .minimumScaleFactor(0.5)
                } else if game.notes[cell] != 0 {
                    NotesView(mask: game.notes[cell], selectedDigit: selectedDigit)
                }
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .border(Theme.line, width: 0.5)
        .scaleEffect(isWave && !reduceMotion ? 1.05 : 1.0)
        .zIndex(isWave ? 1 : 0)
        .animation(reduceMotion ? .easeInOut(duration: 0.2) : .spring(response: 0.34, dampingFraction: 0.62),
                   value: isWave)
        .accessibilityElement()
        .accessibilityLabel(accessibilityText)
        .accessibilityAddTraits(.isButton)
        .accessibilityAddTraits(shade == .selected ? .isSelected : [])
    }

    private var isClue: Bool { game.map { $0.clues[cell] != 0 } ?? false }

    private var background: Color {
        if let game, game.isWrong(cell), shade != .selected { return Theme.wrongCell }
        return switch shade {
        case .none: Theme.cell
        case .peer: Theme.peer
        case .sameDigit: Theme.same
        case .selected: Theme.selected
        }
    }

    private var digitColor: Color {
        guard let game, !isClue else { return Theme.ink }
        if game.isWrong(cell) { return Theme.wrong }
        return game.revealed[cell] != 0 ? Theme.muted : Theme.pen
    }

    private var accessibilityText: String {
        let place = "Row \(cell / 9 + 1), column \(cell % 9 + 1)"
        guard let game else { return place }
        let value = Int(game.values[cell])
        if value == 0 {
            let notes = (1...9).filter { game.notes[cell] & (1 << ($0 - 1)) != 0 }
            return notes.isEmpty ? "\(place), empty" : "\(place), notes \(notes.map(String.init).joined(separator: " "))"
        }
        let kind = game.clues[cell] != 0 ? "given" : game.isWrong(cell) ? "wrong" : "filled in"
        return "\(place), \(value), \(kind)"
    }
}

/// Pencil marks: digit d sits in position d of a 3×3 grid.
private struct NotesView: View {
    let mask: UInt16
    let selectedDigit: Int

    var body: some View {
        Grid(horizontalSpacing: 0, verticalSpacing: 0) {
            ForEach(0..<3, id: \.self) { row in
                GridRow {
                    ForEach(1...3, id: \.self) { col in
                        let digit = row * 3 + col
                        Text(mask & (1 << (digit - 1)) != 0 ? "\(digit)" : " ")
                            .font(.system(size: 10))
                            .fontWeight(digit == selectedDigit ? .heavy : .medium)
                            .minimumScaleFactor(0.5)
                            .foregroundStyle(digit == selectedDigit ? Theme.pen : Theme.muted)
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                    }
                }
            }
        }
        .padding(1)
    }
}

/// The thick lines around the 3×3 boxes and the edge of the board.
struct BoxLines: View {
    var body: some View {
        GeometryReader { geo in
            let step = geo.size.width / 3
            Path { path in
                for i in 1..<3 {
                    let at = step * CGFloat(i)
                    path.move(to: CGPoint(x: at, y: 0))
                    path.addLine(to: CGPoint(x: at, y: geo.size.height))
                    path.move(to: CGPoint(x: 0, y: at))
                    path.addLine(to: CGPoint(x: geo.size.width, y: at))
                }
            }
            .stroke(Theme.boxLine, lineWidth: 2)
            Rectangle().stroke(Theme.boxLine, lineWidth: 3)
        }
        .allowsHitTesting(false)
    }
}
