import Foundation
import Observation

/// What the player has achieved and how they like the board: scores, statistics, streak and preferences.
@Observable
final class Records {
    private(set) var scores: [ScoreEntry]
    private(set) var stats: Stats
    private(set) var streak: Streak?
    var preferences: Preferences {
        didSet { store.set(SaveKeys.preferences, preferences) }
    }
    @ObservationIgnored let store: SaveData

    init(store: SaveData) {
        self.store = store
        scores = store.get(SaveKeys.scores) ?? []
        stats = store.get(SaveKeys.stats) ?? Stats()
        streak = store.get(SaveKeys.streak)
        preferences = store.get(SaveKeys.preferences) ?? Preferences()
    }

    func addStart(_ level: Engine.Level) {
        stats.addStart(level.key)
        store.set(SaveKeys.stats, stats)
    }

    /// Adds a won game to the scores and statistics. Returns its place in the scores, or 0 if it didn't make the list.
    func addWin(_ entry: ScoreEntry) -> Int {
        let result = Scores.adding(entry, to: scores)
        scores = result.scores
        stats.addWin(entry) // every win counts here, not just the top 50
        store.set(SaveKeys.scores, scores)
        store.set(SaveKeys.stats, stats)
        return result.place ?? 0
    }

    func addDaily(_ day: Int) {
        let updated = Streak.adding(day, to: streak)
        streak = updated
        store.set(SaveKeys.streak, updated)
    }
}
