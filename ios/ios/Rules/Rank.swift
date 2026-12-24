import Foundation

/// A rank worked out from points (see shared/ranks.js). 100 points make a division, three divisions a rank.
/// The points themselves always come from the server.
struct Rank: Equatable {
    static let names = ["Bronze", "Silver", "Gold", "Emerald", "Diamond", "Master", "Grandmaster", "Legend"]

    /// 0 is Bronze and 7 is Legend.
    let rank: Int
    /// 0 to 2, for division I to III.
    let division: Int
    /// Points into the division. The top division has no limit, so its bar stays full.
    let into: Int
    /// The division above, or nil at the top.
    let next: String?

    init(points: Int) {
        let info = RulesBridge.rankOf(points: points)
        rank = info.rank
        division = info.division
        into = info.into
        next = info.hasNext ? RulesBridge.rankName(points: (info.rank * 3 + info.division + 1) * 100) : nil
    }

    var name: String { RulesBridge.rankName(points: (rank * 3 + division) * 100) }
}
