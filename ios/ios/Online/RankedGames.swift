import Foundation

/// What became of a finished ranked game.
struct RankedOutcome: Codable, Equatable {
    enum State: String, Codable { case waiting, sent, refused }

    var id: Int
    var state: State
    var reason = ""
    var result: RankedResult?
}

/// A ranked game handed out by the server, with its start on this phone's clock.
struct RankedPuzzle {
    let game: RankedGame
    let level: Engine.Level
    let puzzle: Engine.Puzzle
    let oneMistake: Bool
    let player: RankedPlayer
}

/// Starts ranked games and sends how they ended (see background/ranked.js). The server works out the points.
final class RankedGames {
    private struct Start: Encodable {
        let oneMistake = true
        var level: Int?
    }
    private struct Ending: Encodable {
        let gameId: Int
        var giveUp: Bool?
        var moveLog: String?
        var finishedAt: Int?
    }

    private let store: SaveData
    private let server: Server
    private let sync: CloudSync

    init(store: SaveData, server: Server, sync: CloudSync) {
        (self.store, self.server, self.sync) = (store, server, sync)
    }

    var player: RankedPlayer? { store.get(SaveKeys.rank) }
    var outcome: RankedOutcome? { store.get(SaveKeys.rankedResult) }
    var saved: SavedGame? { store.get(SaveKeys.ranked) }

    private func requireSignIn() throws {
        if !server.account.isSignedIn { throw RequestError(status: 401, reason: "sign in required") }
    }

    private func keep(_ outcome: RankedOutcome) -> RankedOutcome {
        store.set(SaveKeys.rankedResult, outcome)
        if let player = outcome.result?.player { store.set(SaveKeys.rank, player) }
        return outcome
    }

    /// Sends the finished ranked game, unless that was done already. Nil if there is none.
    /// Throws if it has to wait; it is still saved as waiting then.
    @discardableResult
    func send() async throws -> RankedOutcome? {
        guard let saved, let game = saved.game, saved.status != "playing" else { return nil }
        let known = outcome
        if let known, known.id == game.id, known.state != .waiting { return known }
        var ending = Ending(gameId: game.id)
        if saved.status == "gaveup" {
            ending.giveUp = true
        } else {
            guard let read = SaveReader(saved) else {
                return keep(RankedOutcome(id: game.id, state: .refused, reason: "unreadable save"))
            }
            let state = sync.state
            ending.moveLog = Hex.text(read.moves)
            ending.finishedAt = Int(read.lastMoveAt + (state.rankedOffset ?? state.offset))
        }
        if known?.id != game.id { _ = keep(RankedOutcome(id: game.id, state: .waiting)) }
        try requireSignIn()
        do {
            let result: RankedResult = try await server.post("/v1/ranked/finish", ending)
            return keep(RankedOutcome(id: game.id, state: .sent, result: result))
        } catch let error as RequestError where !error.canWait {
            return keep(RankedOutcome(id: game.id, state: .refused, reason: error.reason))
        }
    }

    /// Asks for the next game, or the one under way: the server never hands out two at once. `level` is where a new
    /// player chose to start, 0 (Bronze) to 3 (Emerald). The server ignores it for everyone else.
    func start(level: Int) async throws -> RankedPuzzle {
        try requireSignIn()
        try await send() // the server wouldn't start another game before this one is over
        let start: RankedStart = try await server.post("/v1/ranked/start", Start(level: level > 0 ? level : nil))
        // Making the puzzle can take seconds, and the server reads its clock after that, so only the arrival counts.
        let offset = (start.serverTime - Engine.nowMs).rounded()
        sync.state.rankedOffset = offset
        store.set(SaveKeys.rank, start.player)
        // The server refused how this game ended, so it is still open. Forget that ending, or a new one would never be sent.
        if outcome?.id == start.gameId {
            store.remove(SaveKeys.ranked)
            store.remove(SaveKeys.rankedResult)
        }
        return RankedPuzzle(game: RankedGame(id: start.gameId, startedAt: start.startedAt - offset),
                            level: Engine.Level(rawValue: start.difficulty) ?? .easy,
                            puzzle: Engine.Puzzle(clues: start.clues, solution: start.solution),
                            oneMistake: start.oneMistake ?? false, player: start.player)
    }

    func board() async throws -> RankedBoard {
        try requireSignIn()
        let board: RankedBoard = try await server.get("/v1/ranked", ["limit": 50])
        if let player = board.player { store.set(SaveKeys.rank, player) }
        return board
    }
}
