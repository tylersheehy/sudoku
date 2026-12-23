import Foundation
import Observation

/// The game in progress: what is selected, whether notes are on, and the moves the player makes.
/// The rules themselves live in the C++ engine; this only passes moves along and keeps the screen up to date.
@Observable
final class GameModel {
    private static let saveKey = "savedGame"
    private static let levelKey = "lastLevel"

    private(set) var view: GameView?
    private(set) var isMakingPuzzle = false
    private(set) var failedToMakePuzzle = false
    var selected: Int?
    var notesMode = false
    var level: Engine.Level

    init() {
        level = Engine.Level(rawValue: UserDefaults.standard.integer(forKey: Self.levelKey)) ?? .easy
        if let data = UserDefaults.standard.data(forKey: Self.saveKey), Engine.importState(data) {
            view = Engine.view()
        }
    }

    var isPlaying: Bool { view?.status == .playing }

    /// Makes a fresh puzzle at the chosen level and starts playing it.
    func newGame(level: Engine.Level) async {
        guard !isMakingPuzzle else { return }
        self.level = level
        UserDefaults.standard.set(level.rawValue, forKey: Self.levelKey)
        isMakingPuzzle = true
        failedToMakePuzzle = false
        defer { isMakingPuzzle = false }
        guard let puzzle = try? await Engine.makePuzzle(level: level), Engine.newGame(puzzle, level: level) else {
            failedToMakePuzzle = true
            return
        }
        selected = nil
        notesMode = false
        refresh()
    }

    func select(_ cell: Int) {
        selected = selected == cell ? nil : cell
    }

    /// A number pad press: a note or a digit, depending on the notes switch.
    func press(_ digit: Int) {
        guard let cell = selected else { return }
        perform(notesMode ? .note : .enter, cell: cell, value: digit)
    }

    func erase() {
        guard let cell = selected else { return }
        perform(.erase, cell: cell)
    }

    func undo() { perform(.undo) }

    /// Fills in the selected cell, or the easiest next cell if none is selected.
    func hint() {
        let cell = selected.flatMap { view?.isLocked($0) == false ? $0 : nil } ?? -1
        perform(.hint, cell: cell)
    }

    func giveUp() { perform(.giveUp) }

    /// After three mistakes, carries on without a mistake limit.
    func keepPlaying() { perform(.keepPlaying) }

    /// Called once a second while the game is on screen.
    func tick() {
        guard isPlaying, Engine.apply(.tick, value: 1) else { return }
        view = Engine.view()
    }

    /// Keeps the game so it can be picked up after the app closes.
    func save() {
        guard view != nil, let data = Engine.exportState() else { return }
        UserDefaults.standard.set(data, forKey: Self.saveKey)
    }

    private func perform(_ action: Engine.Action, cell: Int = -1, value: Int = 0) {
        guard Engine.apply(action, cell: cell, value: value) else { return }
        refresh()
    }

    private func refresh() {
        view = Engine.view()
        save()
    }
}
