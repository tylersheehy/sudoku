import Foundation

/// Rows, columns and boxes (see shared/grid.js). Units 0-8 are rows, 9-17 columns and 18-26 boxes.
enum BoardMap {
    static func box(of cell: Int) -> Int { cell / 27 * 3 + cell % 9 / 3 }

    static func cells(in unit: Int) -> [Int] {
        (0..<81).filter { unit < 9 ? $0 / 9 == unit : unit < 18 ? $0 % 9 == unit - 9 : box(of: $0) == unit - 18 }
    }

    static func peers(of cell: Int) -> [Int] {
        (0..<81).filter {
            $0 != cell && ($0 / 9 == cell / 9 || $0 % 9 == cell % 9 || box(of: $0) == box(of: cell))
        }
    }
}

/// How each technique is explained, and which cells light up (see learn/lesson-explain.js). ** marks bold words.
enum LessonText {
    static func name(_ cell: Int) -> String { "r\(cell / 9 + 1)c\(cell % 9 + 1)" }

    static func unit(_ unit: Int) -> String {
        unit < 9 ? "row \(unit + 1)" : unit < 18 ? "column \(unit - 8)" : "box \(unit - 17)"
    }

    static func digits(_ mask: Int) -> [Int] { (1...9).filter { mask >> ($0 - 1) & 1 == 1 } }

    /// "1, 2 and 3"
    static func list(_ words: [String]) -> String {
        guard let last = words.last, words.count > 1 else { return words.first ?? "" }
        return words.dropLast().joined(separator: ", ") + " and " + last
    }

    private static func list(_ digits: [Int]) -> String { list(digits.map(String.init)) }
    private static func names(_ cells: [Int]) -> String { list(cells.map(name)) }

    /// "remove **5** from **r1c2 and r1c3**"
    private static func removals(_ example: LessonExample) -> String {
        let byDigit = Dictionary(grouping: example.shownRemoved, by: \.digit)
        return "remove " + list(byDigit.keys.sorted().map { digit in
            "**\(digit)** from **\(names(byDigit[digit, default: []].map(\.cell)))**"
        })
    }

    static func pattern(_ example: LessonExample) -> String {
        let p = example.pat, first = p.cells.first ?? 0
        switch p.type {
        case .nakedSingle:
            return "**\(name(first))** has only one candidate left: **\(p.digit)**. "
                + "Every other digit already appears in its row, column or box."
        case .hiddenSingle:
            return "In **\(unit(p.unit))**, the digit **\(p.digit)** fits in only one cell: **\(name(first))**. "
                + "Its other candidates do not matter."
        case .pointing:
            return "In **\(unit(p.unit))**, every candidate for **\(p.digit)** is in **\(line(p))**: \(names(p.cells))."
        case .claiming:
            return "In **\(unit(p.unit))**, every candidate for **\(p.digit)** is inside **box \(p.box + 1)**: \(names(p.cells))."
        case .nakedPair, .nakedTriple:
            return "**\(names(p.cells))** use only **\(list(digits(p.mask)))** between them, all within **\(unit(p.unit))**."
        case .hiddenPair, .hiddenTriple:
            return "In **\(unit(p.unit))**, the digits **\(list(digits(p.mask)))** fit only in **\(names(p.cells))**."
        case .xWing, .swordfish:
            let (along, across) = p.byRow ? ("row", "column") : ("column", "row")
            return "In **\(list(p.lines.map { "\(along) \($0 + 1)" }))**, the digit **\(p.digit)** appears only in "
                + "**\(list(digits(p.mask).map { "\(across) \($0)" }))**."
        case .xyWing:
            let wings = p.wings.map { "**\(name($0))** holds **\(list(digits(example.cand[$0])))**" }
            return "Pivot **\(name(p.pivot))** holds **\(list(digits(example.cand[p.pivot])))**. "
                + "Wing \(wings.joined(separator: " and wing ")). Both wings see the pivot and share the digit **\(p.digit)**."
        case .forcing:
            let chain = p.trace.compactMap { link -> String? in
                guard let cell = link.cell, let digit = link.digit, link.none != true, cell != first else { return nil }
                return "**\(name(cell)) = \(digit)**"
            }.prefix(6)
            var clash = ""
            if let end = p.trace.first(where: { $0.none == true }) {
                clash = end.cell.map { " At that point **\(name($0))** has no digit left." }
                    ?? " At that point **\(unit(end.unit ?? 0))** has no place left for **\(end.digit ?? 0)**."
            }
            return "Suppose **\(name(first))** is **\(p.digit)**. The forced placements follow: "
                + "\(chain.joined(separator: ", ")).\(clash)"
        }
    }

