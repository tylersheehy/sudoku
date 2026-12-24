import Foundation

/// Dates for the daily puzzle, and the streak of days it was solved (see shared/daily-dates.js).
/// A day is a number like 20261222 and changes at midnight UTC for everyone.
enum DailyDates {
    private static let calendar: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .gmt
        return calendar
    }()
    /// The day's puzzle gets harder through the week. Sunday first, like Calendar's weekday numbers.
    private static let weekLevels: [Engine.Level] = [.evil, .easy, .easy, .medium, .medium, .hard, .expert]

    static func day(of date: Date) -> Int {
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return (parts.year ?? 0) * 10000 + (parts.month ?? 0) * 100 + (parts.day ?? 0)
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
        weekLevels[calendar.component(.weekday, from: date(of: day)) - 1]
    }

    /// The seven days of the week a day is in, Monday first.
    static func week(of day: Int) -> [Int] {
        let weekday = calendar.component(.weekday, from: date(of: day)) // Sunday is 1
        let monday = date(of: day).addingTimeInterval(-86_400 * Double((weekday + 5) % 7))
        return (0..<7).map { self.day(of: monday.addingTimeInterval(86_400 * Double($0))) }
    }

    /// "5 h 12 min"
    static func untilNext(now: Date = .now) -> String {
        let left = 86_400 - now.timeIntervalSince1970.truncatingRemainder(dividingBy: 86_400)
        let minutes = Int((left / 60).rounded(.up))
        return (minutes >= 60 ? "\(minutes / 60) h " : "") + "\(minutes % 60) min"
    }

    static func dayBefore(_ day: Int) -> Int {
        self.day(of: date(of: day).addingTimeInterval(-86_400))
    }
}

/// Days in a row, saved in the same shape as the extension's so the account can share it.
struct Streak: Codable, Equatable {
    var day: Int
    var count: Int
    var best: Int

    /// A streak is alive until a whole day has gone by without a solved puzzle.
    static func current(_ streak: Streak?, on day: Int) -> Int {
        guard let streak, streak.day == day || streak.day == DailyDates.dayBefore(day) else { return 0 }
        return streak.count
    }

    /// The streak after solving that day's puzzle. An older puzzle finished late changes nothing.
    static func adding(_ day: Int, to streak: Streak?) -> Streak {
        if let streak, streak.day >= day { return streak }
        let count = current(streak, on: day) + 1
        return Streak(day: day, count: count, best: max(streak?.best ?? 0, count))
    }
}
