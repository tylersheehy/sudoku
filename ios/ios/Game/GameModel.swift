import Foundation
import Observation

/// The game on the screen: what is selected, whether notes are on, and the moves the player makes.
/// The rules themselves live in the C++ engine; this passes moves along, saves, and counts wins.
@Observable
final class GameModel {
    enum Problem {
        case noPuzzle, unreadableSave
        // Only in ranked games, which come from the server:
        case signedOut, offline, busyServer, oldServer, noStart, late
    }

    /// Where a finished ranked game stands.
    enum RankedState: Equatable { case sending, waiting, signedOut, refused, sent(RankedResult) }

    /// What covers the board, if anything.
    enum Cover: Equatable { case settingUp, paused, threeMistakes, problem(Problem) }

    /// The points the last move earned. The number goes up each time, so the screen can show the same gain again.
    struct Gain: Equatable { var points = 0, id = 0 }

    let records: Records
    @ObservationIgnored let cloud: Cloud
    // Only this file and its extensions in Game/ change these.
    var view: GameView?
    /// The level and day being played or set up. The day is 0 except in a daily puzzle.
    var level = Engine.Level.medium
    var day = 0
    /// The ranked game being played or set up. To the engine it is a daily puzzle, but `day` stays 0.
    var ranked: RankedGame?
    var rankedState: RankedState?
    /// The player's rank when the ranked game started.
    var rankedPlayer: RankedPlayer?
    /// Where a new player chose to start: 0 (Bronze) to 3 (Emerald).
    var rankedStart = 0
    /// Target time in seconds when playing a friend challenge link.
    var challengeTargetSeconds: Int?
    /// Digit locked for fast-fill entry by double-tapping or long-pressing a number key.
    var lockedDigit: Int?
    /// Cells briefly pulsed when a row, column, box, or digit is completed.
    var waveCells: Set<Int> = []
    var waveID = 0
    @ObservationIgnored var waveTask: Task<Void, Never>?
    var selected: Int?
    private(set) var notesMode = false
    private(set) var isPaused = false
    var isSettingUp = false
    var problem: Problem?
    /// How to find the digit the last hint filled in.
    private(set) var tip = ""
    private(set) var gain = Gain()
    /// The place of a won game in the high scores, or 0.
    private(set) var place = 0
    /// The games that can be continued: the one in progress and the latest daily puzzle.
    private(set) var savedGame: SavedGame?
    private(set) var savedDaily: SavedGame?

    private var now = Date.now
    private var entryID = ""
    var movedAt = 0.0
    /// Goes up with every game opened, so a puzzle that arrives after the player moved on is ignored.
    private(set) var request = 0

    init(records: Records, cloud: Cloud) {
        self.records = records
        self.cloud = cloud
        savedGame = records.store.get(SaveKeys.game)
        reloadDaily()
        cloud.onGameArrival = { [weak self] key in self?.gameArrived(key) }
    }

    // MARK: - What the screen shows

    var isDaily: Bool { day > 0 }
    var isPlaying: Bool { view?.status == .playing }
    var isActive: Bool { isPlaying && cover == nil }
    /// Mistakes end a ranked game for good. Other games can still be carried on.
    var isFinished: Bool {
        view?.status == .won || view?.status == .gaveUp || (isRanked && view?.status == .failed)
    }
    var isRanked: Bool { ranked != nil }
    /// In a daily puzzle or a ranked game the clock runs from start to finish, even while paused or closed.
    var isNonStop: Bool { isDaily || isRanked }
    var practice: Technique? { view?.practice }
    var score: Int { view.map { $0.level.total(for: $0.score) } ?? 0 }

    /// Seconds played.
    var seconds: Int {
        guard let view else { return 0 }
        guard view.day > 0 else { return view.elapsedSeconds }
        let end = isFinished ? view.lastMoveAt : now.timeIntervalSince1970 * 1000
        return max(0, Int((end - view.startedAt) / 1000))
    }

    var cover: Cover? {
        if let problem { return .problem(problem) }
        if isSettingUp { return .settingUp }
        if isPaused { return .paused }
        return view?.status == .failed && !isRanked ? .threeMistakes : nil
    }

