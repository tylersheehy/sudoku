import Foundation
@testable import ios

/// Stands in for the real server: one account, with syncing that checks revisions the way server/sync.cpp does.
@MainActor
final class FakeServer {
    struct Request {
        let method: String, path: String, body: [String: Any], token: String?
    }
    var requests: [Request] = []
    var isOffline = false
    /// Fixed answers, by path. Anything else gets a 404.
    var answers: [String: (status: Int, body: [String: Any])] = [:]
    private var slots: [String: [String: Any]] = [:]

    var transport: Server.Transport {
        { [self] request in
            if isOffline { throw URLError(.notConnectedToInternet) }
            let url = request.url!, sent = request.httpBody ?? Data()
            let body = (try? JSONSerialization.jsonObject(with: sent)) as? [String: Any] ?? [:]
            let method = request.httpMethod ?? "GET"
            requests.append(Request(method: method, path: url.path(), body: body,
                                    token: request.value(forHTTPHeaderField: "Authorization")))
            let (status, reply) = answer(method, url.path(), body)
            return (try JSONSerialization.data(withJSONObject: reply),
                    HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: nil)!)
        }
    }

    private func answer(_ method: String, _ path: String, _ body: [String: Any]) -> (Int, [String: Any]) {
        if let fixed = answers[path] { return fixed }
        switch path {
        case "/v1/auth/google": return (200, ["user_id": 7, "nickname": "Tester", "token": "session"])
        case "/v1/daily": return (200, ["day": 1])
        case "/v1/sync": return (200, ["slots": slots, "server_time": Int(Engine.nowMs)])
        case _ where path.hasPrefix("/v1/sync/"):
            let slot = String(path.dropFirst("/v1/sync/".count)), revision = slots[slot]?["revision"] as? Int ?? 0
            guard body["base_revision"] as? Int == revision else {
                return (409, slots[slot] ?? ["revision": 0, "edited_at": 0, "state_blob": NSNull()])
            }
            slots[slot] = ["revision": revision + 1, "edited_at": body["edited_at"]!, "state_blob": body["state_blob"]!]
            return (200, ["revision": revision + 1, "edited_at": body["edited_at"]!])
        default: return (404, ["error": "not found"])
        }
    }

    func sent(_ path: String) -> [Request] { requests.filter { $0.path == path } }
}

/// A phone with its own empty storage.
@MainActor
struct TestPhone {
    let store: SaveData
    let tokens = MemoryToken()
    let model: GameModel
    var cloud: Cloud { model.cloud }
    var records: Records { model.records }

    init(_ server: FakeServer = FakeServer()) {
        store = SaveData(defaults: UserDefaults(suiteName: "test-" + UUID().uuidString)!)
        let records = Records(store: store)
        model = GameModel(records: records, cloud: Cloud(records: records, tokens: tokens, transport: server.transport))
    }

    /// The same phone after the app was closed and opened again.
    func reopened(_ server: FakeServer = FakeServer()) -> GameModel {
        let records = Records(store: store)
        return GameModel(records: records, cloud: Cloud(records: records, tokens: tokens, transport: server.transport))
    }
}

extension GameModel {
    /// Fills in every open cell correctly.
    func solve() {
        for cell in 0..<81 {
            guard let game = view, !game.isLocked(cell) else { continue }
            selected = cell
            press(Int(game.solution[cell]))
        }
    }

    /// Enters a wrong digit in the first open cell.
    func blunder() {
        guard let game = view, let cell = (0..<81).first(where: { !game.isLocked($0) && game.values[$0] == 0 }) else { return }
        selected = cell
        press(Int(game.solution[cell]) % 9 + 1)
    }
}
