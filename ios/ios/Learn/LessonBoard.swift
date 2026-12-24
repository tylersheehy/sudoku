import SwiftUI

/// The lesson board: digits, all candidates, and the lit pattern.
struct LessonBoard: View {
    let example: LessonExample
    let marks: LessonMarks
    let showsResult: Bool
    let picked: Set<Candidate>
    let chosenCell: Int?
    let onTap: (Int) -> Void

    var body: some View {
        let removed = showsResult && !example.type.isSingle ? Set(example.shownRemoved) : []
        let placed = showsResult && example.type.isSingle ? example.placement : nil
        Grid(horizontalSpacing: 0, verticalSpacing: 0) {
            ForEach(0..<9, id: \.self) { row in
                GridRow {
                    ForEach(0..<9, id: \.self) { column in
                        let cell = row * 9 + column
                        square(cell, removed: removed, placed: placed)
                            .contentShape(Rectangle())
                            .onTapGesture { onTap(cell) }
                    }
                }
            }
        }
        .overlay { BoxLines() }
        .aspectRatio(1, contentMode: .fit)
    }

    private func square(_ cell: Int, removed: Set<Candidate>, placed: Candidate?) -> some View {
        let digit = example.g[cell] != 0 ? example.g[cell] : placed?.cell == cell ? placed?.digit ?? 0 : 0
        return ZStack {
            background(cell, isPlaced: placed?.cell == cell)
            if digit != 0 {
                Text("\(digit)")
                    .font(.system(size: 22, weight: example.puzzle[cell] != 0 ? .bold : .medium,
                                  design: example.puzzle[cell] != 0 ? .serif : .default))
                    .foregroundStyle(example.puzzle[cell] != 0 ? Theme.ink : Theme.pen)
                    .minimumScaleFactor(0.5)
            } else {
                small(cell, removed: removed)
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .border(cell == chosenCell ? Theme.pen : Theme.line, width: cell == chosenCell ? 2 : 0.5)
        .accessibilityElement()
        .accessibilityLabel(label(cell, digit: digit))
        .accessibilityAddTraits(.isButton)
    }

    private func background(_ cell: Int, isPlaced: Bool) -> Color {
        if isPlaced { return Theme.good.opacity(0.35) }
        if marks.pattern.contains(cell) { return Theme.selected }
        if marks.wing.contains(cell) { return Theme.same }
        return marks.unit.contains(cell) ? Theme.peer : Theme.cell
    }

    private func small(_ cell: Int, removed: Set<Candidate>) -> some View {
        Grid(horizontalSpacing: 0, verticalSpacing: 0) {
            ForEach(0..<3, id: \.self) { row in
                GridRow {
                    ForEach(1...3, id: \.self) { column in
                        let digit = row * 3 + column, candidate = Candidate(cell: cell, digit: digit)
                        let isOn = example.cand[cell] >> (digit - 1) & 1 == 1
                        let isOut = removed.contains(candidate) || picked.contains(candidate)
                        let isLit = marks.digits.contains(candidate)
                        Text(isOn ? "\(digit)" : " ")
                            .font(.system(size: 10, weight: isLit || isOut ? .heavy : .regular))
                            .minimumScaleFactor(0.5)
                            .strikethrough(isOn && isOut)
                            .foregroundStyle(isOut ? Theme.wrong : isLit ? Theme.pen : Theme.muted)
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                    }
                }
            }
        }
        .padding(1)
    }

    private func label(_ cell: Int, digit: Int) -> String {
        let place = "Row \(cell / 9 + 1), column \(cell % 9 + 1)"
        if digit != 0 { return "\(place), \(digit)" }
        let digits = LessonText.digits(example.cand[cell]).map(String.init).joined(separator: " ")
        return "\(place), candidates \(digits)" + (marks.pattern.contains(cell) ? ", part of the pattern" : "")
    }
}
