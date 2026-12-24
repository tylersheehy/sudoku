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
    private static let techniques = [
        "Naked single", "Hidden single", "Locked candidates", "Naked pair", "Hidden pair", "Naked triple",
        "Hidden triple", "X-Wing", "XY-Wing", "Swordfish", "Forcing chain",
    ]
    private static let nestedGuessing = 0xFE

    static func count(_ n: Int, _ word: String) -> String { "\(n) \(word)\(n == 1 ? "" : "s")" }

    /// How to find the hinted digit. Empty for a cell the player chose.
    static func hint(_ hint: Hint) -> String {
        let place = "row \(hint.cell / 9 + 1), column \(hint.cell % 9 + 1)"
        switch hint.technique {
        case 0:
            return "Naked single: \(hint.digit) is the only digit that fits in \(place)."
        case 1:
            let unit = hint.unit < 9 ? "row \(hint.unit + 1)"
                : hint.unit < 18 ? "column \(hint.unit - 8)" : "box \(hint.unit - 17)"
            return "Hidden single: in \(unit), \(hint.digit) fits only in \(place)."
        case nestedGuessing:
            return "\(hint.digit) goes in \(place). Only trial and error finds the next step here."
        case techniques.indices:
            return "\(hint.digit) goes in \(place). The hardest technique needed to find it: \(techniques[hint.technique])."
        default:
            return ""
        }
    }

    /// The result of a solved puzzle. `place` is its place in the high scores, or 0.
    static func solved(_ game: GameView, seconds: Int, place: Int, streak: Int) -> String {
        let time = Scores.time(seconds), mistakes = count(game.mistakes, "mistake")
        let score = game.level.total(for: game.score).formatted()
        if game.day > 0 {
            let days = streak > 1 ? " \(streak) days in a row."
                : streak == 1 ? " Solve tomorrow’s too to make it 2 days in a row." : ""
            return "Daily puzzle solved in \(time) with \(mistakes) and \(count(3 - game.hints, "hint")). "
                + "Score: \(score).\(days) Daily puzzles are kept apart from your high scores."
        }
        let rank = (1...10).contains(place) ? " That is #\(place) on your high scores." : ""
        return "Solved in \(time) with \(mistakes). Score: \(score).\(rank)"
    }

    static func practiceSolved(_ game: GameView, seconds: Int) -> String {
        "Practice solved in \(Scores.time(seconds)) with \(count(game.mistakes, "mistake")). "
            + "Practice rounds do not count toward your high scores."
    }

    static let gaveUp = "Solution revealed. Cells you did not fill are shown in grey. "
        + "This round is not added to your high scores."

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