    static func result(_ example: LessonExample) -> String {
        let p = example.pat, remove = "You can \(removals(example))."
        switch p.type {
        case .nakedSingle, .hiddenSingle:
            guard let placement = example.placement else { return "" }
            return "Place **\(placement.digit)** in **\(name(placement.cell))**."
        case .pointing:
            return "The \(p.digit) of that box has to be in \(line(p)), so no other cell of \(line(p)) can be \(p.digit). \(remove)"
        case .claiming:
            return "The \(p.digit) of \(unit(p.unit)) has to be in that box, so the rest of the box cannot be \(p.digit). \(remove)"
        case .nakedPair, .nakedTriple:
            return "Those digits must fill those cells, so the rest of \(unit(p.unit)) cannot use them. \(remove)"
        case .hiddenPair, .hiddenTriple:
            return "Those cells have to hold those digits, so they cannot hold anything else. \(remove)"
        case .xWing, .swordfish:
            let (along, across) = p.byRow ? ("row", "column") : ("column", "row")
            return "The \(p.digit) in each of those \(along)s must use up one of those \(across)s, "
                + "so no other cell in them can be \(p.digit). \(remove)"
        case .xyWing:
            let pivot = digits(example.cand[p.pivot])
            return "If the pivot is \(pivot.first ?? 0), one wing is forced to \(p.digit). If it is \(pivot.last ?? 0), "
                + "the other wing is. Either way \(p.digit) lands in a wing, so a cell that sees both wings cannot be "
                + "\(p.digit). \(remove)"
        case .forcing:
            return "The assumption breaks, so **\(name(p.cells.first ?? 0))** cannot be **\(p.digit)**. Remove that candidate."
        }
    }

    /// The row or column that a pointing pair lines up in.
    private static func line(_ p: Pattern) -> String {
        guard let first = p.cells.first else { return "" }
        return p.cells.allSatisfy { $0 / 9 == first / 9 } ? "row \(first / 9 + 1)" : "column \(first % 9 + 1)"
    }
}

/// The cells and digits to light up.
struct LessonMarks {
    var unit: Set<Int> = []
    var pattern: Set<Int> = []
    var wing: Set<Int> = []
    var digits: Set<Candidate> = []

    init() {}

    init(_ example: LessonExample) {
        let p = example.pat
        func light(_ cell: Int, _ lit: [Int]) { digits.formUnion(lit.map { Candidate(cell: cell, digit: $0) }) }
        switch p.type {
        case .nakedSingle: break
        case .xWing, .swordfish: p.lines.forEach { unit.formUnion(BoardMap.cells(in: p.byRow ? $0 : 9 + $0)) }
        case .xyWing, .forcing: break
        default: unit = Set(BoardMap.cells(in: p.unit))
        }
        switch p.type {
        case .hiddenSingle:
            pattern = Set(p.cells)
            unit.forEach { light($0, [p.digit]) }
        case .nakedPair, .hiddenPair, .nakedTriple, .hiddenTriple:
            pattern = Set(p.cells)
            p.cells.forEach { light($0, LessonText.digits(p.mask)) }
        case .xyWing:
            pattern = [p.pivot]
            wing = Set(p.wings)
            ([p.pivot] + p.wings).forEach { light($0, LessonText.digits(example.cand[$0])) }
        case .forcing:
            guard let first = p.cells.first else { return }
            pattern = [first]
            light(first, [p.digit])
            for link in p.trace {
                guard let cell = link.cell, let digit = link.digit, cell != first else { continue }
                wing.insert(cell)
                light(cell, [digit])
            }
        default:
            pattern = Set(p.cells)
            p.cells.forEach { light($0, [p.digit]) }
        }
    }
}
