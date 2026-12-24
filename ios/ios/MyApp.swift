import SwiftUI

@main struct MyApp: App {
    @State private var model: GameModel
    @State private var path: [Page] = []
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
            .onChange(of: scenePhase, initial: true) { _, phase in
                if phase == .active { Task { await model.cloud.catchUp() } }
                if phase == .background { model.cloud.catchUpBeforeSleep() }
            }
            #if DEBUG
            .task { await PicturePages.open(model: model, path: $path) }
            #endif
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
