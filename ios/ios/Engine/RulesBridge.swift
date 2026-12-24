import Foundation

/// Swift 6 bridge to the shared C++ `rules/` library (declared in rules/rules-api.h).
enum RulesBridge {
    struct SaveMeta: Equatable {
        let level, day, status: Int
        let startedMs, lastMoveMs: Int64
        let elapsedS, hints, mistakes, practiceTechnique: Int
        let tooManyMoves, touched: Bool
        let movesOffset, movesLength: Int
    }

    struct Challenge: Equatable {
        let clues, solution: [UInt8]
        let level, targetSeconds: Int
    }

    private static func text(initialCap: Int = 512, _ call: (UnsafeMutablePointer<UInt8>, UInt32) -> Int32) -> String {
        var cap = initialCap
        while cap <= 16_384 {
            var buf = [UInt8](repeating: 0, count: cap)
            let n = buf.withUnsafeMutableBufferPointer { ptr -> Int32 in
                guard let base = ptr.baseAddress else { return -1 }
                return call(base, UInt32(cap))
            }
            if n >= 0 { return String(decoding: buf.prefix(Int(n)), as: UTF8.self) }
            if n != -2 { return "" }
            cap *= 2
        }
        return ""
    }

    private static func withUTF8<R>(_ string: String, _ body: (UnsafePointer<UInt8>, UInt32) -> R) -> R {
        var bytes = Array(string.utf8)
        let len = UInt32(bytes.count)
        if bytes.isEmpty { bytes = [0] }
        return bytes.withUnsafeBufferPointer { body($0.baseAddress!, len) }
    }

    private static func i(_ n: Int) -> Int32 { Int32(clamping: n) }

    // MARK: - Levels, time, dates & streaks
    static func levelTotal(level: Int, points: Int) -> Int { Int(rules_level_total(i(level), i(points))) }
    static func levelMultiplierText(level: Int) -> String { text(initialCap: 32) { rules_level_multiplier_text(i(level), $0, $1) } }
    static func formatTime(seconds: Int) -> String { text(initialCap: 32) { rules_format_time(i(seconds), $0, $1) } }
    static func countWord(_ n: Int, _ word: String) -> String {
        withUTF8(word) { ptr, len in text(initialCap: 64) { rules_count_word(i(n), ptr, len, $0, $1) } }
    }
    static func dayNumber(epochMs: Double) -> Int { Int(rules_day_number(epochMs)) }
    static func dayBefore(_ day: Int) -> Int { Int(rules_day_before(i(day))) }
    static func dailyLevel(day: Int) -> Int { Int(rules_daily_level(i(day))) }
    static func weekOf(day: Int) -> [Int] {
        var out = [Int32](repeating: 0, count: 7)
        let n = out.withUnsafeMutableBufferPointer { rules_week_of(i(day), $0.baseAddress!) }
        return n == 7 ? out.map(Int.init) : []
    }
    static func msToNextDay(nowMs: Double) -> Double { rules_ms_to_next_day(nowMs) }
    static func untilNext(nowMs: Double) -> String { text(initialCap: 64) { rules_until_next(nowMs, $0, $1) } }
    static func streakCurrent(streakDay: Int, streakCount: Int, today: Int) -> Int {
        Int(rules_streak_current(i(streakDay), i(streakCount), i(today)))
    }
    static func streakAdd(streakDay: Int, streakCount: Int, streakBest: Int, day: Int) -> (day: Int, count: Int, best: Int) {
        var out = [Int32](repeating: 0, count: 3)
        out.withUnsafeMutableBufferPointer { _ = rules_streak_add(i(streakDay), i(streakCount), i(streakBest), i(day), $0.baseAddress!) }
        return (Int(out[0]), Int(out[1]), Int(out[2]))
    }

