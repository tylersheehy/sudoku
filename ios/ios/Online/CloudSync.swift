import Foundation

/// The scores, statistics, lessons and streak, as the account keeps them. Parts nobody has yet are left out.
struct Progress: Codable {
    var v = 1
    var scores: [ScoreEntry]?
    var stats: Stats?
    var lessons: [String: Bool]?
    var streak: Streak?

    /// The same progress always gives the same text, so two copies can be compared.
    var text: String {
        if scores == nil && stats == nil && lessons == nil && streak == nil { return "" }
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return (try? encoder.encode(self)).map { String(decoding: $0, as: UTF8.self) } ?? ""
    }
}

/// What has been synced so far.
struct SyncState: Codable {
    struct Slot: Codable {
        var revision: Int
        var editedAt: Double
    }

    /// How far this phone's clock is behind the server's, in milliseconds.
    var offset = 0.0
    /// The same, measured when the ranked game started.
    var rankedOffset: Double?
    var slots: [String: Slot] = [:]
    /// The progress as last sent or received, and when it last changed here.
    var progressText = ""
    var progressEditedAt = 0.0
}

/// Keeps saved games and progress the same on every device the player signs in on. The newest save wins
/// (see background/cloud-sync.js).
final class CloudSync {
    private struct Upload: Encodable {
        let baseRevision: Int
        let editedAt: Int
        let stateBlob: String
    }
    private struct LocalCopy {
        var editedAt = 0.0, blob = "", day = 0
    }
    private enum Keep { case cloud, local, both }

    private static let progress = "progress"
    private static let gameSlots: [(slot: String, key: String)] = [("game", SaveKeys.game)]
        + Engine.Level.allCases.map { ("daily-\($0.rawValue)", SaveKeys.daily($0)) }

    private let store: SaveData
    private let server: Server
    /// Called after a copy from the account has replaced this phone's: the key it is saved under.
    var onArrival: (String) -> Void = { _ in }

    init(store: SaveData, server: Server) {
        self.store = store
        self.server = server
    }

    var state: SyncState {
        get { store.get(SaveKeys.sync) ?? SyncState() }
        set { store.set(SaveKeys.sync, newValue) }
    }

    private func localProgress() -> Progress {
        Progress(scores: store.get(SaveKeys.scores), stats: store.get(SaveKeys.stats),
                 lessons: store.get(SaveKeys.lessons), streak: store.get(SaveKeys.streak))
    }

    /// Remembers when the scores, statistics, lessons or streak changed. False if it was our own change, from the account.
    func noteProgress() -> Bool {
        guard localProgress().text != state.progressText else { return false }
        state.progressEditedAt = Engine.nowMs
        return true
    }

    /// Sends and fetches whatever is newer, and returns the clock difference.
    func syncAll() async throws -> Double {
        let asked = Engine.nowMs
        let copies: CloudCopies = try await server.get("/v1/sync")
        // Half the wait is a fair guess at when the server read its clock. Small differences don't matter.
        let offset = (copies.serverTime - (asked + Engine.nowMs) / 2).rounded()
        state.offset = abs(offset) > 2000 ? offset : 0
        for (slot, key) in Self.gameSlots + [(Self.progress, "")] {
            do {
                try await sync(slot, key, copies.slots[slot])
            } catch let error as RequestError where !error.canWait {
                print("\(slot) could not be synced: \(error.reason)") // one bad save shouldn't stop the others
            }
        }
        return state.offset
    }

    private func sync(_ slot: String, _ key: String, _ first: CloudCopy?) async throws {
        var cloud = first
        for _ in 0..<3 {
            let local = localCopy(slot, key) // read again each time: the player may have moved meanwhile
            switch choose(slot, local, cloud) {
            case .both: return
            case .cloud:
                if let cloud { take(slot, key, cloud) }
                return
            case .local: break
            }
            let upload = Upload(baseRevision: cloud?.revision ?? 0, editedAt: Int(max(0, local.editedAt + state.offset)),
                                stateBlob: local.blob)
            do {
                let saved: Revision = try await server.put("/v1/sync/" + slot, upload)
                state.slots[slot] = SyncState.Slot(revision: saved.revision, editedAt: local.editedAt)
                if slot == Self.progress { state.progressText = local.blob }
                return
            } catch let error as RequestError where error.status == 409 {
                cloud = try? Server.decoder.decode(CloudCopy.self, from: error.data) // another device saved first
            }
        }
        throw RequestError(status: 0, reason: "busy") // try again later
    }

    private func localCopy(_ slot: String, _ key: String) -> LocalCopy {
        if slot == Self.progress {
            let blob = localProgress().text, state = state
            let isNew = !blob.isEmpty && blob != state.progressText
            return LocalCopy(editedAt: isNew ? max(1, state.progressEditedAt) : 0, blob: blob)
        }
        guard let saved: SavedGame = store.get(key), let game = SaveReader(saved) else { return LocalCopy() }
        return LocalCopy(editedAt: game.editedAt(saved), blob: Hex.text(game.bytes), day: game.day)
    }

    private func choose(_ slot: String, _ local: LocalCopy, _ cloud: CloudCopy?) -> Keep {
        let known = state.slots[slot]
        let changed: Keep = local.editedAt > (known?.editedAt ?? 0) ? .local : .both
        guard let cloud, let blob = cloud.stateBlob else { return changed }
        let isNew = cloud.revision != known?.revision
        if slot.hasPrefix("daily-") {
            // Only the latest day's puzzle of each level is kept. Finishing an earlier one here must not replace it there.
            let day = Hex.data(blob).flatMap { SaveReader($0) }?.day ?? 0
            if day < local.day { return changed }
            if day > local.day { return isNew ? .cloud : .both }
            if local.editedAt == 0 { return .cloud } // the same puzzle, only just opened here
        }
        if !isNew { return changed }
        if slot == Self.progress && known == nil { return .cloud } // the first time on this phone
        return changed == .both || cloud.editedAt >= local.editedAt + state.offset ? .cloud : .local
    }

    /// Puts the account's copy in place of this phone's.
    private func take(_ slot: String, _ key: String, _ cloud: CloudCopy) {
        let blob = cloud.stateBlob ?? "", movedAt = cloud.editedAt - state.offset
        if slot == Self.progress {
            guard let progress = try? JSONDecoder().decode(Progress.self, from: Data(blob.utf8)) else {
                print("The account's scores could not be read, so this phone's are kept.")
                return
            }
            let before = localProgress().text
            // The first time on a phone, its own scores are replaced. Keep a copy, just in case.
            if state.slots[slot] == nil && !before.isEmpty { store.set(SaveKeys.beforeSignIn, before) }
            // Older versions don't send a streak. This phone's own is kept then.
            if let scores = progress.scores { store.set(SaveKeys.scores, scores) }
            if let stats = progress.stats { store.set(SaveKeys.stats, stats) }
            if let lessons = progress.lessons { store.set(SaveKeys.lessons, lessons) }
            if let streak = progress.streak { store.set(SaveKeys.streak, streak) }
            state.progressText = progress.text
        } else if let record = Hex.data(blob).flatMap({ SaveReader($0) })?.record(movedAt: movedAt) {
            store.set(key, record)
        } else {
            print("The account's saved game could not be read: \(slot)")
        }
        state.slots[slot] = SyncState.Slot(revision: cloud.revision, editedAt: movedAt)
        onArrival(slot == Self.progress ? SaveKeys.scores : key)
    }
}
