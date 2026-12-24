import Foundation
import Observation

/// One open lesson: the worked example with its stages, and the player's own try (see learn/learn.js).
@Observable
final class LessonModel {
    enum Mode: String, CaseIterable, Identifiable {
        case example = "Example", tryIt = "Try it yourself"
        var id: Self { self }
    }

    /// What the worked example shows so far.
    enum Stage: Int, CaseIterable, Identifiable {
        case board = -1, unit, pattern, result
        var id: Self { self }
        var label: String { ["Board", "Where to look", "Pattern", "Result"][rawValue + 1] }
    }

    struct Message: Equatable {
        enum Kind { case plain, good, bad }
        var text: String
        var kind = Kind.plain
    }

    let lesson: Lesson
    private let records: Records
    private(set) var example: LessonExample?
    private(set) var exampleNumber = 1
    private(set) var isMakingExample = false
    var mode = Mode.example { didSet { if mode != oldValue { startOver() } } }
    var stage = Stage.pattern
    // The player's try:
    private(set) var showsPattern = false
    private(set) var isSolved = false
    private(set) var chosenCell: Int?
    private(set) var picked: Set<Candidate> = []
    private var said: Message?
    // The basics:
    private(set) var term = LessonTerm.cell
    private(set) var seenTerms: Set<LessonTerm> = [.cell]

    init(lesson: Lesson, records: Records, book: LessonBook = .shared) {
        self.lesson = lesson
        self.records = records
        example = book.example(for: lesson)
    }

    var isSingle: Bool { example?.type.isSingle == true }

    // MARK: - What the board shows

    var marks: LessonMarks {
        guard let example else { return LessonMarks() }
        if lesson.isBasics { return term.marks(example) }
        var marks = LessonMarks(example)
        let isTrying = mode == .tryIt, isShown = !isTrying || showsPattern || isSolved
        if !isShown || (!isTrying && stage == .board) { return LessonMarks() }
        if !isTrying && stage == .unit { (marks.pattern, marks.wing, marks.digits) = ([], [], []) }
        return marks
    }

    var showsResult: Bool { !lesson.isBasics && (mode == .tryIt ? isSolved : stage == .result) }

    var message: Message {
        guard let example else { return Message(text: "This example is missing.", kind: .bad) }
        if lesson.isBasics {
            return Message(text: "**\(term.rawValue).** \(term.definition) \(term.more(example))")
        }
        if mode == .tryIt {
            if isSolved { return Message(text: "**Correct.** " + LessonText.result(example), kind: .good) }
            return said ?? Message(text: "Look at the board and work out what this technique lets you do.")
        }
        switch stage {
        case .board: return Message(text: "Watch the board.")
        case .unit, .pattern: return Message(text: LessonText.pattern(example))
        case .result: return Message(text: LessonText.pattern(example) + "\n\n" + LessonText.result(example))
        }
    }

    var prompt: String {
        if let example, example.type == .hiddenSingle {
            return "In \(LessonText.unit(example.pat.unit)), the digit \(example.pat.digit) fits in only one cell. Tap that cell."
        }
        return (lesson.prompt ?? "") + (isSingle ? "" : " Tap a cell to see its candidates.")
    }

    // MARK: - The basics

    func show(_ term: LessonTerm) {
        self.term = term
        seenTerms.insert(term)
        if seenTerms.count == LessonTerm.allCases.count { records.finishLesson(lesson.id) }
    }

    // MARK: - Trying it

    func tap(_ cell: Int) {
        guard mode == .tryIt, !isSolved, !lesson.isBasics, let example, example.g[cell] == 0 else { return }
        chosenCell = cell
        guard isSingle else { return }
        let digits = LessonText.digits(example.cand[cell]), name = "**\(LessonText.name(cell))**"
        if example.type == .hiddenSingle {
            if cell == example.pat.cells.first { return finish() }
            let unit = LessonText.unit(example.pat.unit), kind = unit.split(separator: " ")[0]
            said = Message(text: "\(name) is not the only place for \(example.pat.digit) in \(unit). "
                + "Look at which cells in that \(kind) can still take it.", kind: .bad)
        } else if digits.count == 1 {
            // Any cell with one candidate left is right, not just the example's.
            self.example = LessonExample(puzzle: example.puzzle, solution: example.solution, g: example.g, cand: example.cand,
                                         pat: example.pat, elims: example.elims, placed: [[cell, digits[0]]])
            finish()
        } else {
            said = Message(text: "\(name) still has \(digits.count) candidates. You need a cell with exactly one.", kind: .bad)
        }
    }

    func toggle(_ candidate: Candidate) {
        guard !isSolved else { return }
        if picked.remove(candidate) == nil { picked.insert(candidate) }
    }

    func check() {
        guard let example, !isSolved else { return }
        guard !picked.isEmpty else {
            said = Message(text: "Choose at least one candidate first.", kind: .bad)
            return
        }
        let valid = Set(example.removed), wrong = picked.subtracting(valid)
        if let first = wrong.min(by: { ($0.cell, $0.digit) < ($1.cell, $1.digit) }) {
            picked.subtract(wrong)
            said = Message(text: "**\(first.digit)** in **\(LessonText.name(first.cell))** is not ruled out by this pattern, "
                + "so it stays. Use “Show the pattern” if you want a nudge.", kind: .bad)
            return
        }
        let left = (example.type == .forcing ? 1 : valid.count) - picked.count
        if left > 0 {
            said = Message(text: "Right so far. There \(left == 1 ? "is 1 more" : "are \(left) more") to remove.")
        } else {
            finish()
        }
    }

    func clear() { picked = [] }

    func togglePattern() {
        showsPattern.toggle()
        said = showsPattern ? example.map { Message(text: LessonText.pattern($0)) } : nil
    }

    private func finish() {
        isSolved = true
        records.finishLesson(lesson.id)
    }

    private func startOver() {
        (showsPattern, isSolved, chosenCell, picked, said) = (false, false, nil, [], nil)
        stage = .pattern
    }

    // MARK: - Another example

    func newExample() async {
        guard !isMakingExample, let technique = Technique(rawValue: lesson.id) else { return }
        isMakingExample = true
        defer { isMakingExample = false }
        guard let made = await ExampleMaker.make(technique, not: example) else {
            said = Message(text: "No example turned up in time. Try again.", kind: .bad)
            return
        }
        example = made
        exampleNumber += 1
        startOver()
    }

    /// Steps through the worked example. Stops early if the task is cancelled.
    func play() async {
        for next in Stage.allCases {
            stage = next
            try? await Task.sleep(for: .seconds(next == .board ? 0.7 : 1.4))
            if Task.isCancelled { return }
        }
    }
}
