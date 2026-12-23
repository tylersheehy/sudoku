import SwiftUI

/// The 9×9 Sudoku board. Tapping a cell selects it; the row, column and box of the selection are shaded,
/// and every cell holding the same digit is highlighted.
struct BoardView: View {
    let game: GameView
    let selected: Int?
    let onTap: (Int) -> Void

    var body: some View {
        Grid(horizontalSpacing: 0, verticalSpacing: 0) {
            ForEach(0..<9, id: \.self) { row in
                GridRow {
                    ForEach(0..<9, id: \.self) { col in
                        let cell = row * 9 + col
                        CellView(game: game, cell: cell, shade: shade(for: cell))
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
        guard let sel = selected else { return .none }
        if cell == sel { return .selected }
        let digit = game.values[sel]
        if digit != 0 && game.values[cell] == digit { return .sameDigit }
        let (r, c, sr, sc) = (cell / 9, cell % 9, sel / 9, sel % 9)
        if r == sr || c == sc || (r / 3 == sr / 3 && c / 3 == sc / 3) { return .peer }
        return .none
    }
}

/// One square of the board: a digit, or the player's notes in a small 3×3 layout.
private struct CellView: View {
    enum Shade { case none, peer, sameDigit, selected }

    let game: GameView
    let cell: Int
    let shade: Shade

    var body: some View {
        ZStack {
            background
            let value = Int(game.values[cell])
            if value != 0 {
                Text("\(value)")
                    .font(.system(.title2, design: .rounded, weight: game.clues[cell] != 0 ? .bold : .medium))
                    .foregroundStyle(digitColor)
                    .minimumScaleFactor(0.5)
            } else if game.notes[cell] != 0 {
                NotesView(mask: game.notes[cell])
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .border(Color.secondary.opacity(0.3), width: 0.5)
        .accessibilityElement()
        .accessibilityLabel(accessibilityText)
        .accessibilityAddTraits(.isButton)
        .accessibilityAddTraits(shade == .selected ? .isSelected : [])
    }

    private var background: Color {
        switch shade {
        case .none: Color.clear
        case .peer: Color.accentColor.opacity(0.08)
        case .sameDigit: Color.accentColor.opacity(0.25)
        case .selected: Color.accentColor.opacity(0.35)
        }
    }

    private var digitColor: Color {
        if game.clues[cell] != 0 { return .primary }
        if game.isWrong(cell) { return .red }
        if game.revealed[cell] != 0 { return .secondary }
        if game.hinted[cell] != 0 { return .orange }
        return .accentColor
    }

    private var accessibilityText: String {
        let place = "Row \(cell / 9 + 1), column \(cell % 9 + 1)"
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

    var body: some View {
        Grid(horizontalSpacing: 0, verticalSpacing: 0) {
            ForEach(0..<3, id: \.self) { row in
                GridRow {
                    ForEach(1...3, id: \.self) { col in
                        let digit = row * 3 + col
                        Text(mask & (1 << (digit - 1)) != 0 ? "\(digit)" : " ")
                            .font(.system(size: 10, weight: .medium, design: .rounded))
                            .foregroundStyle(.secondary)
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                    }
                }
            }
        }
        .padding(1)
    }
}

/// The thick lines around the 3×3 boxes and the edge of the board.
private struct BoxLines: View {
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
            .stroke(Color.primary, lineWidth: 2)
            Rectangle().stroke(Color.primary, lineWidth: 3)
        }
        .allowsHitTesting(false)
    }
}
