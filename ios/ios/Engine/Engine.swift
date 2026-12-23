import Foundation

/// The Swift side of the shared C++ engine (declared in EngineAPI.h).
/// The engine plays one game at a time, so every game call goes through the main actor.
enum Engine {
    /// The difficulty levels, numbered the way the engine numbers them (see shared/levels.js).
    enum Level: Int, CaseIterable, Identifiable {
        case easy, medium, hard, expert, evil, insane

        var id: Int { rawValue }

        var label: String {
            switch self {
            case .easy: "Easy"
            case .medium: "Medium"
            case .hard: "Hard"
            case .expert: "Expert"
            case .evil: "Evil"
            case .insane: "Insane"
            }
        }
    }

    /// Moves the player can make; the numbers match `enum class Action` in engine/sudoku.hpp.
    enum Action: Int32 {
        case enter = 1, note, erase, undo, hint, keepPlaying, giveUp, tick
    }

    struct Puzzle: Sendable {
        let clues: [UInt8]
        let solution: [UInt8]
    }

    struct EngineError: Error {
        let code: Int32
    }

    /// Makes a new random puzzle. This can take a moment, so it runs off the main actor;
    /// it doesn't touch the game in progress.
    nonisolated static func makePuzzle(level: Level) async throws -> Puzzle {
        try await Task.detached(priority: .userInitiated) {
            var clues = [UInt8](repeating: 0, count: 81)
            var solution = [UInt8](repeating: 0, count: 81)
            var meta = [UInt8](repeating: 0, count: 8)
            let result = generate_puzzle(UInt32.random(in: .min ... .max), UInt32.random(in: .min ... .max),
                                         Int32(level.rawValue), -1, 4096, &clues, &solution, &meta)
            guard result >= 0 else { throw EngineError(code: result) }
            return Puzzle(clues: clues, solution: solution)
        }.value
    }

    /// The daily puzzle for a day (YYYYMMDD). Every player, on any platform, gets the same one.
    nonisolated static func makeDailyPuzzle(day: UInt32, level: Level) async throws -> Puzzle {
        try await Task.detached(priority: .userInitiated) {
            var clues = [UInt8](repeating: 0, count: 81)
            var solution = [UInt8](repeating: 0, count: 81)
            let result = generate_daily(day, Int32(level.rawValue), &clues, &solution)
            guard result >= 0 else { throw EngineError(code: result) }
            return Puzzle(clues: clues, solution: solution)
        }.value
    }

    static var nowMs: Double { (Date().timeIntervalSince1970 * 1000).rounded(.down) }

    /// Starts a new (non-daily) game with the given puzzle.
    static func newGame(_ puzzle: Puzzle, level: Level) -> Bool {
        game_new(puzzle.clues, puzzle.solution, Int32(level.rawValue), 0, -1, 0, nowMs) >= 0
    }

    /// Applies a move. Returns false if it wasn't allowed (the game is then unchanged).
    @discardableResult
    static func apply(_ action: Action, cell: Int = -1, value: Int = 0) -> Bool {
        game_action(action.rawValue, Int32(cell), Int32(value), nowMs) >= 0
    }

    /// Everything the screen needs about the current game, or nil if there is no game.
    static func view() -> GameView? {
        var bytes = [UInt8](repeating: 0, count: GameView.size)
        let count = game_view(&bytes, UInt32(bytes.count))
        guard count == GameView.size else { return nil }
        return GameView(bytes)
    }

    /// The saved game, to keep between launches.
    static func exportState() -> Data? {
        var bytes = [UInt8](repeating: 0, count: 32768)
        let count = export_state(&bytes, UInt32(bytes.count))
        guard count > 0 else { return nil }
        return Data(bytes.prefix(Int(count)))
    }

    static func importState(_ data: Data) -> Bool {
        let bytes = [UInt8](data)
        return import_state(bytes, UInt32(bytes.count)) >= 0
    }
}

/// The game as returned by `game_view`: a 52-byte header, seven 81-byte grids, then 81 two-byte note masks.
struct GameView {
    static let size = 52 + 81 * 7 + 81 * 2

    enum Status: UInt8 {
        case playing, won, failed, gaveUp
    }

    let level: Engine.Level
    let status: Status
    let unlimited: Bool
    let elapsedSeconds: Int
    let score: Int
    let mistakes: Int
    let hints: Int
    let undoCount: Int
    let clues: [UInt8]
    let solution: [UInt8]
    let values: [UInt8]
    let hinted: [UInt8]
    let revealed: [UInt8]
    /// Bit d-1 set means the note d is shown.
    let notes: [UInt16]

    init(_ b: [UInt8]) {
        func int(_ at: Int, _ width: Int) -> Int {
            (0..<width).reduce(0) { $0 | Int(b[at + $1]) << (8 * $1) }
        }
        func grid(_ index: Int) -> [UInt8] { Array(b[(52 + 81 * index)..<(52 + 81 * (index + 1))]) }

        unlimited = b[5] & 2 != 0
        level = Engine.Level(rawValue: Int(b[6])) ?? .easy
        status = Status(rawValue: b[7]) ?? .playing
        elapsedSeconds = int(16, 4)
        score = int(36, 2)
        mistakes = int(38, 2)
        hints = Int(b[40])
        undoCount = int(42, 2)
        clues = grid(0)
        solution = grid(1)
        values = grid(2)
        hinted = grid(3)
        revealed = grid(4)
        let notesAt = 52 + 81 * 7
        notes = (0..<81).map { UInt16(int(notesAt + 2 * $0, 2)) }
    }

    /// Clues and correct digits can't be changed.
    func isLocked(_ cell: Int) -> Bool {
        clues[cell] != 0 || (values[cell] != 0 && values[cell] == solution[cell])
    }

    func isWrong(_ cell: Int) -> Bool {
        values[cell] != 0 && values[cell] != solution[cell]
    }

    /// How many of a digit are correctly placed, so the number pad can hide finished digits.
    func placedCount(of digit: Int) -> Int {
        (0..<81).filter { Int(values[$0]) == digit && values[$0] == solution[$0] }.count
    }
}
