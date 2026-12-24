import Foundation

/// What the server sends (see docs/projects/ranked.md). Its names use_underscores; the decoder turns them into these.
struct SignInReply: Decodable {
    let userId: Int
    let nickname: String?
    let token: String
}

struct NicknameReply: Decodable { let nickname: String }

/// A player's standing in ranked games.
struct RankedPlayer: Codable, Equatable {
    struct Placement: Codable, Equatable {
        var gamesLeft: Int
        var losses: Int
    }
    /// Points lost by not playing.
    struct Decay: Codable, Equatable {
        var startsAt: Double
        var lost: Int
    }

    var points: Int
    var best: Int
    var wins: Int
    var losses: Int
    var streak: Int
    var placementsLeft: Int
    /// The level of the next puzzle.
    var difficulty: Int
    /// Under half of this earns the full speed bonus.
    var targetMs: Double?
    var loss: Int
    var canChoose: Bool?
    var placement: Placement?
    var decay: Decay?

    /// Whether they may still choose where to start. An older server doesn't say, so count the games.
    var mayChoose: Bool { canChoose ?? (wins == 0 && losses == 0) }
}

struct RankedStart: Decodable {
    let gameId: Int
    let difficulty: Int
    let clues: [UInt8]
    let solution: [UInt8]
    let startedAt: Double
    /// Missing from the server's older version, and false for a game started by the extension's version 1.2.0.
    let oneMistake: Bool?
    let serverTime: Double
    let player: RankedPlayer
}

struct RankedResult: Codable, Equatable {
    var gameId: Int
    var difficulty: Int
    var won: Bool
    var reason: String
    var elapsedMs: Double
    var mistakes: Int
    var before: Int
    var change: Int
    var doubled: Bool
    var placement: Bool?
    var player: RankedPlayer
    // Only after a win, before doubling:
    var win: Int?
    var speed: Int?
    var clean: Int?
    var streak: Int?
}

struct RankedBoard: Decodable {
    struct Entry: Decodable, Identifiable, Equatable {
        let userId: Int
        let nickname: String
        let points: Int
        let wins: Int
        let rank: Int
        var id: Int { userId }
    }
    struct Game: Decodable {
        let difficulty: Int
        let won: Bool
        let reason: String
        let elapsedMs: Double
        let mistakes: Int?
        let change: Int
        let finishedAt: Double
    }

    let entries: [Entry]
    let me: Entry?
    let player: RankedPlayer?
    let playing: Bool?
    let recent: [Game]?
}

struct DailyBoard: Decodable {
    struct Entry: Decodable, Identifiable, Equatable {
        let userId: Int
        let nickname: String
        let hintsUsed: Int
        let elapsedMs: Double
        let rank: Int
        var id: Int { userId }
    }

    let entries: [Entry]
    let me: Entry?
}

struct DailyScore: Codable, Equatable {
    /// False if the player carried on after three mistakes.
    var ranked: Bool
}

/// One saved thing in the account. `stateBlob` is hex for a game, and JSON for the scores and statistics.
struct CloudCopy: Decodable {
    let revision: Int
    let editedAt: Double
    let stateBlob: String?
}

struct CloudCopies: Decodable {
    let slots: [String: CloudCopy]
    let serverTime: Double
}

struct Revision: Decodable { let revision: Int }
