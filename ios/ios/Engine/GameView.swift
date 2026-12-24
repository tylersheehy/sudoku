import Foundation

/// The game as returned by `game_view`: a 52-byte header, seven 81-byte grids, then 81 two-byte note masks.
struct GameView {
    static let size = 52 + 81 * 7 + 81 * 2

    enum Status: UInt8 {
        case playing, won, failed, gaveUp
    }

    let level: Engine.Level
    let status: Status
    let unlimited: Bool
    /// The first wrong digit ends the game, as in ranked.
    let oneMistake: Bool
    /// The technique this practice game needs, if it is one.
    let practice: Technique?
    /// The technique asked for, when no puzzle that needs it turned up and this is a regular game.
    let missed: Technique?
    /// The day of a daily puzzle, such as 20261224, or 0.
    let day: Int
    /// Milliseconds since 1970.
    let startedAt: Double
    let lastMoveAt: Double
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
        oneMistake = b[5] & 32 != 0
        practice = b[5] & 4 != 0 ? Technique(number: Int(b[14])) : nil
        missed = b[5] & 8 != 0 ? Technique(number: Int(b[14])) : nil
        day = int(8, 4)
        startedAt = Double(int(20, 8))
        lastMoveAt = Double(int(28, 8))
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
