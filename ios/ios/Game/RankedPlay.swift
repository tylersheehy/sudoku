import Foundation

/// Ranked games (see game/ranked-game.js). The server picks the puzzle, starts the clock and works out the points.
extension GameModel {
    /// A ranked game not finished within a day is a loss.
    private static let limitMs = 86_400_000.0
    /// Stands in for the game until the server has sent it.
    private static let notYet = RankedGame(id: 0, startedAt: 0)

    private func isLate(_ game: RankedGame) -> Bool { game.id != 0 && Engine.nowMs - game.startedAt > Self.limitMs }

    var isRankedLate: Bool { isPlaying && ranked.map(isLate) ?? false }

    /// Whether a ranked game is under way on this phone.
    var hasRankedGame: Bool {
        guard let saved = cloud.savedRanked, let game = saved.game else { return false }
        return saved.status == "playing" && !isLate(game)
    }

    /// Starts the next ranked game, or carries on with the one under way.
    func startRanked(level start: Int = 0) async {
        clear(level: .medium, day: 0)
        (ranked, rankedStart, isSettingUp) = (Self.notYet, start, true)
        let mine = request
        do {
            let made = try await cloud.startRanked(level: start)
            guard mine == request else { return }
            isSettingUp = false
            if let saved = cloud.savedRanked, saved.game?.id == made.game.id, saved.status == "playing" {
                open(saved)
                rankedPlayer = made.player
                if problem == nil { return } // otherwise the saved moves were damaged, so begin the same puzzle again
                problem = nil
            }
            level = made.level
            let day = DailyDates.day(of: Date(timeIntervalSince1970: made.game.startedAt / 1000))
            guard Engine.newGame(made.puzzle, level: made.level, day: day, oneMistake: made.oneMistake,
                                 startedAt: made.game.startedAt) else {
                problem = .noStart
                return
            }
            (ranked, rankedPlayer, movedAt) = (made.game, made.player, Engine.nowMs)
            refresh()
        } catch {
            guard mine == request else { return }
            isSettingUp = false
            let status = (error as? RequestError)?.status ?? -1
            // Offline, but the game under way is here.
            if status == 0, hasRankedGame, let saved = cloud.savedRanked {
                open(saved)
                rankedPlayer = cloud.player
                return
            }
            problem = switch status {
            case 401: .signedOut
            case 404: .oldServer
            case 0: .offline
            case 408, 429, 500...: .busyServer
            default: .noStart
            }
        }
    }

    /// Sends how the game ended and shows what it earned.
    func finishRanked() async {
        guard let game = ranked, isFinished else { return }
        rankedState = .sending
        let outcome = await cloud.finishRanked()
        guard ranked?.id == game.id, isFinished else { return }
        switch outcome {
        case let outcome? where outcome.id == game.id && outcome.state == .sent:
            rankedState = outcome.result.map { .sent($0) } ?? .refused
        case let outcome? where outcome.id == game.id && outcome.state == .refused:
            rankedState = .refused
        default:
            rankedState = cloud.account.isSignedIn ? .waiting : .signedOut
        }
    }
}
