import Foundation
import Testing
@testable import ios

/// Checks signing in, syncing between devices, daily results and ranked games against a pretend server.
@MainActor
@Suite(.serialized)
struct OnlineTests {
    private let server = FakeServer()

    private func signedInPhone() async throws -> TestPhone {
        let phone = TestPhone(server)
        try await phone.cloud.signIn(google: "proof")
        await phone.cloud.catchUp()
        return phone
    }

    @Test func guestsSendNothing() async throws {
        let phone = TestPhone(server)
        await phone.model.openDaily()
        phone.model.solve()
        await phone.cloud.catchUp()
        #expect(server.requests.isEmpty)
    }

    @Test func gamesAndScoresFollowThePlayer() async throws {
        let first = try await signedInPhone()
        await first.model.startNew(.easy)
        first.model.solve()
        first.records.finishLesson("basics")
        await first.model.startNew(.hard)
        first.model.hint()
        await first.cloud.catchUp()

        let second = try await signedInPhone()
        #expect(second.records.scores == first.records.scores && second.records.scores.count == 1)
        #expect(second.records.stats == first.records.stats && second.records.lessons == ["basics": true])
        #expect(second.model.savedGame?.state == first.model.savedGame?.state)

        // The second phone plays on, and the first one gets it, even with the game open.
        second.model.continueGame()
        try await Task.sleep(for: .milliseconds(5))
        second.model.hint()
        await second.cloud.catchUp()
        first.model.continueGame()
        await first.cloud.catchUp()
        #expect(first.model.view?.hints == 1)
        #expect(server.requests.dropFirst().allSatisfy { $0.token == "Bearer session" || $0.path == "/v1/auth/google" })
    }

    @Test func anEndedSessionAsksToSignInAgain() async throws {
        let phone = try await signedInPhone()
        server.answers["/v1/sync"] = (401, ["error": "invalid token"])
        await phone.cloud.catchUp()
        #expect(!phone.cloud.account.isSignedIn && phone.cloud.account.details.expired && phone.tokens.token.isEmpty)
        #expect(phone.cloud.account.details.id == 7)
    }

    @Test func aDailySolvedOfflineIsSentLater() async throws {
        let phone = try await signedInPhone()
        server.isOffline = true
        await phone.model.openDaily()
        let day = phone.model.day, key = DailyResults.key(day, phone.model.level)
        phone.model.solve()
        await phone.cloud.catchUp()
        #expect(phone.cloud.dailyResults[key]?.state == .waiting)
        server.isOffline = false
        server.answers["/v1/daily/submit"] = (200, ["ranked": true, "hints_used": 0])
        await phone.cloud.catchUp()
        #expect(phone.cloud.dailyResults[key]?.state == .sent && phone.cloud.dailyResults[key]?.note == "")
        let sent = try #require(server.sent("/v1/daily/submit").last).body
        #expect(sent["day"] as? Int == day && (sent["move_log"] as? String)?.isEmpty == false)
    }

    // MARK: - Ranked

    private func player(points: Int) -> [String: Any] {
        ["points": points, "best": points, "wins": 0, "losses": 0, "streak": 0, "placements_left": 5, "difficulty": 0,
         "target_ms": 300_000, "loss": 0, "can_choose": false, "placement": ["games_left": 5, "losses": 0], "decay": NSNull()]
    }

    private func offerGame(_ id: Int) async throws {
        let puzzle = try await Engine.makePuzzle(level: .easy), now = Int(Engine.nowMs)
        server.answers["/v1/ranked/start"] = (200, [
            "game_id": id, "difficulty": 0, "clues": puzzle.clues.map(Int.init), "solution": puzzle.solution.map(Int.init),
            "started_at": now, "server_time": now, "one_mistake": true, "player": player(points: 900),
        ])
    }

    @Test func aWrongDigitLosesARankedGame() async throws {
        let phone = try await signedInPhone(), model = phone.model
        try await offerGame(41)
        await model.startRanked(level: 3)
        #expect(server.sent("/v1/ranked/start").last?.body["level"] as? Int == 3)
        #expect(server.sent("/v1/ranked/start").last?.body["one_mistake"] as? Bool == true)
        #expect(model.isActive && model.isRanked && !model.isDaily && model.view?.oneMistake == true)
        model.hint()
        #expect(model.view?.hints == 3, "there are no hints in ranked games")

        server.answers["/v1/ranked/finish"] = (200, [
            "game_id": 41, "difficulty": 0, "won": false, "reason": "mistakes", "elapsed_ms": 5000, "mistakes": 1, "before": 900,
            "change": 0, "finished_at": 1, "doubled": true, "placement": true, "player": player(points: 900),
        ])
        model.blunder()
        #expect(model.isFinished && model.cover == nil)
        await model.finishRanked()
        guard case .sent(let result) = model.rankedState else {
            Issue.record("The result was not shown: \(String(describing: model.rankedState))")
            return
        }
        #expect(!result.won && result.player.points == 900 && phone.cloud.player?.points == 900)
        #expect(server.sent("/v1/ranked/finish").count == 1, "a game is only sent once")
        #expect(phone.records.scores.isEmpty && phone.records.streak == nil)
    }

    @Test func aRankedGameWaitsForAConnection() async throws {
        let phone = try await signedInPhone(), model = phone.model
        try await offerGame(42)
        await model.startRanked()
        #expect(model.hasRankedGame)
        server.isOffline = true
        // The game under way can still be opened and finished.
        await model.startRanked()
        #expect(model.isActive && model.ranked?.id == 42)
        model.solve()
        await model.finishRanked()
        #expect(model.rankedState == .waiting && phone.cloud.outcome?.state == .waiting)
        // Another one can't be started without the server.
        await model.startRanked()
        #expect(model.cover == .problem(.offline))
    }

    @Test func rankedNeedsAnAccount() async {
        let phone = TestPhone(server)
        await phone.model.startRanked()
        #expect(phone.model.cover == .problem(.signedOut) && server.requests.isEmpty)
    }

    @Test func appleNonceFingerprintIsLowercaseSHA256() {
        #expect(GoogleSignIn.fingerprint(of: "abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
    }

    @Test func saveReaderChecksFormatVersion() async throws {
        let puzzle = try await Engine.makePuzzle(level: .easy)
        #expect(Engine.newGame(puzzle, level: .easy))
        let data = try #require(Engine.exportState())
        #expect(SaveReader(data) != nil)
        var other = [UInt8](data)
        other[4] = 2
        #expect(SaveReader(Data(other)) == nil)
    }
}