    /// The line below the board: the last hint, or the result.
    var message: String? {
        guard let view, !isRanked else { return nil } // the result card says it all
        switch view.status {
        case .won:
            if view.practice != nil { return GameText.practiceSolved(view, seconds: seconds) }
            return GameText.solved(view, seconds: seconds, place: place,
                                   streak: Streak.current(records.streak, on: DailyDates.today))
        case .gaveUp: return GameText.gaveUp
        case .playing, .failed: return tip.isEmpty ? nil : tip
        }
    }

    var canErase: Bool {
        guard isActive, let view, let cell = selected, !view.isLocked(cell) else { return false }
        return view.values[cell] != 0 || view.notes[cell] != 0
    }

    // MARK: - Starting and opening games

    /// Makes a fresh puzzle at the chosen level and starts playing it.
    func startNew(_ level: Engine.Level) async {
        await start(level, day: 0) { try await Engine.makePuzzle(level: level) }
    }

    /// Starts a game that needs the technique from a lesson.
    func startPractice(_ technique: Technique) async {
        await start(technique.level, day: 0, practice: technique) {
            try await Engine.makePuzzle(level: technique.level, technique: technique)
        }
    }

    /// Opens today's puzzle, carrying on if it was started.
    func openDaily() async {
        reloadDaily()
        if let savedDaily { open(savedDaily) } else { await startDaily() }
    }

    /// Carries on with a daily puzzle from another day or level.
    func finishEarlierDaily(_ saved: SavedGame) { open(saved) }

    /// Carries on with the game in progress.
    func continueGame() {
        if let savedGame { open(savedGame) }
    }

    /// Tries again after a problem.
    func retry() async {
        if isRanked { await startRanked(level: rankedStart) } else if isDaily { await startDaily() } else { await startNew(level) }
    }

    private func startDaily() async {
        let day = DailyDates.today, level = DailyDates.level(on: day)
        await start(level, day: day) { try await Engine.makeDailyPuzzle(day: UInt32(day), level: level) }
    }

    private func start(_ level: Engine.Level, day: Int, practice: Technique? = nil,
                       make: () async throws -> Engine.Puzzle) async {
        clear(level: level, day: day)
        isSettingUp = true
        let mine = request
        let puzzle = try? await make()
        guard mine == request else { return }
        isSettingUp = false
        guard let puzzle, Engine.newGame(puzzle, level: level, day: day, practice: practice) else {
            problem = .noPuzzle
            return
        }
        // Practice games and dailies are kept apart from the statistics, as with scores.
        if day == 0 && Engine.view()?.practice == nil { records.addStart(level) }
        movedAt = Engine.nowMs
        refresh()
    }

    func open(_ saved: SavedGame) {
        clear(level: saved.level, day: saved.day)
        ranked = saved.game
        guard let data = Data(base64Encoded: saved.state), Engine.importState(data) else {
            records.store.set(saveKey + ".unreadable", saved) // the next new game replaces the original
            problem = .unreadableSave
            return
        }
        selected = (0..<81).contains(saved.sel) ? saved.sel : nil
        notesMode = saved.notesMode
        entryID = saved.entryId
        place = saved.rank
        movedAt = saved.movedAt
        view = Engine.view()
    }

    /// Puts the current game away before another one takes its place.
    func clear(level: Engine.Level, day: Int) {
        save()
        clearWave()
        (ranked, rankedState, rankedPlayer, challengeTargetSeconds, lockedDigit) = (nil, nil, nil, nil, nil)
        request += 1
        (self.level, self.day) = (level, day)
        (view, selected, problem, tip, entryID) = (nil, nil, nil, "", "")
        (notesMode, isPaused, isSettingUp) = (false, false, false)
        (place, movedAt, gain.points, now) = (0, 0, 0, .now)
    }

    // MARK: - Moves

    func select(_ cell: Int) {
        guard isActive else { return }
        if let digit = lockedDigit, let view, !view.isLocked(cell) {
            selected = cell
            perform(notesMode ? .note : .enter, cell: cell, value: digit)
            return
        }
        selected = selected == cell ? nil : cell
        Haptics.cellTap()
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
        guard isActive, !isRanked, let hint = Engine.hint(cell: selected ?? -1) else { return }
        guard perform(.hint, cell: selected ?? -1) else { return }
        tip = GameText.hint(hint)
        if isPlaying { selected = hint.cell }
        save()
    }

