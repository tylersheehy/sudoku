import Foundation

/// Friend challenges, share cards, completion wave highlights and fast-fill digit locking.
extension GameModel {
    static let challengeScheme = "sudokuforfun"

    /// Extracts a bare challenge code from a raw code, `sudokuforfun://challenge/<code>` URL, or pasted share text.
    static func extractChallengeCode(from input: String) -> String {
        let trimmed = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return "" }
        if let range = trimmed.range(of: "challenge/", options: .caseInsensitive) {
            let tail = trimmed[range.upperBound...]
            let stop = tail.firstIndex { $0.isWhitespace || $0 == "?" || $0 == "#" || $0 == "/" } ?? tail.endIndex
            return String(tail[..<stop])
        }
        return trimmed
    }

    /// What opening a link should do.
    enum ChallengeLink: Equatable {
        case invalid
        case ready(code: String)
        /// The unfinished game would be lost, so the player is asked first.
        case replacesGame(code: String)
    }

    /// Whether starting another game would replace one the player can still carry on with.
    var hasUnfinishedGame: Bool { savedGame?.isUnfinished == true }

    /// Reads a link without starting anything. Nil if it isn't a challenge link.
    func readChallenge(_ url: URL) -> ChallengeLink? {
        guard url.scheme?.lowercased() == Self.challengeScheme, url.host()?.lowercased() == "challenge" else { return nil }
        let code = url.pathComponents.dropFirst().first ?? ""
        guard RulesBridge.decodeChallenge(code) != nil else { return .invalid }
        return hasUnfinishedGame ? .replacesGame(code: code) : .ready(code: code)
    }

    /// Starts a friend challenge puzzle if the code is valid and uniquely solvable.
    @discardableResult
    func startChallenge(code: String) -> Bool {
        let cleaned = Self.extractChallengeCode(from: code)
        guard let decoded = RulesBridge.decodeChallenge(cleaned),
              let level = Engine.Level(rawValue: decoded.level) else { return false }
        clear(level: level, day: 0)
        challengeTargetSeconds = decoded.targetSeconds > 0 ? decoded.targetSeconds : nil
        let puzzle = Engine.Puzzle(clues: decoded.clues, solution: decoded.solution)
        guard Engine.newGame(puzzle, level: level, day: 0) else {
            problem = .noPuzzle
            return false
        }
        records.addStart(level)
        movedAt = Engine.nowMs
        refresh()
        return true
    }

    /// Encodes the current non-ranked puzzle as a shareable friend challenge code.
    func challengeCode() -> String? {
        guard let view, !isRanked else { return nil }
        let target = view.status == .won ? seconds : 0
        return RulesBridge.encodeChallenge(level: view.level.rawValue, clues: view.clues, targetSeconds: target)
    }

    func challengeURL() -> URL? {
        guard let code = challengeCode() else { return nil }
        return URL(string: "\(Self.challengeScheme)://challenge/\(code)")
    }

    func challengeMessage() -> String {
        let timeText = Scores.time(seconds)
        if isDaily { return "Can you beat my \(level.label) daily Sudoku time of \(timeText)?" }
        return "Can you beat my \(level.label) Sudoku time of \(timeText)?"
    }

    /// Emoji share card for a won daily or regular puzzle.
    func dailyShareCard() -> String? {
        guard let view, view.status == .won, !isRanked else { return nil }
        let streak = isDaily ? Streak.current(records.streak, on: max(day, DailyDates.today)) : 0
        return RulesBridge.dailyShareCard(day: isDaily ? day : 0, level: view.level.rawValue, seconds: seconds,
                                          mistakes: view.mistakes, hintsUsed: max(0, 3 - view.hints),
                                          streak: streak, clues: view.clues, hinted: view.hinted)
    }

    /// Builds a share card for a solved saved daily puzzle without opening it in the engine.
    static func dailyShareCard(for saved: SavedGame, streak: Streak?, on day: Int) -> String? {
        guard saved.status == "won", let reader = SaveReader(saved) else { return nil }
        let count = Streak.current(streak, on: day)
        return RulesBridge.dailyShareCard(day: saved.day, level: saved.level.rawValue, seconds: saved.seconds,
                                          mistakes: saved.mistakes, hintsUsed: max(0, 3 - saved.hints),
                                          streak: count, clues: reader.clues, hinted: reader.hinted)
    }

    /// Double-tap or long-press a digit key to lock it for fast-fill entry.
    func toggleLockDigit(_ digit: Int) {
        guard isActive, (1...9).contains(digit) else { return }
        if lockedDigit == digit {
            lockedDigit = nil
        } else if (view?.placedCount(of: digit) ?? 9) < 9 {
            lockedDigit = digit
        } else {
            return
        }
        Haptics.digitLock()
    }

    func clearWave() {
        waveTask?.cancel()
        waveTask = nil
        waveCells = []
    }

    func handleFeedback(action: Engine.Action, before: GameView?, after: GameView?) {
        guard let after else { return }
        if let digit = lockedDigit, after.placedCount(of: digit) >= 9 { lockedDigit = nil }
        let beforeMistakes = before?.mistakes ?? 0
        if action == .note {
            Haptics.noteToggle()
        } else if action == .enter || action == .hint {
            if after.mistakes > beforeMistakes {
                Haptics.mistake()
            } else if after.status == .won && before?.status != .won {
                if let before { _ = triggerWave(before: before.values, after: after.values, solution: after.solution) }
                Haptics.win()
            } else if let before, triggerWave(before: before.values, after: after.values, solution: after.solution) {
                Haptics.houseComplete()
            } else if action == .enter {
                Haptics.penPlace()
            }
        }
    }

    /// Computes cells belonging to newly completed rows, columns, boxes, or digits.
    static func waveCells(before: [UInt8], after: [UInt8], solution: [UInt8]) -> Set<Int> {
        let houses = RulesBridge.completedHouses(before: before, after: after, solution: solution)
        let digits = RulesBridge.completedDigits(before: before, after: after, solution: solution)
        var cells: Set<Int> = []
        for u in 0..<27 where (houses & (1 << u)) != 0 {
            if u < 9 {
                for c in 0..<9 { cells.insert(u * 9 + c) }
            } else if u < 18 {
                let col = u - 9
                for r in 0..<9 { cells.insert(r * 9 + col) }
            } else {
                let b = u - 18, br = (b / 3) * 3, bc = (b % 3) * 3
                for k in 0..<9 { cells.insert((br + k / 3) * 9 + bc + (k % 3)) }
            }
        }
        for d in 1...9 where (digits & (1 << (d - 1))) != 0 {
            for i in 0..<81 where Int(after[i]) == d { cells.insert(i) }
        }
        return cells
    }

    @discardableResult
    private func triggerWave(before: [UInt8], after: [UInt8], solution: [UInt8]) -> Bool {
        let cells = Self.waveCells(before: before, after: after, solution: solution)
        guard !cells.isEmpty else { return false }
        waveTask?.cancel()
        waveID += 1
        let mine = waveID
        waveCells = cells
        waveTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(650))
            guard !Task.isCancelled, let self, self.waveID == mine else { return }
            self.waveCells = []
            self.waveTask = nil
        }
        return true
    }
}
