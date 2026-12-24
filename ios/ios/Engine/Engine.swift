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
        /// False if a technique was asked for but no puzzle that needs it turned up in time.
        var needsTechnique = true
    }

    struct EngineError: Error {
        let code: Int32
    }

    /// Makes a new random puzzle. This can take a moment, so it runs off the main actor;
    /// it doesn't touch the game in progress.
    nonisolated static func makePuzzle(level: Level, technique: Technique? = nil) async throws -> Puzzle {
        let number = await Int32(technique?.number ?? -1)
        return try await Task.detached(priority: .userInitiated) {
            var clues = [UInt8](repeating: 0, count: 81)
            var solution = [UInt8](repeating: 0, count: 81)
            var meta = [UInt8](repeating: 0, count: 8)
            let result = generate_puzzle(UInt32.random(in: .min ... .max), UInt32.random(in: .min ... .max),
                                         Int32(level.rawValue), number, 4096, &clues, &solution, &meta)
            guard result >= 0 else { throw EngineError(code: result) }
            return Puzzle(clues: clues, solution: solution, needsTechnique: result == 1)
        }.value
    }

    /// How a puzzle is solved, step by step, as bytes for StepReader.
    static func steps(_ clues: [UInt8]) -> [UInt8]? {
        var bytes = [UInt8](repeating: 0, count: 262_144)
        let count = rate_steps(clues, &bytes, UInt32(bytes.count))
        return count > 0 ? Array(bytes.prefix(Int(count))) : nil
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

    /// The game flags, as in engine/sudoku.hpp.
    private static let dailyFlag: UInt32 = 1, practiceFlag: UInt32 = 4, missedFlag: UInt32 = 8, oneMistakeFlag: UInt32 = 32

    /// Starts a game with the given puzzle. `day` makes it that day's daily puzzle, and `startedAt` is when its clock
    /// started. `practice` is the technique a practice game is for. With `oneMistake`, the first wrong digit ends it; the engine allows that only together with a day.
    static func newGame(_ puzzle: Puzzle, level: Level, day: Int = 0, practice: Technique? = nil,
                        oneMistake: Bool = false, startedAt: Double = nowMs) -> Bool {
        var flags = (day > 0 ? dailyFlag : 0) | (oneMistake ? oneMistakeFlag : 0)
        if practice != nil { flags |= puzzle.needsTechnique ? practiceFlag : missedFlag }
        return game_new(puzzle.clues, puzzle.solution, Int32(level.rawValue), UInt32(day), Int32(practice?.number ?? -1), flags, startedAt) >= 0
    }

    /// Applies a move. Returns false if it wasn't allowed (the game is then unchanged).
    @discardableResult
    static func apply(_ action: Action, cell: Int = -1, value: Int = 0) -> Bool {
        game_action(action.rawValue, Int32(cell), Int32(value), nowMs) >= 0
    }

    /// What a hint would fill in: the selected cell, or the easiest next one when `cell` is -1.
    static func hint(cell: Int = -1) -> Hint? {
        var bytes = [UInt8](repeating: 0, count: 4)
        guard get_hint(Int32(cell), &bytes) == 0 else { return nil }
        return Hint(cell: Int(bytes[0]), digit: Int(bytes[1]), technique: Int(bytes[2]), unit: Int(bytes[3]))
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
