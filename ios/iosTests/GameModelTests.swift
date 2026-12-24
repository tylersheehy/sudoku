import Foundation
import Testing
@testable import ios

/// Plays games the way the screen does, and checks what is counted and saved. Each test has its own empty storage.
@MainActor
@Suite(.serialized)
struct GameModelTests {
    private let phone = TestPhone()
    private var store: SaveData { phone.store }

    private func newModel() -> GameModel { phone.reopened() }

    @Test func aWinIsScoredAndSaved() async throws {
        let model = newModel()
        await model.startNew(.medium)
        let open = try #require(model.view).clues.filter { $0 == 0 }.count
        model.solve()
        #expect(model.isFinished && model.selected == nil && model.place == 1)
        #expect(model.score == Engine.Level.medium.total(for: open * 10))
        #expect(model.message?.hasSuffix("That is #1 on your high scores.") == true)
        // Everything is still there after the app is closed.
        let records = Records(store: store)
        #expect(records.scores.map(\.score) == [model.score])
        #expect(records.stats.levels["medium"]?.started == 1 && records.stats.levels["medium"]?.perfect == 1)
        #expect(newModel().savedGame?.isUnfinished == false)
    }

    @Test func aGameIsCarriedOn() async throws {
        let model = newModel()
        await model.startNew(.easy)
        let game = try #require(model.view)
        let cell = try #require((0..<81).first { game.clues[$0] == 0 })
        model.selected = cell
        model.toggleNotes()
        model.press(5)
        model.tick()

        let later = newModel()
        #expect(later.savedGame?.isUnfinished == true)
        later.continueGame()
        #expect(later.view?.notes[cell] == 1 << 4 && later.selected == cell && later.notesMode)
        #expect(later.view?.clues == game.clues)
    }

    @Test func pausingStopsTheClockAndMoves() async throws {
        let model = newModel()
        await model.startNew(.easy)
        model.tick()
        model.pause()
        model.tick()
        #expect(model.seconds == 1 && model.cover == .paused)
        model.hint()
        #expect(model.view?.hints == 3)
        model.resume()
        model.hint()
        #expect(model.view?.hints == 2 && !model.tip.isEmpty)
    }

    @Test func threeMistakesCoverTheBoard() async throws {
        let model = newModel()
        await model.startNew(.easy)
        let game = try #require(model.view)
        for cell in (0..<81).filter({ game.clues[$0] == 0 }).prefix(3) {
            model.selected = cell
            model.press(Int(game.solution[cell]) % 9 + 1)
        }
        #expect(model.cover == .threeMistakes && model.savedGame?.isUnfinished == true)
        model.keepPlaying()
        #expect(model.isActive && model.view?.unlimited == true)
    }

    @Test func theDailyIsKeptApart() async throws {
        let model = newModel()
        await model.startNew(.easy)
        let normal = model.savedGame
        await model.openDaily()
        #expect(model.isDaily && model.view?.day == model.day)
        model.solve()
        #expect(model.records.streak?.count == 1 && model.savedDaily?.status == "won")
        #expect(model.records.scores.isEmpty && model.records.stats.summary().started == 1)
        #expect(model.savedGame?.state == normal?.state)
    }

    @Test func aDamagedSaveIsKeptAside() async throws {
        let model = newModel()
        await model.startNew(.hard)
        var saved = try #require(model.savedGame)
        saved.state = "AAAA"
        store.set(SaveKeys.game, saved)
        let later = newModel()
        later.continueGame()
        #expect(later.cover == .problem(.unreadableSave))
        #expect(store.get(SaveKeys.game + ".unreadable", as: SavedGame.self) == saved)
        await later.retry()
        #expect(later.isActive && later.level == .hard)
    }

    @Test func practiceIsNotCounted() async throws {
        let model = newModel()
        await model.startPractice(.hiddenSingle)
        #expect(model.isPlaying && (model.practice == .hiddenSingle || model.view?.missed == .hiddenSingle))
        guard model.practice != nil else { return }
        model.solve()
        #expect(model.records.scores.isEmpty && model.records.stats.summary().started == 0)
        #expect(model.message?.hasPrefix("Practice solved in") == true)
        #expect(model.savedGame?.practice == "hidden-single")
    }

    @Test func lockedDigitFastFillsAndAutoClears() async throws {
        let model = newModel()
        await model.startNew(.easy)
        let game = try #require(model.view)
        let digit = try #require((1...9).first { game.placedCount(of: $0) < 9 })
        model.toggleLockDigit(digit)
        #expect(model.lockedDigit == digit)
        model.toggleLockDigit(digit)
        #expect(model.lockedDigit == nil)
        model.toggleLockDigit(digit)
        #expect(model.lockedDigit == digit)

        let targets = (0..<81).filter { !game.isLocked($0) && Int(game.solution[$0]) == digit }
        for cell in targets {
            model.select(cell)
            #expect(Int(model.view?.values[cell] ?? 0) == digit)
        }
        #expect(model.lockedDigit == nil)
        #expect(model.view?.placedCount(of: digit) == 9)
    }

    @Test func aChallengeLinkAsksBeforeReplacingAGame() async throws {
        let model = newModel()
        let puzzle = try await Engine.makePuzzle(level: .easy)
        let code = try #require(RulesBridge.encodeChallenge(level: 0, clues: puzzle.clues, targetSeconds: 90))
        let link = try #require(URL(string: "sudokuforfun://challenge/\(code)"))
        #expect(model.readChallenge(link) == .ready(code: code))

        await model.startNew(.easy)
        let game = model.savedGame
        #expect(model.readChallenge(link) == .replacesGame(code: code))
        #expect(model.savedGame == game && model.challengeTargetSeconds == nil, "reading a link changes nothing")
        model.solve()
        #expect(model.readChallenge(link) == .ready(code: code), "a finished game isn't lost")

        #expect(model.readChallenge(try #require(URL(string: "sudokuforfun://challenge/nonsense"))) == .invalid)
        #expect(model.readChallenge(try #require(URL(string: "https://example.com/challenge/\(code)"))) == nil)
    }

    @Test func houseCompletionWaveAndChallengeStart() async throws {
        let model = newModel()
        await model.startNew(.easy)
        let first = try #require(model.view)
        let code = try #require(model.challengeCode())
        #expect(model.startChallenge(code: "sudokuforfun://challenge/\(code)"))
        #expect(model.view?.clues == first.clues && model.challengeTargetSeconds == nil)

        let game = try #require(model.view)
        let rowZeroOpen = (0..<9).filter { !game.isLocked($0) }
        guard let last = rowZeroOpen.last else { return }
        for cell in rowZeroOpen.dropLast() {
            model.selected = cell
            model.press(Int(game.solution[cell]))
        }
        model.selected = last
        model.press(Int(game.solution[last]))
        #expect(model.waveCells.contains(0) && model.waveCells.contains(8))
    }
}
