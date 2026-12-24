import Foundation

/// What is said about ranks, placement and results (see shared/ranks.js and game/ranked-game.js).
enum RankText {
    static let placementGames = 5, placementLosses = 3
    /// The most points a placement can reach: the top of Emerald III.
    static let placementTop = 1199
    /// The level of puzzle each rank gets.
    static let levels: [Engine.Level] = [.easy, .medium, .hard, .expert, .evil, .insane, .insane, .insane]

    /// "40 points to Gold III"
    static func toNext(_ points: Int) -> String { RulesBridge.pointsToNext(points) }

    /// "game 2 of 5" for the current or next game. "2 games to go" with `after`, or once losses have moved the player down.
    static func progress(_ placement: RankedPlayer.Placement, after: Bool = false) -> String {
        RulesBridge.placementProgress(gamesLeft: placement.gamesLeft, losses: placement.losses, after: after)
    }

    static func stakes(_ player: RankedPlayer) -> String {
        RulesBridge.placementStakes(points: player.points, losses: player.placement?.losses ?? 0)
    }

    /// The line about a player's first games. Empty once they are over.
    static func firstGames(_ player: RankedPlayer) -> String {
        RulesBridge.firstGamesText(points: player.points, placementsLeft: player.placementsLeft,
                                   placementActive: player.placement != nil,
                                   gamesLeft: player.placement?.gamesLeft ?? 0,
                                   losses: player.placement?.losses ?? 0)
    }

    /// What not playing costs in Diamond and above. Empty if there is nothing to say. With `soon`, only in the last week
    /// or once points are being lost.
    static func decay(_ player: RankedPlayer, soon: Bool = false, nowMs: Double) -> String {
        guard let decay = player.decay else { return "" }
        return RulesBridge.decayText(points: player.points, lost: decay.lost, startsAtMs: decay.startsAt,
                                     soon: soon, nowMs: nowMs)
    }

    /// "+20", "−15" or "0"
    static func signed(_ n: Int) -> String { RulesBridge.signedPoints(n) }

    static func change(_ result: RankedResult) -> String {
        RulesBridge.rankChangeText(won: result.won, change: result.change)
    }

    /// "Promoted to Gold II", or empty if the division stayed the same.
    static func news(_ result: RankedResult) -> String {
        RulesBridge.rankNewsText(won: result.won, before: result.before, after: result.player.points,
                                 change: result.change, wasPlacement: result.placement == true,
                                 placementActive: result.player.placement != nil)
    }

    static func loss(_ reason: String, oneMistake: Bool) -> String {
        RulesBridge.rankLossText(reason: reason, oneMistake: oneMistake)
    }

    /// What the points of a win are made of. With one mistake allowed every win is clean, so that is part of the win.
    static func parts(_ result: RankedResult, oneMistake: Bool) -> [(name: String, value: String)] {
        guard result.won, let win = result.win else { return [] }
        let clean = result.clean ?? 0, streak = result.streak ?? 0
        var parts = [(name: "Win", value: "+\(oneMistake ? win + clean : win)"), (name: "Speed", value: "+\(result.speed ?? 0)")]
        if clean > 0 && !oneMistake { parts.append((name: "No mistakes", value: "+\(clean)")) }
        if streak > 0 { parts.append((name: "\(result.player.streak) wins in a row", value: "+\(streak)")) }
        if result.doubled {
            parts.append((name: result.placement == true ? "Doubled in placement" : "Doubled, first 5 games", value: "×2"))
        }
        return parts
    }

    /// What comes after this game while a player's first games last.
    static func after(_ result: RankedResult) -> String {
        RulesBridge.rankAfterText(points: result.player.points, placementsLeft: result.player.placementsLeft,
                                  wasPlacement: result.placement == true,
                                  placementActive: result.player.placement != nil,
                                  gamesLeft: result.player.placement?.gamesLeft ?? 0,
                                  losses: result.player.placement?.losses ?? 0)
    }

    /// Where a new player may start, and what that means.
    static func start(_ level: Int) -> String { RulesBridge.rankStartText(level: level) }
}
