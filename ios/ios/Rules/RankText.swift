import Foundation

/// What is said about ranks, placement and results (see shared/ranks.js and game/ranked-game.js).
enum RankText {
    static let placementGames = 5, placementLosses = 3
    /// The most points a placement can reach: the top of Emerald III.
    static let placementTop = 1199
    /// The level of puzzle each rank gets.
    static let levels: [Engine.Level] = [.easy, .medium, .hard, .expert, .evil, .insane, .insane, .insane]

    /// "40 points to Gold III"
    static func toNext(_ points: Int) -> String {
        let rank = Rank(points: points)
        guard let next = rank.next else { return "The top division. Your points have no limit." }
        return "\(GameText.count(100 - rank.into, "point")) to \(next)"
    }

    /// "game 2 of 5" for the current or next game. "2 games to go" with `after`, or once losses have moved the player down.
    static func progress(_ placement: RankedPlayer.Placement, after: Bool = false) -> String {
        if after || placement.losses >= placementLosses { return "\(GameText.count(placement.gamesLeft, "game")) to go" }
        return "game \(placementGames + 1 - placement.gamesLeft) of \(placementGames)"
    }

    static func stakes(_ player: RankedPlayer) -> String {
        let left = placementLosses - (player.placement?.losses ?? 0)
        if left > 0 {
            return left == 1 ? "One more loss moves you down a rank." : "\(left) more losses would move you down a rank."
        }
        return Rank(points: player.points).rank > 0 ? "Each loss now moves you down a rank."
            : "You are in the lowest rank, so a loss costs nothing."
    }

    /// The line about a player's first games. Empty once they are over.
    static func firstGames(_ player: RankedPlayer) -> String {
        if let placement = player.placement {
            return "Placement: \(progress(placement)). Wins count double. \(stakes(player))"
        }
        guard player.placementsLeft > 0 else { return "" }
        return "In your first 5 games, wins count double and losses cost nothing. \(player.placementsLeft) to go."
    }

    /// What not playing costs in Diamond and above. Empty if there is nothing to say. With `soon`, only in the last week
    /// or once points are being lost.
    static func decay(_ player: RankedPlayer, soon: Bool = false, nowMs: Double) -> String {
        guard let decay = player.decay else { return "" }
        if decay.lost > 0 {
            let lost = "You lost \(decay.lost) points by not playing."
            return player.points >= 1200 ? "\(lost) Finish a ranked game to stop losing 10 a day."
                : "\(lost) You won’t lose any more in Emerald."
        }
        let days = Int(((decay.startsAt - nowMs) / 86_400_000).rounded(.down))
        if soon && days >= 7 { return "" }
        let when = days < 1 ? "today" : days == 1 ? "within a day" : "within \(days) days"
        return "Finish a ranked game \(when) to keep your points."
    }

    /// "+20", "−15" or "0"
    static func signed(_ n: Int) -> String { (n > 0 ? "+" : n < 0 ? "−" : "") + "\(abs(n))" }

    static func change(_ result: RankedResult) -> String {
        if result.change == 0 && !result.won { return "No points lost" }
        return signed(result.change) + (abs(result.change) == 1 ? " point" : " points")
    }

    /// "Promoted to Gold II", or empty if the division stayed the same.
    static func news(_ result: RankedResult) -> String {
        let was = Rank(points: result.before).name, now = Rank(points: result.player.points).name
        if result.placement == true && result.player.placement == nil { return "Placed in \(now)" }
        if was == now || result.change == 0 { return "" }
        return result.change > 0 ? "Promoted to \(now)" : "You are now in \(now)"
    }

    static func loss(_ reason: String, oneMistake: Bool) -> String {
        switch reason {
        case "gave up": "You gave up. The solution is on the board."
        case "out of time": "The game was not finished within a day."
        default: oneMistake ? "A wrong digit ended the game." : "Three mistakes ended the game."
        }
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
        if result.placement == true && result.player.points == placementTop {
            return "Emerald III is the highest rank a placement can reach."
        }
        if let placement = result.player.placement {
            return "Placement: \(progress(placement, after: true)). \(stakes(result.player))"
        }
        guard result.player.placementsLeft > 0 else { return "" }
        return "First 5 games: wins count double and losses cost nothing. \(result.player.placementsLeft) to go."
    }

    /// Where a new player may start, and what that means.
    static func start(_ level: Int) -> String {
        (level > 0 ? "Play 5 games to find your rank, up to Emerald III. Your third loss moves you down."
            : "The usual start. In your first 5 games, wins count double and losses cost nothing.")
            + " One wrong digit loses a game. You can choose only once."
    }
}
