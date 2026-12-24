import Foundation

/// What a hint fills in, and the technique that finds it.
struct Hint {
    let cell: Int
    let digit: Int
    let technique: Int
    /// The row (0-8), column (9-17) or box (18-26) of a hidden single.
    let unit: Int
}

/// The messages shown during and after a game, in the extension's words (see game/game-rules.js and game-screen.js).
enum GameText {
    static func count(_ n: Int, _ word: String) -> String { RulesBridge.countWord(n, word) }

    /// How to find the hinted digit. Empty for a cell the player chose.
    static func hint(_ hint: Hint) -> String {
        RulesBridge.hintText(cell: hint.cell, digit: hint.digit, technique: hint.technique, unit: hint.unit)
    }

    /// The result of a solved puzzle. `place` is its place in the high scores, or 0.
    static func solved(_ game: GameView, seconds: Int, place: Int, streak: Int) -> String {
        RulesBridge.solvedText(level: game.level.rawValue, rawScore: game.score, seconds: seconds,
                               mistakes: game.mistakes, hintsLeft: game.hints, day: game.day,
                               place: place, streak: streak)
    }

    static func practiceSolved(_ game: GameView, seconds: Int) -> String {
        RulesBridge.practiceSolvedText(seconds: seconds, mistakes: game.mistakes)
    }

    static var gaveUp: String { RulesBridge.gaveUpText() }

    /// "Hard ×2 · 08:41 · 1 mistake · 0 hints · Nov 11"
    static func details(of entry: ScoreEntry) -> String {
        guard let level = Engine.Level(key: entry.diff) else { return "" }
        var parts = ["\(level.label) \(level.multiplierText)", Scores.time(entry.seconds),
                     count(entry.mistakes, "mistake"), count(entry.hints, "hint")]
        if let date = try? Date(entry.date, strategy: Scores.dateStyle) {
            parts.append(date.formatted(.dateTime.month(.abbreviated).day()))
        }
        return parts.joined(separator: " · ")
    }
}