    // MARK: - Ranks & game messages
    static func rankOf(points: Int) -> (rank: Int, division: Int, into: Int, hasNext: Bool) {
        var out = [Int32](repeating: 0, count: 4)
        out.withUnsafeMutableBufferPointer { _ = rules_rank_of(i(points), $0.baseAddress!) }
        return (Int(out[0]), Int(out[1]), Int(out[2]), out[3] != 0)
    }
    static func rankName(points: Int) -> String { text(initialCap: 64) { rules_rank_name(i(points), $0, $1) } }
    static func pointsToNext(_ points: Int) -> String { text(initialCap: 128) { rules_points_to_next(i(points), $0, $1) } }
    static func placementProgress(gamesLeft: Int, losses: Int, after: Bool) -> String {
        text(initialCap: 64) { rules_placement_progress(i(gamesLeft), i(losses), after ? 1 : 0, $0, $1) }
    }
    static func placementStakes(points: Int, losses: Int) -> String {
        text(initialCap: 128) { rules_placement_stakes(i(points), i(losses), $0, $1) }
    }
    static func firstGamesText(points: Int, placementsLeft: Int, placementActive: Bool, gamesLeft: Int, losses: Int) -> String {
        text(initialCap: 256) { rules_first_games_text(i(points), i(placementsLeft), placementActive ? 1 : 0, i(gamesLeft), i(losses), $0, $1) }
    }
    static func decayText(points: Int, lost: Int, startsAtMs: Double, soon: Bool, nowMs: Double) -> String {
        text(initialCap: 256) { rules_decay_text(i(points), i(lost), startsAtMs, soon ? 1 : 0, nowMs, $0, $1) }
    }
    static func signedPoints(_ n: Int) -> String { text(initialCap: 32) { rules_signed_points(i(n), $0, $1) } }
    static func rankChangeText(won: Bool, change: Int) -> String { text(initialCap: 64) { rules_rank_change_text(won ? 1 : 0, i(change), $0, $1) } }
    static func rankNewsText(won: Bool, before: Int, after: Int, change: Int, wasPlacement: Bool, placementActive: Bool) -> String {
        text(initialCap: 128) { rules_rank_news_text(won ? 1 : 0, i(before), i(after), i(change), wasPlacement ? 1 : 0, placementActive ? 1 : 0, $0, $1) }
    }
    static func rankLossText(reason: String, oneMistake: Bool) -> String {
        withUTF8(reason) { ptr, len in text(initialCap: 128) { rules_rank_loss_text(ptr, len, oneMistake ? 1 : 0, $0, $1) } }
    }
    static func rankAfterText(points: Int, placementsLeft: Int, wasPlacement: Bool, placementActive: Bool,
                              gamesLeft: Int, losses: Int) -> String {
        text(initialCap: 256) { rules_rank_after_text(i(points), i(placementsLeft), wasPlacement ? 1 : 0, placementActive ? 1 : 0, i(gamesLeft), i(losses), $0, $1) }
    }
    static func rankStartText(level: Int) -> String { text(initialCap: 256) { rules_rank_start_text(i(level), $0, $1) } }
    static func hintText(cell: Int, digit: Int, technique: Int, unit: Int) -> String {
        text(initialCap: 256) { rules_hint_text(i(cell), i(digit), i(technique), i(unit), $0, $1) }
    }
    static func solvedText(level: Int, rawScore: Int, seconds: Int, mistakes: Int, hintsLeft: Int,
                           day: Int, place: Int, streak: Int, boldHtml: Bool = false) -> String {
        text(initialCap: 384) {
            rules_solved_text(i(level), i(rawScore), i(seconds), i(mistakes), i(hintsLeft), i(day), i(place), i(streak), boldHtml ? 1 : 0, $0, $1)
        }
    }
    static func practiceSolvedText(seconds: Int, mistakes: Int, boldHtml: Bool = false) -> String {
        text(initialCap: 256) { rules_practice_solved_text(i(seconds), i(mistakes), boldHtml ? 1 : 0, $0, $1) }
    }
    static func gaveUpText() -> String { text(initialCap: 256) { rules_gave_up_text($0, $1) } }

