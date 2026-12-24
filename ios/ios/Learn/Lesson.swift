import Foundation

/// A lesson's words. They come from the extension: lessons.json is made by tools/make-ios-files.mjs.
struct Lesson: Decodable, Identifiable, Hashable {
    let id: String
    let group: String
    let title: String
    let what: String
    let look: String
    let prompt: String?

    var isBasics: Bool { id == "basics" }

    /// The level of puzzle that first needs the technique (TYPE_LEVEL in shared/levels.js).
    var level: Engine.Level { Technique(rawValue: id)?.level ?? .easy }
}

/// The solving techniques with a lesson, in the order the engine numbers them.
enum Technique: String, CaseIterable, Decodable {
    case nakedSingle = "naked-single", hiddenSingle = "hidden-single", pointing, claiming
    case nakedPair = "naked-pair", hiddenPair = "hidden-pair", nakedTriple = "naked-triple"
    case hiddenTriple = "hidden-triple", xWing = "x-wing", xyWing = "xy-wing", swordfish, forcing

    /// The engine's number for it.
    var number: Int { Self.allCases.firstIndex(of: self) ?? 0 }

    init?(number: Int) {
        guard Self.allCases.indices.contains(number) else { return nil }
        self = Self.allCases[number]
    }

    var isSingle: Bool { self == .nakedSingle || self == .hiddenSingle }

    var level: Engine.Level {
        switch self {
        case .nakedSingle: .easy
        case .hiddenSingle: .medium
        case .pointing, .claiming, .nakedPair, .hiddenPair: .hard
        case .nakedTriple, .hiddenTriple, .xWing: .expert
        case .xyWing, .swordfish: .evil
        case .forcing: .insane
        }
    }

    var title: String {
        switch self {
        case .nakedSingle: "Naked single"
        case .hiddenSingle: "Hidden single"
        case .pointing: "Pointing pair or triple"
        case .claiming: "Claiming pair or triple"
        case .nakedPair: "Naked pair"
        case .hiddenPair: "Hidden pair"
        case .nakedTriple: "Naked triple"
        case .hiddenTriple: "Hidden triple"
        case .xWing: "X-Wing"
        case .xyWing: "XY-Wing"
        case .swordfish: "Swordfish"
        case .forcing: "Forcing chain"
        }
    }
}

/// One small digit in one cell.
struct Candidate: Hashable {
    let cell: Int
    let digit: Int
}

/// Where a technique was found. Which parts are filled in depends on the technique.
struct Pattern: Decodable {
    struct Link: Decodable {
        var cell: Int?
        var unit: Int?
        var digit: Int?
        /// The chain ends here: this cell or unit has nothing left.
        var none: Bool?
    }

    let type: Technique
    var cells: [Int] = []
    var digit = 0
    /// 0-8 are rows, 9-17 columns and 18-26 boxes.
    var unit = 0
    var box = 0
    var byRow = false
    var pivot = 0
    var wings: [Int] = []
    /// Bit d-1 set means digit d (or line d).
    var mask = 0
    var lines: [Int] = []
    var trace: [Link] = []

    init(type: Technique) { self.type = type }

    private enum Key: CodingKey { case type, cells, digit, unit, box, byRow, pivot, wings, mask, lines, trace }

    init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: Key.self)
        type = try values.decode(Technique.self, forKey: .type)
        cells = try values.decodeIfPresent([Int].self, forKey: .cells) ?? []
        digit = try values.decodeIfPresent(Int.self, forKey: .digit) ?? 0
        unit = try values.decodeIfPresent(Int.self, forKey: .unit) ?? 0
        box = try values.decodeIfPresent(Int.self, forKey: .box) ?? 0
        byRow = try values.decodeIfPresent(Bool.self, forKey: .byRow) ?? false
        pivot = try values.decodeIfPresent(Int.self, forKey: .pivot) ?? 0
        wings = try values.decodeIfPresent([Int].self, forKey: .wings) ?? []
        mask = try values.decodeIfPresent(Int.self, forKey: .mask) ?? 0
        lines = try values.decodeIfPresent([Int].self, forKey: .lines) ?? []
        trace = try values.decodeIfPresent([Link].self, forKey: .trace) ?? []
    }
}

/// A board at the moment a technique can be used, and what the technique does.
struct LessonExample: Decodable {
    let puzzle: [Int]
    let solution: [Int]
    /// The digits filled in so far.
    let g: [Int]
    /// The candidates of each empty cell. Bit d-1 set means digit d.
    let cand: [Int]
    let pat: Pattern
    /// [cell, digit] pairs: candidates it crosses out, or the digit it places.
    let elims: [[Int]]
    let placed: [[Int]]

    var type: Technique { pat.type }
    var removed: [Candidate] { elims.map { Candidate(cell: $0[0], digit: $0[1]) } }
    /// Only the first one for a forcing chain, which proves one candidate wrong.
    var shownRemoved: [Candidate] {
        type == .forcing ? pat.cells.prefix(1).map { Candidate(cell: $0, digit: pat.digit) } : removed
    }
    var placement: Candidate? { placed.first.map { Candidate(cell: $0[0], digit: $0[1]) } }
}

/// Everything in lessons.json.
struct LessonBook: Decodable {
    let lessons: [Lesson]
    let examples: [String: LessonExample]

    static let shared: LessonBook = {
        guard let file = Bundle.main.url(forResource: "lessons", withExtension: "json"),
              let data = try? Data(contentsOf: file),
              let book = try? JSONDecoder().decode(LessonBook.self, from: data)
        else { return LessonBook(lessons: [], examples: [:]) }
        return book
    }()

    /// The basics lesson borrows a board to point at.
    func example(for lesson: Lesson) -> LessonExample? { examples[lesson.isBasics ? "naked-single" : lesson.id] }
}
