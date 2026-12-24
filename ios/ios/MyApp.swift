import Observation
import SwiftUI
import UIKit

/// Carries Home Screen Quick Actions from UIKit delegates into SwiftUI navigation.
@Observable
final class QuickActionRouter {
    static let shared = QuickActionRouter()
    var pending: String?
}

/// Registers Home Screen Quick Actions and forwards cold-start shortcuts.
final class AppDelegate: NSObject, UIApplicationDelegate {
    static let playRanked = "com.tylersheehy.sudokuforfun.ranked"
    static let dailyPuzzle = "com.tylersheehy.sudokuforfun.daily"
    static let continueGame = "com.tylersheehy.sudokuforfun.continue"

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        application.shortcutItems = [
            UIApplicationShortcutItem(type: Self.playRanked, localizedTitle: "Play Ranked",
                                      localizedSubtitle: nil, icon: UIApplicationShortcutIcon(systemImageName: "trophy")),
            UIApplicationShortcutItem(type: Self.dailyPuzzle, localizedTitle: "Daily Puzzle",
                                      localizedSubtitle: nil, icon: UIApplicationShortcutIcon(systemImageName: "calendar")),
            UIApplicationShortcutItem(type: Self.continueGame, localizedTitle: "Continue Game",
                                      localizedSubtitle: nil, icon: UIApplicationShortcutIcon(systemImageName: "play.fill")),
        ]
        return true
    }

    func application(_ application: UIApplication, configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        if let item = options.shortcutItem {
            QuickActionRouter.shared.pending = item.type
        }
        let config = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

/// Forwards warm-launch Home Screen Quick Actions into the app router.
final class SceneDelegate: NSObject, UIWindowSceneDelegate {
    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem,
                     completionHandler: @escaping (Bool) -> Void) {
        QuickActionRouter.shared.pending = shortcutItem.type
        completionHandler(true)
    }
}

@main struct MyApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @State private var model: GameModel
    @State private var path: [Page] = []
    @State private var quickActions = QuickActionRouter.shared
    @State private var challengeError = false
    @State private var isAskingToReplace = false
    /// The challenge to start if the player agrees to replace their game.
    @State private var waitingChallenge = ""
    @Environment(\.scenePhase) private var scenePhase

    init() {
        let records = Records(store: SaveData())
        let cloud = Cloud(records: records, tokens: KeychainToken(), transport: Server.internet())
        _model = State(initialValue: GameModel(records: records, cloud: cloud))
    }

    var body: some Scene {
        WindowGroup {
            NavigationStack(path: $path) {
                HomeScreen(model: model, path: $path)
                    .navigationDestination(for: Page.self) { open($0) }
            }
            .tint(Theme.pen)
            .preferredColorScheme(model.records.preferences.theme.colorScheme)
            .onOpenURL { handleURL($0) }
            .onChange(of: quickActions.pending, initial: true) { _, action in handleQuickAction(action) }
            .onChange(of: scenePhase, initial: true) { _, phase in
                if phase == .active { Task { await model.cloud.catchUp() } }
                if phase == .background { model.cloud.catchUpBeforeSleep() }
            }
            .alert("Couldn’t open challenge", isPresented: $challengeError) {
                Button("OK", role: .cancel) {}
            } message: {
                Text("That challenge link isn’t valid or the puzzle has more than one solution.")
            }
            .alert("Start this challenge?", isPresented: $isAskingToReplace) {
                Button("Start challenge", role: .destructive) { startChallenge(waitingChallenge) }
                Button("Keep my game", role: .cancel) {}
            } message: {
                Text("Your current game will be replaced.")
            }
            #if DEBUG
            .task { await PicturePages.open(model: model, path: $path) }
            #endif
        }
    }

    private func handleURL(_ url: URL) {
        switch model.readChallenge(url) {
        case .ready(let code): startChallenge(code)
        case .replacesGame(let code):
            waitingChallenge = code
            isAskingToReplace = true
        case .invalid: challengeError = true
        case nil: break
        }
    }

    private func startChallenge(_ code: String) {
        if model.startChallenge(code: code) {
            path = [.game]
        } else {
            challengeError = true
        }
    }

    private func handleQuickAction(_ action: String?) {
        guard let action else { return }
        quickActions.pending = nil
        switch action {
        case AppDelegate.playRanked:
            path = [.ranked]
        case AppDelegate.dailyPuzzle:
            path = [.daily]
        case AppDelegate.continueGame:
            if let saved = model.savedGame, saved.isUnfinished {
                model.continueGame()
                path = [.game]
            } else {
                path = []
            }
        default:
            break
        }
    }

    @ViewBuilder
    private func open(_ page: Page) -> some View {
        switch page {
        case .game: GameScreen(model: model)
        case .daily: DailyScreen(model: model) { path.append(.game) }
        case .ranked: RankedScreen(model: model) { path.append(.game) }
        case .learn: LearnScreen(records: model.records)
        case .lesson(let lesson):
            LessonScreen(lesson: lesson, records: model.records) { technique in
                path.append(.game)
                Task { await model.startPractice(technique) }
            }
        case .scores: ScoresScreen(records: model.records)
        case .stats: StatsScreen(records: model.records)
        case .settings: SettingsScreen(records: model.records, cloud: model.cloud)
        }
    }
}
