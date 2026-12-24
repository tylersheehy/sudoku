import Foundation

/// Makes a fresh worked example: asks for a puzzle that needs the technique, follows its solution, and stops at the
/// moment the technique is used (see learn/lesson-examples.js and lesson-steps.js).
enum ExampleMaker {
    private static let tries = 3

    static func make(_ technique: Technique, not previous: LessonExample?) async -> LessonExample? {
        for _ in 0..<tries where !Task.isCancelled {
            guard let puzzle = try? await Engine.makePuzzle(level: technique.level, technique: technique),
                  puzzle.needsTechnique, let bytes = Engine.steps(puzzle.clues) else { continue }
            if let example = example(technique, puzzle, bytes), example.puzzle != previous?.puzzle { return example }
        }
        return nil
    }

    /// The first use of the technique, with the board just before it.
    private static func example(_ technique: Technique, _ puzzle: Engine.Puzzle, _ bytes: [UInt8]) -> LessonExample? {
        var reader = StepReader(bytes)
        guard let step = reader.first(technique) else { return nil }
        var elims: [[Int]] = [], placed: [[Int]] = []
        if technique.isSingle {
            guard let cell = step.pattern.cells.first else { return nil }
            placed = [[cell, step.pattern.digit]]
        } else {
            // Candidates it crossed out: there before the step, gone after it.
            for cell in 0..<81 where step.before.digits[cell] == 0 && step.after.digits[cell] == 0 {
                let gone = step.before.candidates[cell] & ~step.after.candidates[cell]
                elims += LessonText.digits(gone).map { [cell, $0] }
            }
            if elims.isEmpty { return nil }
        }
        return LessonExample(puzzle: puzzle.clues.map(Int.init), solution: puzzle.solution.map(Int.init),
                             g: step.before.digits, cand: step.before.candidates, pat: step.pattern,
                             elims: elims, placed: placed)
    }
}

/// Reads the engine's step-by-step solution. The bytes are described above encode_steps() in engine/sudoku.hpp.
struct StepReader {
    struct Board { var digits: [Int], candidates: [Int] }
    struct Step { let before: Board, after: Board, pattern: Pattern }

    private let bytes: [UInt8]
    private var at = 4 // the first four bytes describe the whole puzzle

    init(_ bytes: [UInt8]) { self.bytes = bytes }

    /// The first step that uses the technique.
    mutating func first(_ technique: Technique) -> Step? {
        let count = u16()
        var before = board()
        for _ in 0..<count {
            at += 2 // the technique and level; the pattern already says which technique it is
            let found = pattern(), after = board()
            if let found, found.type == technique { return Step(before: before, after: after, pattern: found) }
            before = after
        }
        return nil
    }

    private mutating func u8() -> Int {
        defer { at += 1 }
        return at < bytes.count ? Int(bytes[at]) : 0
    }

    private mutating func u16() -> Int {
        let low = u8()
        return low | u8() << 8
    }

    private mutating func optional() -> Int? {
        let value = u8()
        return value == 0xFF ? nil : value
    }

    private mutating func board() -> Board {
        var board = Board(digits: [], candidates: [])
        for _ in 0..<81 {
            let value = u16(), isFilled = value & 0x8000 != 0
            board.digits.append(isFilled ? value & 15 : 0)
            board.candidates.append(isFilled ? 0 : value)
        }
        return board
    }

    private mutating func pattern() -> Pattern? {
        let type = Technique(number: u8())
        var p = Pattern(type: type ?? .nakedSingle)
        p.digit = u8()
        p.unit = optional() ?? 0
        p.box = optional() ?? 0
        p.byRow = u8() == 1
        p.pivot = optional() ?? 0
        for _ in 0..<2 { if let wing = optional() { p.wings.append(wing) } }
        p.mask = u16()
        for _ in 0..<u8() { p.cells.append(u8()) }
        for _ in 0..<u8() { p.lines.append(u8()) }
        for _ in 0..<u16() {
            let cell = optional(), unit = optional(), digit = u8(), isEnd = u8() != 0
            p.trace.append(Pattern.Link(cell: cell, unit: unit, digit: digit == 0 ? nil : digit, none: isEnd ? true : nil))
        }
        return type == nil ? nil : p
    }
}
