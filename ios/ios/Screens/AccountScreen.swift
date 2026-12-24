import AuthenticationServices
import SwiftUI

/// Opens the account window. Everyone starts as a guest.
struct AccountButton: View {
    let cloud: Cloud
    var label: String?
    var isMain = false
    @State private var isOpen = false

    var body: some View {
        Button(label ?? (cloud.account.isSignedIn ? "Your account" : "Sign in")) { isOpen = true }
            .buttonStyle(PaperButtonStyle(isMain: isMain))
            .sheet(isPresented: $isOpen) { AccountScreen(cloud: cloud) }
    }
}

/// Signing in and out, the leaderboard name, and deleting the account (see shared/account-window.js).
struct AccountScreen: View {
    let cloud: Cloud
    @State private var status = ""
    @State private var isBusy = false
    @State private var isDeleting = false
    @State private var nonce = ""
    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.webAuthenticationSession) private var webSession

    private static let offline = "The server could not be reached. Try again later."
    private var account: Account { cloud.account }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text(introduction)
                    if account.isSignedIn { signedIn } else { signedOut }
                    if isBusy { ProgressView() }
                    if !status.isEmpty { Text(status).font(.headline) }
                    Link("Privacy policy", destination: URL(string: "https://tylersheehy.github.io/sudoku/privacy")!)
                }
                .foregroundStyle(Theme.ink)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding()
            }
            .background(Theme.page)
            .navigationTitle(account.isSignedIn ? "Your account" : "Sign in")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
        .confirmationDialog("Delete your account?", isPresented: $isDeleting, titleVisibility: .visible) {
            Button("Delete my account", role: .destructive) { delete() }
            Button("Keep my account", role: .cancel) {}
        } message: {
            Text("This removes your name, your rank, your leaderboard times and your synced games from the server for good. Games and scores on this phone stay.")
        }
    }

    private var introduction: String {
        let details = account.details
        if account.isSignedIn {
            return details.nickname.isEmpty ? "Signed in, and your games are synced. Choose a name to appear on the leaderboard."
                : "Signed in. Your leaderboard name is \(details.nickname)."
        }
        return details.expired
            ? "You have been signed out because it has been a while. Sign in again to keep syncing. Your games are still here."
            : "Play ranked games, compare your times with other players, and carry your games between devices."
    }

    @ViewBuilder
    private var signedOut: some View {
        Button("Sign in with Google") { signInWithGoogle() }
            .buttonStyle(PaperButtonStyle(isMain: true))
            .disabled(isBusy)
        SignInWithAppleButton(.signIn) { request in
            nonce = GoogleSignIn.randomText()
            request.nonce = GoogleSignIn.fingerprint(of: nonce)
        } onCompletion: { result in
            signInWithApple(result)
        }
        .signInWithAppleButtonStyle(colorScheme == .dark ? .white : .black)
        .frame(height: 48)
        .disabled(isBusy)
        Text("To share your games with the Chrome extension, sign in with the same Google account. Apple and Google sign-ins are separate accounts.")
            .font(.subheadline).foregroundStyle(Theme.muted)
        if !account.details.expired {
            Text("If you have signed in before, the scores and statistics from your account replace the ones on this phone. Only an account number is taken from Google or Apple, never your name or email address.")
                .font(.subheadline).foregroundStyle(Theme.muted)
        }
    }

    @ViewBuilder
    private var signedIn: some View {
        NameForm(cloud: cloud)
        Button("Sign out") {
            run { await cloud.signOut(); return "You are signed out. Your games are still on this phone." }
        }
        .buttonStyle(PaperButtonStyle())
        Button("Delete my account") { isDeleting = true }
            .buttonStyle(PaperButtonStyle())
            .foregroundStyle(Theme.wrong)
    }

    private func signInWithGoogle() {
        run {
            do {
                try await cloud.signIn(google: try await GoogleSignIn.signIn(with: webSession))
                return "You are signed in."
            } catch GoogleSignIn.Problem.cancelled {
                return "Sign-in was cancelled."
            } catch GoogleSignIn.Problem.failed {
                return "Google sign-in did not work. Try again later."
            } catch {
                return Self.offline
            }
        }
    }

    private func signInWithApple(_ result: Result<ASAuthorization, Error>) {
        guard case .success(let answer) = result, let credential = answer.credential as? ASAuthorizationAppleIDCredential,
              let token = credential.identityToken.flatMap({ String(data: $0, encoding: .utf8) }) else {
            var isCancelled = false
            if case .failure(let error) = result { isCancelled = (error as? ASAuthorizationError)?.code == .canceled }
            status = isCancelled ? "Sign-in was cancelled." : "Apple sign-in did not work. Try again later."
            return
        }
        let rawNonce = nonce
        run {
            do {
                try await cloud.signIn(apple: token, nonce: rawNonce)
                return "You are signed in."
            } catch let error as RequestError where error.status == 503 {
                return "Apple sign-in is not ready yet. Try again later."
            } catch {
                return Self.offline
            }
        }
    }

    private func delete() {
        run {
            do {
                try await cloud.deleteAccount()
                return "Your account was deleted."
            } catch let error as RequestError where error.status == 401 {
                return "Sign in again first, then delete your account."
            } catch {
                return "Your account was not deleted. " + Self.offline
            }
        }
    }

    /// Runs one thing at a time, and shows how it went.
    private func run(_ work: @escaping () async -> String) {
        guard !isBusy else { return }
        (isBusy, status) = (true, "")
        Task {
            status = await work()
            isBusy = false
        }
    }
}

/// Choosing or changing the leaderboard name.
private struct NameForm: View {
    let cloud: Cloud
    @State private var name = ""
    @State private var message = ""
    @State private var isSaving = false

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Your leaderboard name").font(.headline)
            TextField("Name", text: $name)
                .textFieldStyle(.roundedBorder)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.done)
                .onSubmit(save)
            Text("Everyone can see it, so don’t use your real name. 3 to 20 English letters, digits, spaces, _ or -. You can change it once a day.")
                .font(.caption).foregroundStyle(Theme.muted)
            if !message.isEmpty { Text(message).font(.subheadline.weight(.semibold)) }
            Button("Save name", action: save).buttonStyle(PaperButtonStyle(isMain: true)).disabled(isSaving)
        }
        .onAppear { name = cloud.account.details.nickname }
    }

    private func save() {
        let wanted = name.trimmingCharacters(in: .whitespaces)
        guard wanted.wholeMatch(of: /[A-Za-z0-9 _\-]{3,20}/) != nil else {
            message = "Use 3 to 20 English letters, digits, spaces, _ or -."
            return
        }
        isSaving = true
        Task {
            do {
                try await cloud.rename(wanted)
                message = "Your name was saved."
            } catch {
                let problem = error as? RequestError
                message = switch problem?.status {
                case 409: "Someone else has that name. Try another."
                case 400: "That name is not allowed. Try another."
                case 429 where problem?.reason == "one change per day": "You can change your name once a day. Try again tomorrow."
                case 401: "You have been signed out. Sign in again."
                default: "The server could not be reached. Try again later."
                }
            }
            isSaving = false
        }
    }
}
