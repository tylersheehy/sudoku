import Foundation

/// A request that didn't work. `status` is the server's reply, or 0 if it couldn't be reached.
struct RequestError: Error, Equatable {
    var status: Int
    var reason: String
    var data = Data()

    /// Worth trying again later without the player doing anything.
    var isTemporary: Bool { status == 0 || status == 408 || status == 429 || status >= 500 }
    var canWait: Bool { isTemporary || status == 401 }
}

/// Sends requests to the server (see background/account.js). Nothing is sent before the player signs in.
final class Server {
    typealias Transport = (URLRequest) async throws -> (Data, URLResponse)

    static let address = URL(string: "https://sudoku-for-fun.duckdns.org")!

    /// For a reply whose contents don't matter.
    struct Nothing: Codable {}
    private struct Problem: Decodable { let error: String }

    static let decoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return decoder
    }()
    private static let encoder: JSONEncoder = {
        let encoder = JSONEncoder()
        encoder.keyEncodingStrategy = .convertToSnakeCase
        return encoder
    }()

    let account: Account
    private let transport: Transport

    init(account: Account, transport: @escaping Transport) {
        self.account = account
        self.transport = transport
    }

    /// Talks to the real server, without cookies or a cache.
    static func internet() -> Transport {
        let settings = URLSessionConfiguration.ephemeral
        settings.timeoutIntervalForRequest = 20
        settings.httpShouldSetCookies = false
        let session = URLSession(configuration: settings)
        return { try await session.data(for: $0) }
    }

    func get<Reply: Decodable>(_ path: String, _ query: [String: Int] = [:]) async throws -> Reply {
        let items = query.sorted { $0.key < $1.key }.map { "\($0.key)=\($0.value)" }.joined(separator: "&")
        return try await send("GET", items.isEmpty ? path : path + "?" + items, body: nil)
    }

    func post<Reply: Decodable>(_ path: String, _ body: some Encodable) async throws -> Reply {
        try await send("POST", path, body: try Self.encoder.encode(body))
    }

    func put<Reply: Decodable>(_ path: String, _ body: some Encodable) async throws -> Reply {
        try await send("PUT", path, body: try Self.encoder.encode(body))
    }

    func delete(_ path: String) async throws {
        let _: Nothing = try await send("DELETE", path, body: nil)
    }

    private func send<Reply: Decodable>(_ method: String, _ path: String, body: Data?) async throws -> Reply {
        guard let url = URL(string: path, relativeTo: Self.address) else { throw RequestError(status: 400, reason: "address") }
        let signedInWith = account.token
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.httpBody = body
        if body != nil { request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        if !signedInWith.isEmpty { request.setValue("Bearer " + signedInWith, forHTTPHeaderField: "Authorization") }
        let data: Data, reply: HTTPURLResponse
        do {
            let answer = try await transport(request)
            guard let http = answer.1 as? HTTPURLResponse else { throw RequestError(status: 0, reason: "offline") }
            (data, reply) = (answer.0, http)
        } catch {
            throw RequestError(status: 0, reason: "offline")
        }
        // The player may have signed out, or in as someone else, while this was on its way.
        if !signedInWith.isEmpty && account.token == signedInWith {
            if let renewed = reply.value(forHTTPHeaderField: "X-Session-Token") { account.renew(renewed) }
            if reply.statusCode == 401 { account.signOut(expired: true) }
        }
        guard (200..<300).contains(reply.statusCode) else {
            let reason = (try? Self.decoder.decode(Problem.self, from: data))?.error ?? "error"
            throw RequestError(status: reply.statusCode, reason: reason, data: data)
        }
        guard let result = try? Self.decoder.decode(Reply.self, from: data) else {
            throw RequestError(status: 502, reason: "unreadable reply")
        }
        return result
    }
}
