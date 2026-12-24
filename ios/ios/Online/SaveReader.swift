import Foundation

/// Reads the parts of a saved game that syncing needs, without opening it in the engine, which holds the game being
/// played. The bytes are described in engine/state-format.cpp (see also background/saved-games.js).
struct SaveReader {
    private static let header = 52, smallest = 385, snapshot = 133, move = 6
    private static let statuses = ["playing", "won", "failed", "gaveup"]

    let bytes: [UInt8]
    let level: Engine.Level
    let day: Int
    let status: String
    let startedAt: Double
    let lastMoveAt: Double
    let hints: Int
    let mistakes: Int
    let practice: Technique?
    let tooManyMoves: Bool
    /// Whether the player has done anything yet.
    let isTouched: Bool
    let moves: [UInt8]
    private let played: Int

    /// Nil if the bytes aren't a saved game.
    init?(_ data: Data) {
        let b = [UInt8](data)
        func int(_ at: Int, _ width: Int) -> Int { (0..<width).reduce(0) { $0 | Int(b[at + $1]) << (8 * $1) } }
        guard b.count >= Self.smallest, b.prefix(4).elementsEqual("SDKU".utf8), b[4] == 1,
              let level = Engine.Level(rawValue: Int(b[6])), b[7] <= 3 else { return nil }
        let undoCount = int(42, 2), moveCount = int(44, 2)
        let movesAt = Self.header + 329 + undoCount * Self.snapshot
        guard b.count == movesAt + moveCount * Self.move + 4 else { return nil }
        bytes = b
        self.level = level
        day = int(8, 4)
        status = Self.statuses[Int(b[7])]
        startedAt = Double(int(20, 8) & .max)
        lastMoveAt = Double(int(28, 8) & .max)
        hints = Int(b[40])
        mistakes = int(38, 2)
        practice = b[5] & 4 != 0 ? Technique(number: Int(b[14])) : nil
        tooManyMoves = b[5] & 16 != 0
        isTouched = undoCount > 0 || b[40] < 3 || b[7] != 0
        moves = Array(b[movesAt..<(movesAt + moveCount * Self.move)])
        played = int(16, 4)
    }

    init?(_ saved: SavedGame) {
        guard let data = Data(base64Encoded: saved.state) else { return nil }
        self.init(data)
    }

    var seconds: Int {
        guard day > 0 else { return played }
        let end = status == "won" || status == "gaveup" ? lastMoveAt : Engine.nowMs
        return max(0, Int((end - startedAt) / 1000))
    }

    /// When the player last changed it. 0 for a puzzle nobody has played yet, so opening one never replaces a real game
    /// on another device.
    func editedAt(_ saved: SavedGame) -> Double {
        guard isTouched else { return 0 }
        return saved.movedAt > 0 ? saved.movedAt : lastMoveAt
    }

    /// What the app stores for a game that came from the account.
    func record(movedAt: Double) -> SavedGame {
        SavedGame(state: Data(bytes).base64EncodedString(), diff: level.key, day: day, status: status, seconds: seconds,
                  mistakes: mistakes, hints: hints, practice: practice?.rawValue ?? "", sel: -1, notesMode: false,
                  entryId: "", rank: 0, movedAt: movedAt)
    }
}

enum Hex {
    static func text(_ bytes: [UInt8]) -> String {
        let digits = Array("0123456789abcdef".utf8)
        return String(decoding: bytes.flatMap { [digits[Int($0 >> 4)], digits[Int($0 & 15)]] }, as: UTF8.self)
    }

    static func data(_ text: String) -> Data? {
        let digits = Array(text.utf8)
        guard digits.count.isMultiple(of: 2) else { return nil }
        var data = Data(capacity: digits.count / 2)
        for at in stride(from: 0, to: digits.count, by: 2) {
            guard let byte = UInt8(String(decoding: digits[at...(at + 1)], as: UTF8.self), radix: 16) else { return nil }
            data.append(byte)
        }
        return data
    }
}
