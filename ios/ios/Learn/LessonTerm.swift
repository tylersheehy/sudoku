import Foundation

/// The words taught in "The basics" (see learn/lesson-terms.js), with what each one lights up.
enum LessonTerm: String, CaseIterable, Identifiable {
    case cell = "Cell", row = "Row", column = "Column", box = "Box", unit = "Unit", clue = "Clue"
    case candidate = "Candidate", peer = "Peer", names = "Cell names"

    var id: Self { self }

    var definition: String {
        switch self {
        case .cell: "One of the 81 small squares in the grid."
        case .row: "A line of 9 cells across. Rows are numbered 1 to 9 from the top."
        case .column: "A line of 9 cells down. Columns are numbered 1 to 9 from the left."
        case .box: "One of the nine 3×3 blocks outlined in heavy lines. Boxes are numbered 1 to 9, left to right, top to bottom."
        case .unit: "Any row, column or box. Each unit holds every digit from 1 to 9 exactly once."
        case .clue: "A digit printed in the puzzle from the start. Clues never change."
        case .candidate: "A digit that could still go in an empty cell, written small. Also called a pencil mark or note."
        case .peer: "A cell that shares a row, column or box with another cell. A cell’s peers can’t hold its digit."
        case .names: "Cells are named by row, then column."
        }
    }

    func more(_ example: LessonExample) -> String {
        switch self {
        case .cell: return "The grid has 81 cells. When the puzzle is solved, every cell holds one digit from 1 to 9."
        case .row: return "Row 3 is highlighted. Every row must contain each digit from 1 to 9 exactly once."
        case .column: return "Column 5 is highlighted. Every column must contain each digit from 1 to 9 exactly once."
        case .box: return "Box 5, the middle one, is highlighted. Every box must contain each digit from 1 to 9 exactly once."
        case .unit: return "Every cell sits in three units. For r5c5 they are row 5, column 5 and box 5, all highlighted."
        case .clue: return "The highlighted digits are the clues this puzzle started with. The others were filled in while solving."
        case .candidate:
            let cell = Self.sample(example)
            let digits = LessonText.list(LessonText.digits(example.cand[cell]).map(String.init))
            return "**\(LessonText.name(cell))** is empty. Its candidates, **\(digits)**, are the digits its row, column and box "
                + "don’t use yet. Solving means crossing candidates out until one is left."
        case .peer: return "r5c5 has 20 peers, highlighted. Whatever digit r5c5 holds, none of them can hold it too."
        case .names: return "**r3c5** means row 3, column 5. Lessons use these names to point at cells."
        }
    }

    func marks(_ example: LessonExample) -> LessonMarks {
        var marks = LessonMarks()
        func light(_ units: Int...) { units.forEach { marks.unit.formUnion(BoardMap.cells(in: $0)) } }
        switch self {
        case .cell: marks.pattern = [40]
        case .row: light(2)
        case .column: light(9 + 4)
        case .box: light(18 + 4)
        case .unit:
            marks.pattern = [40]
            light(4, 13, 22)
        case .clue: marks.pattern = Set((0..<81).filter { example.puzzle[$0] != 0 })
        case .candidate:
            let cell = Self.sample(example)
            marks.pattern = [cell]
            marks.digits = Set(LessonText.digits(example.cand[cell]).map { Candidate(cell: cell, digit: $0) })
        case .peer:
            marks.pattern = [40]
            marks.unit = Set(BoardMap.peers(of: 40))
        case .names:
            marks.pattern = [22]
            light(2, 13)
        }
        return marks
    }

    /// An empty cell with several candidates, to show what candidates are.
    private static func sample(_ example: LessonExample) -> Int {
        let open = (0..<81).filter { example.g[$0] == 0 }
        return open.first { LessonText.digits(example.cand[$0]).count >= 3 } ?? open.first ?? 0
    }
}
