import Foundation

/// One line in the high scores, in the extension's shape (see game/game-scores.js).
struct ScoreEntry: Codable, Equatable, Identifiable {
    var id: String
    var score: Int
    var diff: String
    var seconds: Int
    var mistakes: Int
    var hints: Int
    var date: String
}

extension ScoreEntry {
    /// Scores from the extension may leave out a detail or have a fraction. Losing the whole list over that would be worse.
    init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        func number(_ key: CodingKeys) throws -> Int {
            Int((try values.decodeIfPresent(Double.self, forKey: key) ?? 0).rounded())
        }
        diff = try values.decode(String.self, forKey: .diff)
        score = try number(.score)
        seconds = try number(.seconds)
        mistakes = try number(.mistakes)
        hints = try number(.hints)
        date = try values.decodeIfPresent(String.self, forKey: .date) ?? ""
        id = try values.decodeIfPresent(String.self, forKey: .id) ?? "\(date)-\(score)-\(seconds)"
    }
}

enum Scores {
    static let kept = 50
    /// Dates are saved the way JavaScript writes them: 2026-12-24T09:30:00.000Z.
    static let dateStyle = Date.ISO8601FormatStyle(includingFractionalSeconds: true)

    /// The best scores first; a tie goes to the faster game. Returns the new list and the entry's place in it,
    /// or nil if it didn't make the list.
    static func adding(_ entry: ScoreEntry, to scores: [ScoreEntry]) -> (scores: [ScoreEntry], place: Int?) {
        let sorted = (scores + [entry]).sorted { ($1.score, $0.seconds) < ($0.score, $1.seconds) }
        let list = Array(sorted.prefix(kept))
        return (list, list.firstIndex { $0.id == entry.id }.map { $0 + 1 })
    }

    /// 75 is "01:15" and 3725 is "1:02:05".
    static func time(_ seconds: Int) -> String {
        func two(_ n: Int) -> String { n < 10 ? "0\(n)" : "\(n)" }
        let hours = seconds / 3600
        return (hours > 0 ? "\(hours):" : "") + two(seconds % 3600 / 60) + ":" + two(seconds % 60)
    }
}

/// Games started and won per level, in the extension's shape (see shared/scores.js). Times are in seconds.
struct Stats: Codable, Equatable {
    struct Level: Codable, Equatable {
        var started = 0, solved = 0, perfect = 0, best = 0, fastest = 0, totalTime = 0

        init(started: Int = 0, solved: Int = 0, perfect: Int = 0, best: Int = 0, fastest: Int = 0, totalTime: Int = 0) {
            (self.started, self.solved, self.perfect) = (started, solved, perfect)
            (self.best, self.fastest, self.totalTime) = (best, fastest, totalTime)
        }

        /// As with scores: a missing number counts as none.
        init(from decoder: Decoder) throws {
            let values = try decoder.container(keyedBy: CodingKeys.self)
            func number(_ key: CodingKeys) throws -> Int {
                Int((try values.decodeIfPresent(Double.self, forKey: key) ?? 0).rounded())
            }
            (started, solved, perfect) = (try number(.started), try number(.solved), try number(.perfect))
            (best, fastest, totalTime) = (try number(.best), try number(.fastest), try number(.totalTime))
        }
    }

    var v = 2
    var levels: [String: Level] = [:]

    mutating func addStart(_ level: String) {
        levels[level, default: Level()].started += 1
    }

    mutating func addWin(_ entry: ScoreEntry) {
        var level = levels[entry.diff] ?? Level()
        level.solved += 1
        if entry.mistakes == 0 { level.perfect += 1 }
        level.best = max(level.best, entry.score)
        level.fastest = level.fastest == 0 ? entry.seconds : min(level.fastest, entry.seconds)
        level.totalTime += entry.seconds
        levels[entry.diff] = level
    }

    /// Totals over the given levels, with the win rate and average time worked out.
    struct Summary: Equatable {
        var started = 0, solved = 0, perfect = 0, best = 0, fastest = 0, totalTime = 0
        var winRate: Double { started > 0 ? Double(solved) / Double(started) : 0 }
        var average: Int { solved > 0 ? Int((Double(totalTime) / Double(solved)).rounded()) : 0 }
    }

    /// Started is never shown below won: older wins in the extension were never counted as starts.
    func summary(_ chosen: [Engine.Level] = Engine.Level.allCases) -> Summary {
        chosen.compactMap { levels[$0.key] }.reduce(into: Summary()) { sum, level in
            sum.started += max(level.started, level.solved)
            sum.solved += level.solved
            sum.perfect += level.perfect
            sum.best = max(sum.best, level.best)
            if level.fastest > 0 { sum.fastest = sum.fastest > 0 ? min(sum.fastest, level.fastest) : level.fastest }
            sum.totalTime += level.totalTime
        }
    }
}