    func toggleNotes() {
        notesMode.toggle()
        Haptics.noteToggle()
        save()
    }

    func giveUp() {
        isPaused = false
        perform(.giveUp)
    }

    /// After three mistakes, carries on without a mistake limit.
    func keepPlaying() {
        guard view?.status == .failed, Engine.apply(.keepPlaying) else { return }
        movedAt = Engine.nowMs
        refresh()
    }

    func pause() {
        guard isActive else { return }
        isPaused = true
        save()
    }

    func resume() { isPaused = false }

    /// The player left the game screen or the app. The clock stops, except in a daily puzzle.
    func leave() {
        if isSettingUp { request += 1; isSettingUp = false }
        save()
    }

    /// Called once a second while the game is on screen.
    func tick() {
        now = .now
        if isRankedLate { problem = .late }
        guard !isNonStop, isActive, Engine.apply(.tick, value: 1) else { return }
        view = Engine.view()
    }

    @discardableResult
    private func perform(_ action: Engine.Action, cell: Int = -1, value: Int = 0) -> Bool {
        let before = score, beforeView = view
        guard isActive, Engine.apply(action, cell: cell, value: value) else { return false }
        (tip, movedAt, now) = ("", Engine.nowMs, .now)
        view = Engine.view()
        if score > before { gain = Gain(points: score - before, id: gain.id + 1) }
        handleFeedback(action: action, before: beforeView, after: view)
        if view?.status == .won { countWin() }
        if isFinished { selected = nil; lockedDigit = nil } // nothing left to shade on a finished board
        save()
        if isRanked && isFinished { Task { await finishRanked() } }
        return true
    }

    private func countWin() {
        guard let view, !isRanked, view.practice == nil else { return }
        if isDaily {
            records.addDaily(day)
            return
        }
        let entry = ScoreEntry(id: UUID().uuidString.lowercased(), score: score, diff: level.key, seconds: seconds,
                               mistakes: view.mistakes, hints: 3 - view.hints, date: Date.now.formatted(Scores.dateStyle))
        place = records.addWin(entry)
        entryID = entry.id
    }

    // MARK: - Saving

    /// Dailies have their own saves, so they never replace the game in progress.
    private var saveKey: String { isRanked ? SaveKeys.ranked : isDaily ? SaveKeys.daily(level) : SaveKeys.game }

    func save() {
        guard let view, let state = Engine.exportState() else { return }
        let status = switch view.status {
        case .playing: "playing"
        case .won: "won"
        case .failed: "failed"
        case .gaveUp: "gaveup"
        }
        let saved = SavedGame(state: state.base64EncodedString(), diff: level.key, day: day, status: status,
                              seconds: seconds, mistakes: view.mistakes, hints: view.hints,
                              practice: view.practice?.rawValue ?? "", sel: selected ?? -1,
                              notesMode: notesMode, entryId: entryID, rank: place, movedAt: movedAt,
                              game: ranked)
        let before: SavedGame? = records.store.get(saveKey)
        if before == saved { return }
        records.store.set(saveKey, saved)
        if isRanked { return } // sent by finishRanked, not synced
        if !isDaily { savedGame = saved } else if day == DailyDates.today { savedDaily = saved }
        cloud.gameSaved(saved, before: before)
    }

    /// Looks up today's puzzle, which changes at midnight UTC.
    func reloadDaily() {
        let day = DailyDates.today
        let saved: SavedGame? = records.store.get(SaveKeys.daily(DailyDates.level(on: day)))
        savedDaily = saved?.day == day ? saved : nil
    }

    func refresh() {
        view = Engine.view()
        save()
    }

    /// A newer save from another device has replaced this phone's. If that game is on the screen, show it.
    private func gameArrived(_ key: String) {
        let saved: SavedGame? = records.store.get(key)
        if key == SaveKeys.game { savedGame = saved } else { reloadDaily() }
        guard let saved, view != nil, !isRanked, key == saveKey, saved.day == day, saved.movedAt > movedAt else { return }
        view = nil // or opening it would first save the older game over it
        open(saved)
    }
}
