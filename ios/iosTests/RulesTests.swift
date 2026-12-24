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

    @Test func theWeekStartsOnMonday() {
        #expect(DailyDates.week(of: 20261224) == Array(20261221...20261227))
        #expect(DailyDates.week(of: 20261227) == Array(20261221...20261227))
        #expect(DailyDates.untilNext(now: Date(timeIntervalSince1970: 86_400 - 5 * 3600 - 60)) == "5 h 1 min")
    }

    private func player(_ points: Int, left: Int = 0, placement: RankedPlayer.Placement? = nil,
                        decay: RankedPlayer.Decay? = nil) -> RankedPlayer {
        RankedPlayer(points: points, best: points, wins: 1, losses: 0, streak: 1, placementsLeft: left, difficulty: 3,
                     targetMs: nil, loss: 0, canChoose: false, placement: placement, decay: decay)
    }

    @Test func ranksAreExplained() {
        #expect(RankText.toNext(760) == "40 points to Gold III" && RankText.toNext(799) == "1 point to Gold III")
        #expect(RankText.progress(.init(gamesLeft: 4, losses: 1)) == "game 2 of 5")
        #expect(RankText.progress(.init(gamesLeft: 1, losses: 4)) == "1 game to go")
        #expect(RankText.stakes(player(900, placement: .init(gamesLeft: 3, losses: 2))) == "One more loss moves you down a rank.")
        let day = 86_400_000.0
        let safe = player(1300, decay: .init(startsAt: 10 * day, lost: 0))
        #expect(RankText.decay(safe, soon: true, nowMs: 0).isEmpty)
        #expect(RankText.decay(safe, nowMs: 7 * day) == "Finish a ranked game within 3 days to keep your points.")
        #expect(RankText.decay(player(1250, decay: .init(startsAt: 0, lost: 20)), nowMs: day).hasSuffix("stop losing 10 a day."))
        let placed = RankedResult(gameId: 1, difficulty: 3, won: true, reason: "solved", elapsedMs: 1, mistakes: 0, before: 1100,
                                  change: 99, doubled: true, placement: true, player: player(1199), win: 15, speed: 15, clean: 5)
        #expect(RankText.news(placed) == "Placed in Emerald III" && RankText.change(placed) == "+99 points")
        #expect(RankText.parts(placed, oneMistake: true).map(\.value) == ["+20", "+15", "×2"])
    }

    @Test func scoresFromTheExtensionAreRead() throws {
        let saved = #"[{"score":499.5,"diff":"hard","seconds":61,"mistakes":0,"hints":1}]"#
        let list = try JSONDecoder().decode([ScoreEntry].self, from: Data(saved.utf8))
        #expect(list.first?.score == 500 && list.first?.hints == 1)
    }

    @Test func preferencesDefaultHapticsForOlderSaves() throws {
        let old = #"{"highlightLines":false,"highlightSame":true,"showClock":false,"pauseAway":true,"theme":"dark"}"#
        let prefs = try JSONDecoder().decode(Preferences.self, from: Data(old.utf8))
        #expect(prefs.haptics == true && !prefs.highlightLines && !prefs.showClock && prefs.theme == .dark)
    }

    @Test func shareCardsAndChallengesRoundTrip() async throws {
        let puzzle = try await Engine.makePuzzle(level: .medium)
        let code = try #require(RulesBridge.encodeChallenge(level: Engine.Level.medium.rawValue,
                                                            clues: puzzle.clues, targetSeconds: 245))
        let decoded = try #require(RulesBridge.decodeChallenge(code))
        #expect(decoded.level == Engine.Level.medium.rawValue && decoded.targetSeconds == 245)
        #expect(decoded.clues == puzzle.clues && decoded.solution == puzzle.solution)
        #expect(GameModel.extractChallengeCode(from: "sudokuforfun://challenge/\(code)?from=share") == code)
        #expect(GameModel.extractChallengeCode(from: "Try this! sudokuforfun://challenge/\(code)") == code)

        // Flip one character to verify CRC-16 tamper rejection.
        var chars = Array(code)
        chars[chars.count / 2] = chars[chars.count / 2] == "A" ? "B" : "A"
        #expect(RulesBridge.decodeChallenge(String(chars)) == nil)
        #expect(RulesBridge.decodeChallenge("") == nil)

        var hinted = [UInt8](repeating: 0, count: 81)
        if let open = puzzle.clues.firstIndex(of: 0) { hinted[open] = 1 }
        let daily = RulesBridge.dailyShareCard(day: 20261224, level: Engine.Level.hard.rawValue, seconds: 185,
                                               mistakes: 0, hintsUsed: 1, streak: 4,
                                               clues: puzzle.clues, hinted: hinted)
        #expect(daily.contains("Daily 2026-12-24 (Hard)") && daily.contains("03:05"))
        #expect(daily.contains("No mistakes") && daily.contains("1 hint") && daily.contains("4-day streak"))

        let ranked = RulesBridge.rankedShareCard(points: 760, change: 25, level: Engine.Level.hard.rawValue,
                                                 seconds: 130, streak: 3, won: true, promoted: true)
        #expect(ranked.contains("Gold II (+25 pts)") && ranked.contains("Promoted!"))
        #expect(ranked.contains("Won Hard in 02:10") && ranked.contains("3 win streak") && ranked.contains("60/100"))
    }

    @Test func theAppOpensChallengeLinks() {
        let types = Bundle.main.object(forInfoDictionaryKey: "CFBundleURLTypes") as? [[String: Any]] ?? []
        let schemes = types.flatMap { $0["CFBundleURLSchemes"] as? [String] ?? [] }
        #expect(schemes.contains(GameModel.challengeScheme))
    }

    @Test func completedHousesAndDigitsAreDetected() async throws {
        let puzzle = try await Engine.makePuzzle(level: .easy)
        var before = puzzle.solution
        let after = puzzle.solution
        before[0] = 0
        let houses = RulesBridge.completedHouses(before: before, after: after, solution: puzzle.solution)
        let digits = RulesBridge.completedDigits(before: before, after: after, solution: puzzle.solution)
        #expect(houses == UInt32((1 << 0) | (1 << 9) | (1 << 18)))
        #expect(digits == UInt32(1 << (Int(after[0]) - 1)))
    }
}
