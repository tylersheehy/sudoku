import Foundation

/// Dates for the daily puzzle, and the streak of days it was solved (see shared/daily-dates.js).
/// A day is a number like 20261222 and changes at midnight UTC for everyone.
enum DailyDates {
    private static let calendar: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .gmt
        return calendar
    }()
    static func day(of date: Date) -> Int {
        RulesBridge.dayNumber(epochMs: date.timeIntervalSince1970 * 1000)
    }

    static func date(of day: Int) -> Date {
        let parts = DateComponents(year: day / 10000, month: day / 100 % 100, day: day % 100)
        return calendar.date(from: parts) ?? .distantPast
    }

    static var today: Int { day(of: .now) }

    /// 20261222 is "December 22", in the player's language.
    static func name(of day: Int) -> String {
        date(of: day).formatted(Date.FormatStyle(timeZone: .gmt).month(.wide).day())
    }

    static func level(on day: Int) -> Engine.Level {
        Engine.Level(rawValue: RulesBridge.dailyLevel(day: day)) ?? .easy
    }

    /// The seven days of the week a day is in, Monday first.
    static func week(of day: Int) -> [Int] {
        RulesBridge.weekOf(day: day)
    }

    /// "5 h 12 min"
    static func untilNext(now: Date = .now) -> String {
        RulesBridge.untilNext(nowMs: now.timeIntervalSince1970 * 1000)
    }

    static func dayBefore(_ day: Int) -> Int {
        RulesBridge.dayBefore(day)
    }
}

/// Days in a row, saved in the same shape as the extension's so the account can share it.
struct Streak: Codable, Equatable {
    var day: Int
    var count: Int
    var best: Int

    /// A streak is alive until a whole day has gone by without a solved puzzle.
    static func current(_ streak: Streak?, on day: Int) -> Int {
        guard let streak else { return 0 }
        return RulesBridge.streakCurrent(streakDay: streak.day, streakCount: streak.count, today: day)
    }

    /// The streak after solving that day's puzzle. An older puzzle finished late changes nothing.
    static func adding(_ day: Int, to streak: Streak?) -> Streak {
        let next = RulesBridge.streakAdd(streakDay: streak?.day ?? 0, streakCount: streak?.count ?? 0,
                                         streakBest: streak?.best ?? 0, day: day)
        return Streak(day: next.day, count: next.count, best: next.best)
    }
}
