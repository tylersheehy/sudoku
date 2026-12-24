import Foundation

/// Reads the parts of a saved game that syncing needs, without opening it in the engine, which holds the game being
/// played. The bytes are described in engine/state-format.cpp (see also background/saved-games.js).
struct SaveReader {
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
        guard let meta = RulesBridge.readSaveMeta(b),
              let level = Engine.Level(rawValue: meta.level),
              (0..<Self.statuses.count).contains(meta.status),
              meta.movesOffset >= 0, meta.movesLength >= 0,
              meta.movesOffset + meta.movesLength <= b.count else { return nil }
        bytes = b
        self.level = level
        day = meta.day
        status = Self.statuses[meta.status]
        startedAt = Double(meta.startedMs & .max)
        lastMoveAt = Double(meta.lastMoveMs & .max)
        hints = meta.hints
        mistakes = meta.mistakes
        practice = meta.practiceTechnique >= 0 ? Technique(number: meta.practiceTechnique) : nil
        tooManyMoves = meta.tooManyMoves
        isTouched = meta.touched
        moves = Array(b[meta.movesOffset..<(meta.movesOffset + meta.movesLength)])
        played = meta.elapsedS
    }

    /// The 81 clues unpacked from offset 52 (4 bits per cell, low nibble first).
    var clues: [UInt8] {
        (0..<81).map { i in
            let byte = bytes[52 + i / 2]
            return i.isMultiple(of: 2) ? (byte & 0x0F) : (byte >> 4)
        }
    }

    /// The 81 hint flags unpacked from offset 267 (1 bit per cell, low bit first).
    var hinted: [UInt8] {
        (0..<81).map { i in (bytes[267 + i / 8] >> (i & 7)) & 1 }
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
