import AuthenticationServices
import CryptoKit
import Foundation
import SwiftUI

/// Signs in with Google in a web window, and returns a short-lived proof for our server. "openid" only identifies the
/// account: we never ask Google for a name or an email address.
enum GoogleSignIn {
    enum Problem: Error { case cancelled, failed }

    private static let client = "621723618058-faosa03qgpklshi9eukkgjupmecuon2t"
    private static let scheme = "com.googleusercontent.apps." + client
    private static let redirect = scheme + ":/oauth2redirect"

    private struct Tokens: Decodable { let access_token: String }

    static func signIn(with session: WebAuthenticationSession) async throws -> String {
        // The secret stays here, and only its fingerprint goes out first (PKCE). Someone who sees the reply can't use it.
        let secret = randomText(), state = randomText()
        let fingerprint = webSafe(Data(SHA256.hash(data: Data(secret.utf8))))
        var page = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        page.queryItems = query([
            "client_id": client + ".apps.googleusercontent.com", "redirect_uri": redirect, "response_type": "code",
            "scope": "openid", "code_challenge": fingerprint, "code_challenge_method": "S256", "state": state,
        ])
        let reply: URL
        do {
            reply = try await session.authenticate(using: page.url!, callback: .customScheme(scheme), additionalHeaderFields: [:])
        } catch let error as ASWebAuthenticationSessionError where error.code == .canceledLogin {
            throw Problem.cancelled
        } catch {
            throw Problem.failed
        }
        let answer = URLComponents(url: reply, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func value(_ name: String) -> String? { answer.first { $0.name == name }?.value }
        if value("error") == "access_denied" { throw Problem.cancelled }
        guard value("state") == state, let code = value("code") else { throw Problem.failed }

        var form = URLComponents()
        form.queryItems = query([
            "client_id": client + ".apps.googleusercontent.com", "redirect_uri": redirect, "grant_type": "authorization_code",
            "code": code, "code_verifier": secret,
        ])
        var request = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        // A plus sign would be read as a space.
        request.httpBody = form.percentEncodedQuery.map { Data($0.replacing("+", with: "%2B").utf8) }
        guard let (data, _) = try? await URLSession.shared.data(for: request),
              let tokens = try? JSONDecoder().decode(Tokens.self, from: data) else { throw Problem.failed }
        return tokens.access_token
    }

    private static func query(_ values: [String: String]) -> [URLQueryItem] {
        values.map { URLQueryItem(name: $0.key, value: $0.value) }
    }

    /// 43 unpredictable characters.
    static func randomText() -> String {
        webSafe(Data((0..<32).map { _ in UInt8.random(in: .min ... .max) }))
    }

    private static func webSafe(_ data: Data) -> String {
        data.base64EncodedString().replacing("+", with: "-").replacing("/", with: "_").replacing("=", with: "")
    }

    /// What Apple is given instead of the nonce itself: its SHA-256 in lowercase hex.
    static func fingerprint(of nonce: String) -> String { Hex.text(Array(SHA256.hash(data: Data(nonce.utf8)))) }
}