    // MARK: - Save inspection, sync, waves, share cards & challenges
    static func readSaveMeta(_ bytes: [UInt8]) -> SaveMeta? {
        guard !bytes.isEmpty else { return nil }
        var out = [Int64](repeating: 0, count: 12)
        let ok = bytes.withUnsafeBufferPointer { src in
            out.withUnsafeMutableBufferPointer { rules_read_save_meta(src.baseAddress!, UInt32(bytes.count), $0.baseAddress!) }
        }
        guard ok == 0 else { return nil }
        return SaveMeta(level: Int(out[0]), day: Int(out[1]), status: Int(out[2]), startedMs: out[3], lastMoveMs: out[4],
                        elapsedS: Int(out[5]), hints: Int(out[6]), mistakes: Int(out[7]), practiceTechnique: Int(out[8]),
                        tooManyMoves: out[9] & 1 != 0, touched: out[9] & 2 != 0, movesOffset: Int(out[10]), movesLength: Int(out[11]))
    }
    static func chooseSyncCopy(flags: Int, knownRev: Int, knownEditedMs: Double, localEditedMs: Double, localDay: Int,
                               cloudRev: Int, cloudEditedMs: Double, cloudDay: Int, clockOffsetMs: Double) -> Int {
        Int(rules_choose_sync_copy(Int32(clamping: flags), Int32(clamping: knownRev), knownEditedMs, localEditedMs,
                                   Int32(clamping: localDay), Int32(clamping: cloudRev), cloudEditedMs,
                                   Int32(clamping: cloudDay), clockOffsetMs))
    }
    static func completedHouses(before: [UInt8], after: [UInt8], solution: [UInt8]) -> UInt32 {
        guard before.count == 81, after.count == 81, solution.count == 81 else { return 0 }
        return rules_completed_houses(before, after, solution)
    }
    static func completedDigits(before: [UInt8], after: [UInt8], solution: [UInt8]) -> UInt32 {
        guard before.count == 81, after.count == 81, solution.count == 81 else { return 0 }
        return rules_completed_digits(before, after, solution)
    }
    static func dailyShareCard(day: Int, level: Int, seconds: Int, mistakes: Int, hintsUsed: Int, streak: Int,
                               clues: [UInt8], hinted: [UInt8]) -> String {
        guard clues.count == 81, hinted.count == 81 else { return "" }
        return text(initialCap: 256) {
            rules_daily_share_card(Int32(clamping: day), Int32(clamping: level), Int32(clamping: seconds),
                                   Int32(clamping: mistakes), Int32(clamping: hintsUsed), Int32(clamping: streak),
                                   clues, hinted, $0, $1)
        }
    }
    static func rankedShareCard(points: Int, change: Int, level: Int, seconds: Int, streak: Int,
                                won: Bool, promoted: Bool) -> String {
        text(initialCap: 256) {
            rules_ranked_share_card(Int32(clamping: points), Int32(clamping: change), Int32(clamping: level),
                                    Int32(clamping: seconds), Int32(clamping: streak), won ? 1 : 0, promoted ? 1 : 0, $0, $1)
        }
    }
    static func encodeChallenge(level: Int, clues: [UInt8], targetSeconds: Int) -> String? {
        guard clues.count == 81 else { return nil }
        let code = text(initialCap: 128) { rules_encode_challenge(Int32(clamping: level), clues, Int32(clamping: targetSeconds), $0, $1) }
        return code.isEmpty ? nil : code
    }
    static func decodeChallenge(_ code: String) -> Challenge? {
        guard !code.isEmpty else { return nil }
        var clues = [UInt8](repeating: 0, count: 81), solution = [UInt8](repeating: 0, count: 81), meta = [Int32](repeating: 0, count: 2)
        let ok = withUTF8(code) { ptr, len in
            clues.withUnsafeMutableBufferPointer { c in
                solution.withUnsafeMutableBufferPointer { s in
                    meta.withUnsafeMutableBufferPointer { rules_decode_challenge(ptr, len, c.baseAddress!, s.baseAddress!, $0.baseAddress!) }
                }
            }
        }
        guard ok == 0 else { return nil }
        return Challenge(clues: clues, solution: solution, level: Int(meta[0]), targetSeconds: Int(meta[1]))
    }
}
