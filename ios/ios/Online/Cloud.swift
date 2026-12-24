import Foundation
import Observation
import UIKit

/// Decides when to talk to the server: soon after a change, when the app is opened or closed, and again later if it
/// couldn't be reached (see background/cloud.js). Guests never send anything.
@Observable
final class Cloud {
    let account: Account
    /// The player's rank as the server last told us, and what became of the last ranked game.
    private(set) var player: RankedPlayer?
    private(set) var outcome: RankedOutcome?
    private(set) var dailyResults: [String: DailyResult] = [:]

    @ObservationIgnored let store: SaveData
    @ObservationIgnored private let records: Records
    @ObservationIgnored private let server: Server
    @ObservationIgnored private let sync: CloudSync
    @ObservationIgnored private let results: DailyResults
    @ObservationIgnored private let ranked: RankedGames
    @ObservationIgnored private var last: Task<Void, Never>?
    @ObservationIgnored private var waiting: Task<Void, Never>?
    @ObservationIgnored private var backgroundTask = UIBackgroundTaskIdentifier.invalid
    @ObservationIgnored private var backgroundWork: Task<Void, Never>?
    @ObservationIgnored private var retrySeconds = Cloud.soonest
    /// Called when a game from another device has replaced the saved one: the key it is saved under.
    @ObservationIgnored var onGameArrival: (String) -> Void = { _ in }

    private static let soonest = 30.0, latest = 3600.0

    init(records: Records, tokens: TokenStore, transport: @escaping Server.Transport) {
        self.records = records
        store = records.store
        account = Account(store: store, tokens: tokens)
        server = Server(account: account, transport: transport)
        sync = CloudSync(store: store, server: server)
        results = DailyResults(store: store, server: server)
        ranked = RankedGames(store: store, server: server, sync: sync)
        refresh()
        sync.onArrival = { [weak self] key in
            if key == SaveKeys.scores { self?.records.reload() } else { self?.onGameArrival(key) }
        }
        records.onChange = { [weak self] in
            guard let self, sync.noteProgress() else { return }
            catchUpSoon()
        }
    }

    private func refresh() {
        (player, outcome, dailyResults) = (ranked.player, ranked.outcome, results.all)
    }

    /// One thing at a time, in order, so nothing is sent twice at once.
    private func inTurn<Result: Sendable>(_ work: @escaping () async throws -> Result) async throws -> Result {
        let before = last
        let task = Task { () async throws -> Result in
            await before?.value
            return try await work()
        }
        last = Task { _ = try? await task.value }
        defer { refresh() }
        return try await task.value
    }

    // MARK: - Syncing

    /// Sends what is waiting and fetches what is new. Tries again later if that could help.
    func catchUp() async {
        waiting?.cancel()
        waiting = nil
        guard account.isSignedIn else { return }
        do {
            try await inTurn { [self] in
                var problem: Error?
                // First, because the server only trusts a finish time that is less than a minute old.
                do { try await ranked.send() } catch { problem = error }
                if (problem as? RequestError)?.status == 401 { return } // wait for the player to sign in again
                try await results.send(clockOffset: try await sync.syncAll())
                if let problem { throw problem }
            }
            retrySeconds = Self.soonest
        } catch {
            if (error as? RequestError)?.status == 401 { return }
            retrySeconds = min(Self.latest, retrySeconds * 2)
            catchUp(after: retrySeconds)
        }
    }

    func catchUpSoon() {
        if account.isSignedIn && waiting == nil { catchUp(after: Self.soonest) }
    }

    private func catchUp(after seconds: Double) {
        waiting = Task { [weak self] in
            try? await Task.sleep(for: .seconds(seconds))
            guard !Task.isCancelled, let self else { return }
            waiting = nil // so catchUp doesn't cancel the task it runs in
            await catchUp()
        }
    }

    /// The app is closing. iOS gives it a few seconds to finish.
    func catchUpBeforeSleep() {
        guard account.isSignedIn else { return }
        endBackgroundTask()
        let task = UIApplication.shared.beginBackgroundTask(withName: "Sync progress") { [weak self] in
            self?.backgroundWork?.cancel()
            self?.endBackgroundTask()
        }
        guard task != .invalid else { return }
        backgroundTask = task
        backgroundWork = Task { [weak self] in
            await self?.catchUp()
            self?.endBackgroundTask()
        }
    }

