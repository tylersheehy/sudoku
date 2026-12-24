import SwiftUI

/// What a finished ranked game earned.
struct RankedCard: View {
    let model: GameModel

    var body: some View {
        VStack(spacing: 12) {
            Text(isWon ? "You won" : "Not this time")
                .font(.system(.title, design: .serif, weight: .bold)).accessibilityAddTraits(.isHeader)
            Text(summary).foregroundStyle(Theme.muted)
            switch model.rankedState {
            case .sent(let result): points(result)
            case .waiting: Text("This game will be counted once the server can be reached. You can close the app.")
            case .signedOut: Text("This game will be counted once you sign in again.")
            case .refused: Text("The server could not count this game, so your rank has not changed.")
            case .sending, nil: ProgressView("Adding up your points…")
            }
            buttons
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .padding(16)
        .background(Theme.surface, in: .rect(cornerRadius: 14))
    }

    private var result: RankedResult? {
        if case .sent(let result) = model.rankedState { result } else { nil }
    }
    private var isWon: Bool { result?.won ?? (model.view?.status == .won) }
    private var oneMistake: Bool { model.view?.oneMistake ?? true }

    private var summary: String {
        if isWon {
            let seconds = result.map { Int($0.elapsedMs / 1000) } ?? model.seconds
            return "\(model.level.label), solved in \(Scores.time(seconds))"
        }
        let reason = result?.reason ?? (model.view?.status == .gaveUp ? "gave up" : "mistakes")
        return RankText.loss(reason, oneMistake: oneMistake)
    }

    @ViewBuilder
    private func points(_ result: RankedResult) -> some View {
        let news = RankText.news(result), after = RankText.after(result)
        RankEmblem(points: result.player.points, size: 72)
        Text(RankText.change(result)).font(.title2.bold())
        if !news.isEmpty { Text(news).font(.headline).foregroundStyle(result.won ? Theme.good : Theme.ink) }
        VStack(spacing: 4) {
            ForEach(RankText.parts(result, oneMistake: oneMistake), id: \.name) { part in
                LabeledContent(part.name, value: part.value)
            }
        }
        .font(.subheadline)
        RankBar(points: result.player.points)
        if !after.isEmpty { Text(after).font(.subheadline).foregroundStyle(Theme.muted) }
    }

    @ViewBuilder
    private var buttons: some View {
        switch model.rankedState {
        case .waiting:
            Button("Try again") { Task { await model.finishRanked() } }.buttonStyle(PaperButtonStyle(isMain: true))
        case .signedOut:
            AccountButton(cloud: model.cloud, label: "Sign in", isMain: true)
        case .sent(let result):
            ShareLink(item: shareCard(for: result)) {
                Label("Share result", systemImage: "square.and.arrow.up")
            }
            .buttonStyle(PaperButtonStyle())
            Button("Play again") { Task { await model.startRanked() } }.buttonStyle(PaperButtonStyle(isMain: true))
        case .refused:
            Button("Play again") { Task { await model.startRanked() } }.buttonStyle(PaperButtonStyle(isMain: true))
        case .sending, nil: EmptyView()
        }
    }

    private func shareCard(for result: RankedResult) -> String {
        let promoted = result.won && result.change > 0
            && Rank(points: result.before).name != Rank(points: result.player.points).name
        return RulesBridge.rankedShareCard(points: result.player.points, change: result.change,
                                           level: result.difficulty, seconds: Int(result.elapsedMs / 1000),
                                           streak: result.player.streak, won: result.won, promoted: promoted)
    }
}
