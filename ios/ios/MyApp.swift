import SwiftUI

@main struct MyApp: App {
    @State private var model = GameModel(records: Records(store: SaveData()))
    @State private var path: [Page] = []

    var body: some Scene {
        WindowGroup {
            NavigationStack(path: $path) {
                HomeScreen(model: model, path: $path)
                    .navigationDestination(for: Page.self) { page in
                        switch page {
                        case .game: GameScreen(model: model)
                        case .scores: ScoresScreen(records: model.records)
                        case .stats: StatsScreen(records: model.records)
                        case .settings: SettingsScreen(records: model.records)
                        }
                    }
            }
            .tint(Theme.pen)
            .preferredColorScheme(model.records.preferences.theme.colorScheme)
            #if DEBUG
            .task { await openPageForPictures() }
            #endif
        }
    }

    #if DEBUG
    /// Opens a page straight away, for the pictures taken by .github/workflows/ios.yml: -showPage game
    private func openPageForPictures() async {
        switch UserDefaults.standard.string(forKey: "showPage") {
        case "game":
            path = [.game]
            await model.startNew(.easy)
            model.select(40)
        case "daily":
            path = [.game]
            await model.openDaily()
        case "paused":
            path = [.game]
            await model.startNew(.easy)
            model.pause()
        case "solved":
            path = [.game]
            await model.startNew(.easy)
            for cell in 0..<81 {
                guard let game = model.view, !game.isLocked(cell) else { continue }
                model.selected = cell
                model.press(Int(game.solution[cell]))
            }
        case "scores": path = [.scores]
        case "stats": path = [.stats]
        case "settings": path = [.settings]
        default: break
        }
    }
    #endif
}