    private func endBackgroundTask() {
        guard backgroundTask != .invalid else { return }
        let ended = backgroundTask
        backgroundTask = .invalid
        backgroundWork = nil
        UIApplication.shared.endBackgroundTask(ended)
    }

    /// A game was saved. `before` is what was saved for the same puzzle earlier, if anything.
    func gameSaved(_ saved: SavedGame, before: SavedGame?) {
        guard saved.day > 0, saved.game == nil else { return catchUpSoon() }
        if saved.status == "won" {
            if let game = SaveReader(saved) { results.keep(game) }
            refresh()
            if before?.day != saved.day || before?.status != "won" { Task { await catchUp() } }
        } else {
            if before?.day != saved.day && account.isSignedIn {
                // Tells the server when the puzzle was first opened, which is when its clock starts.
                let query = ["day": saved.day, "difficulty": saved.level.rawValue]
                Task { try? await inTurn { [self] in let _: Server.Nothing = try await server.get("/v1/daily", query) } }
            }
            catchUpSoon()
        }
    }

    // MARK: - The account

    private struct GoogleProof: Encodable { let token: String }
    private struct AppleProof: Encodable { let token: String, nonce: String }
    private struct Name: Codable { let nickname: String }

    func signIn(google token: String) async throws { try await signIn("/v1/auth/google", GoogleProof(token: token)) }

    func signIn(apple token: String, nonce: String) async throws {
        try await signIn("/v1/auth/apple", AppleProof(token: token, nonce: nonce))
    }

    private func signIn(_ path: String, _ proof: some Encodable & Sendable) async throws {
        try await inTurn { [self] in
            let reply: SignInReply = try await server.post(path, proof)
            let before = account.details
            if before.id != reply.userId { // what was synced before only means something for the same account
                forgetOnline()
                // Results from before signing in at all are the player's own, and can still be sent.
                if before.id != 0 { store.remove(SaveKeys.results) }
            }
            let nickname = reply.nickname ?? (before.id == reply.userId ? before.nickname : "")
            account.signIn(id: reply.userId, nickname: nickname, token: reply.token)
        }
        Task { await catchUp() }
    }

    func signOut() async {
        try? await inTurn { [self] in account.signOut() }
    }

    func deleteAccount() async throws {
        try await inTurn { [self] in
            try await server.delete("/v1/me")
            forgetOnline()
            store.remove(SaveKeys.results)
            account.forget()
        }
    }

    /// Everything that belongs to one account rather than to this phone.
    private func forgetOnline() {
        for key in [SaveKeys.sync, SaveKeys.ranked, SaveKeys.ranked + ".unreadable", SaveKeys.rankedResult, SaveKeys.rank] {
            store.remove(key)
        }
    }

    func rename(_ nickname: String) async throws {
        let reply: NicknameReply = try await server.put("/v1/me/nickname", Name(nickname: nickname))
        account.rename(reply.nickname)
    }

    // MARK: - Leaderboards and ranked games

    func dailyBoard(_ day: Int, _ level: Engine.Level) async throws -> DailyBoard {
        try await server.get("/v1/leaderboard", ["day": day, "difficulty": level.rawValue])
    }

    private struct Report: Encodable { let userId: Int }

    func report(_ userID: Int) async throws {
        let _: Server.Nothing = try await server.post("/v1/leaderboard/report", Report(userId: userID))
    }

    func rankedBoard() async throws -> RankedBoard { try await inTurn { [self] in try await ranked.board() } }

    func startRanked(level: Int) async throws -> RankedPuzzle {
        try await inTurn { [self] in try await ranked.start(level: level) }
    }

    /// Sends the finished ranked game. Nil if it has to wait; it is sent later then.
    func finishRanked() async -> RankedOutcome? {
        do {
            return try await inTurn { [self] in try await ranked.send() }
        } catch {
            catchUpSoon()
            return nil
        }
    }

    var savedRanked: SavedGame? { ranked.saved }
}
