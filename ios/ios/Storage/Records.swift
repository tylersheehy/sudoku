import Foundation
import Observation

/// What the player has achieved and how they like the board: scores, statistics, streak, lessons and preferences.
@Observable
final class Records {
    private(set) var scores: [ScoreEntry]
    private(set) var stats: Stats
    private(set) var streak: Streak?
    /// The lessons that are done, by name.
    private(set) var lessons: [String: Bool]
    var preferences: Preferences {
        didSet {
            store.set(SaveKeys.preferences, preferences)
            Haptics.isEnabled = preferences.haptics
        }
    }
    @ObservationIgnored let store: SaveData
    /// Called after anything an account keeps has changed.
    @ObservationIgnored var onChange: () -> Void = {}

    init(store: SaveData) {
        self.store = store
        scores = store.get(SaveKeys.scores) ?? []
        stats = store.get(SaveKeys.stats) ?? Stats()
        streak = store.get(SaveKeys.streak)
        lessons = store.get(SaveKeys.lessons) ?? [:]
        preferences = store.get(SaveKeys.preferences) ?? Preferences()
        Haptics.isEnabled = preferences.haptics
    }

    /// Reads everything again after the account's copy has arrived.
    func reload() {
        scores = store.get(SaveKeys.scores) ?? []
        stats = store.get(SaveKeys.stats) ?? Stats()
        streak = store.get(SaveKeys.streak)
        lessons = store.get(SaveKeys.lessons) ?? [:]
    }

    func finishLesson(_ id: String) {
        guard lessons[id] != true else { return }
        lessons[id] = true
        store.set(SaveKeys.lessons, lessons)
        onChange()
    }

    func finishedLessons(in all: [Lesson]) -> Int { all.filter { lessons[$0.id] == true }.count }

    func addStart(_ level: Engine.Level) {
        stats.addStart(level.key)
        store.set(SaveKeys.stats, stats)
        onChange()
    }

    /// Adds a won game to the scores and statistics. Returns its place in the scores, or 0 if it didn't make the list.
    func addWin(_ entry: ScoreEntry) -> Int {
        let result = Scores.adding(entry, to: scores)
        scores = result.scores
        stats.addWin(entry) // every win counts here, not just the top 50
        store.set(SaveKeys.scores, scores)
        store.set(SaveKeys.stats, stats)
        onChange()
        return result.place ?? 0
    }

    func addDaily(_ day: Int) {
        let updated = Streak.adding(day, to: streak)
        streak = updated
        store.set(SaveKeys.streak, updated)
        onChange()
    }
}
