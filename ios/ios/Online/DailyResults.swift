import Foundation

/// A finished daily puzzle on its way to the leaderboard.
struct DailyResult: Codable {
    enum State: String, Codable { case waiting, sent, refused }

    var day: Int
    var difficulty: Int
    var finishedAt: Double
    var moves: String?
    var state = State.waiting
    var reason = ""
    var score: DailyScore?

    /// What to tell a signed-in player about it, if anything.
    var note: String {
        switch state {
        case .waiting: "Your time will go on the leaderboard once the server can be reached."
        case .sent: score?.ranked == false ? "Not on the leaderboard, because you kept playing after three mistakes." : ""
        case .refused: reason == "too fast" ? "Not on the leaderboard: it was solved faster than the server accepts."
            : "The server could not accept this time for the leaderboard."
        }
    }
}

/// Results are kept for a week, so a puzzle solved offline or before signing in is sent later
/// (see background/daily-results.js).
final class DailyResults {
    private struct Submission: Encodable {
        let day: Int, difficulty: Int, finishedAt: Int, moveLog: String
    }
    private static let keptMs = 8.0 * 86_400_000

    private let store: SaveData
    private let server: Server

    init(store: SaveData, server: Server) {
        self.store = store
        self.server = server
    }

    private(set) var all: [String: DailyResult] {
        get { store.get(SaveKeys.results) ?? [:] }
        set { store.set(SaveKeys.results, newValue) }
    }

    static func key(_ day: Int, _ level: Engine.Level) -> String { "\(day)-\(level.rawValue)" }

    func keep(_ game: SaveReader) {
        let key = Self.key(game.day, game.level)
        guard all[key] == nil else { return }
        var results = all.filter { Engine.nowMs - $0.value.finishedAt <= Self.keptMs }
        var result = DailyResult(day: game.day, difficulty: game.level.rawValue, finishedAt: game.lastMoveAt)
        if game.tooManyMoves {
            (result.state, result.reason) = (.refused, "too many moves")
        } else {
            result.moves = Hex.text(game.moves)
        }
        results[key] = result
        all = results
    }

    func send(clockOffset: Double) async throws {
        for (key, waiting) in all where waiting.state == .waiting {
            var result = waiting
            do {
                result.score = try await server.post("/v1/daily/submit", Submission(
                    day: result.day, difficulty: result.difficulty, finishedAt: Int(result.finishedAt + clockOffset),
                    moveLog: result.moves ?? ""))
                result.state = .sent
            } catch let error as RequestError where !error.canWait {
                (result.state, result.reason) = (.refused, error.reason)
            }
            result.moves = nil
            all[key] = result
        }
    }
}
