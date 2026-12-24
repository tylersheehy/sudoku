import Foundation

/// The names everything is saved under: the same as SAVE_KEYS in the extension's shared/save-data.js.
enum SaveKeys {
    static let game = "sudoku.game.v2"
    static let scores = "pencilmark.scores.v1"
    static let stats = "pencilmark.stats.v1"
    static let streak = "sudoku.daily-streak.v1"
    static let lessons = "sudoku.learn.v1"
    static let preferences = "sudoku.preferences.v1"
    // Only used after signing in. The session token itself is in the Keychain.
    static let account = "sudoku.account.v1"
    static let sync = "sudoku.sync.v1"
    static let results = "sudoku.results.v1"
    static let ranked = "sudoku.ranked.v1"
    static let rankedResult = "sudoku.ranked-result.v1"
    static let rank = "sudoku.rank.v1"
    static let beforeSignIn = "sudoku.before-sign-in.v1"

    /// The latest daily puzzle of a level.
    static func daily(_ level: Engine.Level) -> String { "sudoku.daily.v1." + level.key }
}

/// Saves values on this iPhone as JSON, in the extension's shapes, so an account can later share them.
struct SaveData {
    var defaults = UserDefaults.standard

    func get<Value: Decodable>(_ key: String, as type: Value.Type = Value.self) -> Value? {
        defaults.data(forKey: key).flatMap { try? JSONDecoder().decode(type, from: $0) }
    }

    func set(_ key: String, _ value: some Encodable) {
        guard let data = try? JSONEncoder().encode(value) else { return }
        defaults.set(data, forKey: key)
    }

    func remove(_ key: String) { defaults.removeObject(forKey: key) }
}

/// Which ranked game is on the board, and when it started on this phone's clock.
struct RankedGame: Codable, Equatable {
    var id: Int
    var startedAt: Double
}

/// A saved game (see saveRecord() in game/game-rules.js). `state` is the engine's own save, as base64;
/// the rest describes the game for screens that don't open it.
struct SavedGame: Codable, Equatable {
    var state: String
    var diff: String
    var day: Int
    var status: String
    var seconds: Int
    var mistakes: Int
    var hints: Int
    var practice = ""
    /// The selected cell, or -1.
    var sel: Int
    var notesMode: Bool
    /// The game's line in the high scores, and its place there when it was won.
    var entryId: String
    var rank: Int
    /// When the player last did something, in milliseconds since 1970.
    var movedAt: Double
    var game: RankedGame?

    var level: Engine.Level { Engine.Level(key: diff) ?? .easy }

    /// A game stopped at three mistakes can still be carried on.
    var isUnfinished: Bool { status == "playing" || status == "failed" }
}

/// How the board looks and behaves (see shared/preferences.js), and the theme.
struct Preferences: Codable, Equatable {
    enum Theme: String, Codable, CaseIterable, Identifiable {
        case system, paper, dark
        var id: Self { self }
    }

    var highlightLines = true
    var highlightSame = true
    var showClock = true
    var pauseAway = true
    var haptics = true
    var theme = Theme.system

    enum CodingKeys: String, CodingKey {
        case highlightLines, highlightSame, showClock, pauseAway, haptics, theme
    }

    init(highlightLines: Bool = true, highlightSame: Bool = true, showClock: Bool = true,
         pauseAway: Bool = true, haptics: Bool = true, theme: Theme = .system) {
        self.highlightLines = highlightLines
        self.highlightSame = highlightSame
        self.showClock = showClock
        self.pauseAway = pauseAway
        self.haptics = haptics
        self.theme = theme
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        highlightLines = try c.decodeIfPresent(Bool.self, forKey: .highlightLines) ?? true
        highlightSame = try c.decodeIfPresent(Bool.self, forKey: .highlightSame) ?? true
        showClock = try c.decodeIfPresent(Bool.self, forKey: .showClock) ?? true
        pauseAway = try c.decodeIfPresent(Bool.self, forKey: .pauseAway) ?? true
        haptics = try c.decodeIfPresent(Bool.self, forKey: .haptics) ?? true
        theme = try c.decodeIfPresent(Theme.self, forKey: .theme) ?? .system
    }
}
