import Foundation
import Testing
@testable import ios

/// Checks the rules ported from the extension: dates, streaks, scores, statistics and ranks.
@MainActor
struct RulesTests {
    @Test func theDailyGetsHarderThroughTheWeek() {
        // 21 December 2026 is a Monday.
        #expect((20261221...20261227).map(DailyDates.level(on:)) == [.easy, .easy, .medium, .medium, .hard, .expert, .evil])
        #expect(DailyDates.dayBefore(20270101) == 20261231)
        #expect(DailyDates.dayBefore(20280301) == 20280229)
        // One second before midnight UTC, and midnight.
        #expect(DailyDates.day(of: Date(timeIntervalSince1970: 1_798_761_599)) == 20261231)
        #expect(DailyDates.day(of: Date(timeIntervalSince1970: 1_798_761_600)) == 20270101)
    }

    @Test func aStreakNeedsEveryDay() {
        let first = Streak.adding(20261231, to: nil)
        #expect(first == Streak(day: 20261231, count: 1, best: 1))
        let second = Streak.adding(20270101, to: first)
        #expect(second == Streak(day: 20270101, count: 2, best: 2))
        #expect(Streak.adding(20270101, to: second) == second)
        #expect(Streak.current(second, on: 20270102) == 2)
        #expect(Streak.current(second, on: 20270103) == 0)
        #expect(Streak.adding(20270103, to: second) == Streak(day: 20270103, count: 1, best: 2))
    }

    private func entry(_ id: String, _ score: Int, _ seconds: Int, mistakes: Int = 0) -> ScoreEntry {
        ScoreEntry(id: id, score: score, diff: "hard", seconds: seconds, mistakes: mistakes, hints: 0, date: "")
    }

    @Test func scoresAreOrderedAndLimited() {
        var list = Scores.adding(entry("a", 500, 90), to: []).scores
        #expect(Scores.adding(entry("b", 500, 80), to: list).place == 1)
        #expect(Scores.adding(entry("c", 500, 95), to: list).place == 2)
        for i in 0..<49 { list = Scores.adding(entry("x\(i)", 1000 + i, 60), to: list).scores }
        let missed = Scores.adding(entry("low", 1, 60), to: list)
        #expect(missed.place == nil && missed.scores.count == Scores.kept)
        #expect(Scores.time(75) == "01:15" && Scores.time(3725) == "1:02:05")
        #expect(Engine.Level.medium.total(for: 333) == 500)
    }

    @Test func statisticsCountStartsAndWins() throws {
        var stats = Stats()
        stats.addStart("hard")
        stats.addWin(entry("a", 300, 90, mistakes: 1))
        stats.addWin(entry("b", 200, 60))
        #expect(stats.levels["hard"] == Stats.Level(started: 1, solved: 2, perfect: 1, best: 300, fastest: 60, totalTime: 150))
        // A save written by the extension.
        let saved = #"{"v":2,"levels":{"hard":{"started":1,"solved":2,"perfect":1,"best":300,"fastest":60,"totalTime":150}}}"#
        #expect(try JSONDecoder().decode(Stats.self, from: Data(saved.utf8)) == stats)
    }

    @Test func ranksMatchTheExtension() {
        #expect(Rank(points: 0).name == "Bronze I")
        #expect(Rank(points: 760).name == "Gold II" && Rank(points: 760).into == 60 && Rank(points: 760).next == "Gold III")
        #expect(Rank(points: 1199).name == "Emerald III" && Rank(points: 1200).name == "Diamond I")
        #expect(Rank(points: 2640).name == "Legend III" && Rank(points: 2640).into == 100 && Rank(points: 2640).next == nil)
    }

    @Test func hintsAreExplained() {
        #expect(GameText.hint(Hint(cell: 10, digit: 4, technique: 0, unit: 255))
            == "Naked single: 4 is the only digit that fits in row 2, column 2.")
        #expect(GameText.hint(Hint(cell: 80, digit: 7, technique: 1, unit: 26))
            == "Hidden single: in box 9, 7 fits only in row 9, column 9.")
        #expect(GameText.hint(Hint(cell: 0, digit: 1, technique: 7, unit: 255)).hasSuffix("X-Wing."))
        #expect(GameText.hint(Hint(cell: 0, digit: 1, technique: 255, unit: 255)).isEmpty)
    }
}
