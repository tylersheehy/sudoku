import Foundation

/// A rank worked out from points (see shared/ranks.js). 100 points make a division, three divisions a rank.
/// The points themselves always come from the server.
struct Rank: Equatable {
    static let names = ["Bronze", "Silver", "Gold", "Emerald", "Diamond", "Master", "Grandmaster", "Legend"]
    private static let divisions = ["I", "II", "III"]
    private static let last = names.count * divisions.count - 1

    /// 0 is Bronze and 7 is Legend.
    let rank: Int
    /// 0 to 2, for division I to III.
    let division: Int
    /// Points into the division. The top division has no limit, so its bar stays full.
    let into: Int
    /// The division above, or nil at the top.
    let next: String?

    init(points: Int) {
        let step = min(Self.last, max(0, points / 100))
        rank = step / 3
        division = step % 3
        into = min(100, points - step * 100)
        next = step < Self.last ? Self.label(step + 1) : nil
    }

    var name: String { Self.label(rank * 3 + division) }

    private static func label(_ step: Int) -> String { "\(names[step / 3]) \(divisions[step % 3])" }
}
