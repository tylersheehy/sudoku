import Foundation
import Testing
@testable import ios

/// Checks that the iPhone app's copy of the engine behaves exactly like the extension's.
/// The engine plays one game at a time, so these run one after another on the main actor.
@MainActor
@Suite(.serialized)
struct EngineTests {
    /// The repo's recorded answers, written by the engine that ships in the Chrome extension.
    private static let fixtures = URL(filePath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appending(path: "tests/fixtures")

    private static func text(_ grid: [UInt8]) -> String {
        grid.map(String.init).joined()
    }

    @Test func dailyPuzzlesMatchTheExtension() async throws {
        let lines = try String(contentsOf: Self.fixtures.appending(path: "dailies.txt"), encoding: .utf8)
            .split(whereSeparator: \.isNewline)
        #expect(lines.count > 30)
        for line in lines {
            let parts = line.split(separator: " ")
            let day = try #require(UInt32(parts[0]))
            let level = try #require(Int(parts[1]).flatMap(Engine.Level.init(rawValue:)))
            let puzzle = try await Engine.makeDailyPuzzle(day: day, level: level)
            #expect(Self.text(puzzle.clues) == parts[2], "clues for \(day) level \(level.rawValue)")
            #expect(Self.text(puzzle.solution) == parts[3], "solution for \(day) level \(level.rawValue)")
        }
    }

    @Test func newPuzzlesAreValid() async throws {
        for level in Engine.Level.allCases {
            let puzzle = try await Engine.makePuzzle(level: level)
            #expect(!puzzle.solution.contains(0))
            #expect(zip(puzzle.clues, puzzle.solution).allSatisfy { $0 == 0 || $0 == $1 })
        }
    }

    @Test func movesScoringAndSaving() async throws {
        let puzzle = try await Engine.makePuzzle(level: .medium)
        #expect(Engine.newGame(puzzle, level: .medium))
        var view = try #require(Engine.view())
        #expect(view.level == .medium && view.status == .playing && view.hints == 3)

        let cell = try #require((0..<81).first { view.clues[$0] == 0 })
        let answer = Int(view.solution[cell])
        #expect(Engine.apply(.note, cell: cell, value: 4))
        #expect(try #require(Engine.view()).notes[cell] == 1 << 3)

        #expect(Engine.apply(.enter, cell: cell, value: answer % 9 + 1))
        view = try #require(Engine.view())
        #expect(view.mistakes == 1 && view.isWrong(cell) && view.notes[cell] == 0)

        // A right answer on the second try earns 3 points.
        #expect(Engine.apply(.enter, cell: cell, value: answer))
        view = try #require(Engine.view())
        #expect(view.score == 3 && view.isLocked(cell))
        #expect(!Engine.apply(.erase, cell: cell), "correct digits can't be erased")

        #expect(Engine.apply(.tick, value: 5))
        let saved = try #require(Engine.exportState())
        #expect(Engine.apply(.giveUp))
        #expect(Engine.importState(saved))
        view = try #require(Engine.view())
        #expect(view.status == .playing && view.score == 3 && view.elapsedSeconds == 5)
    }

    @Test func threeMistakesEndTheGameUntilKeepPlaying() async throws {
        let puzzle = try await Engine.makePuzzle(level: .easy)
        #expect(Engine.newGame(puzzle, level: .easy))
        let open = puzzle.clues.indices.filter { puzzle.clues[$0] == 0 }.prefix(3)
        for cell in open {
            #expect(Engine.apply(.enter, cell: cell, value: Int(puzzle.solution[cell]) % 9 + 1))
        }
        #expect(try #require(Engine.view()).status == .failed)
        #expect(Engine.apply(.keepPlaying))
        let view = try #require(Engine.view())
        #expect(view.status == .playing && view.unlimited)
    }

    /// Ranked games use the daily flag with a day, and end at the first wrong digit.
    @Test func oneMistakeEndsARankedGame() async throws {
        let puzzle = try await Engine.makePuzzle(level: .easy)
        #expect(!Engine.newGame(puzzle, level: .easy, oneMistake: true), "only allowed together with a day")
        #expect(Engine.newGame(puzzle, level: .easy, day: 20261224, oneMistake: true, startedAt: 1_798_100_000_000))
        var view = try #require(Engine.view())
        #expect(view.oneMistake && view.day == 20261224 && view.startedAt == 1_798_100_000_000)
        let cell = try #require(puzzle.clues.firstIndex(of: 0))
        #expect(Engine.hint(cell: cell)?.digit == Int(puzzle.solution[cell]))
        #expect(Engine.apply(.enter, cell: cell, value: Int(puzzle.solution[cell]) % 9 + 1))
        view = try #require(Engine.view())
        #expect(view.status == .failed)
    }
}
