import Foundation
import Observation
import Security

/// Where the session token is kept: the Keychain in the app, memory in tests.
protocol TokenStore: AnyObject {
    var token: String { get set }
}

final class MemoryToken: TokenStore {
    var token = ""
}

final class KeychainToken: TokenStore {
    private let query: [CFString: Any] = [
        kSecClass: kSecClassGenericPassword, kSecAttrService: "sudoku-for-fun", kSecAttrAccount: "session",
    ]
    private var known: String?

    var token: String {
        get {
            if let known { return known }
            var found: CFTypeRef?
            var search = query
            search[kSecReturnData] = true
            let status = SecItemCopyMatching(search as CFDictionary, &found)
            let text = status == errSecSuccess ? (found as? Data).flatMap { String(data: $0, encoding: .utf8) } : nil
            // Before the phone is first unlocked the Keychain can't be read. Look again next time then.
            if status == errSecSuccess || status == errSecItemNotFound { known = text ?? "" }
            return text ?? ""
        }
        set {
            known = newValue
            SecItemDelete(query as CFDictionary)
            guard !newValue.isEmpty else { return }
            var item = query
            item[kSecValueData] = Data(newValue.utf8)
            item[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            SecItemAdd(item as CFDictionary, nil)
        }
    }
}

/// Who is signed in. The account number is kept after signing out, so signing in again carries on where syncing stopped.
@Observable
final class Account {
    struct Details: Codable, Equatable {
        var id = 0
        var nickname = ""
        /// The session ran out, so the player has to sign in again.
        var expired = false
    }

    private(set) var details: Details
    private(set) var isSignedIn: Bool
    @ObservationIgnored private let store: SaveData
    @ObservationIgnored private let tokens: TokenStore

    init(store: SaveData, tokens: TokenStore) {
        self.store = store
        self.tokens = tokens
        let saved: Details? = store.get(SaveKeys.account)
        details = saved ?? Details()
        // The Keychain outlives a deleted app. Without the account's details, a token left there means nothing.
        isSignedIn = saved != nil && !tokens.token.isEmpty
    }

    var token: String { isSignedIn ? tokens.token : "" }

    func signIn(id: Int, nickname: String, token: String) {
        update(Details(id: id, nickname: nickname), token: token)
    }

    func rename(_ nickname: String) {
        details.nickname = nickname
        store.set(SaveKeys.account, details)
    }

    func renew(_ token: String) { tokens.token = token }

    func signOut(expired: Bool = false) {
        update(Details(id: details.id, nickname: details.nickname, expired: expired), token: "")
    }

    func forget() { update(Details(), token: "") }

    private func update(_ details: Details, token: String) {
        tokens.token = token
        store.set(SaveKeys.account, details)
        self.details = details
        isSignedIn = !token.isEmpty
    }
}
