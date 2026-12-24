import SwiftUI

/// Covers the board while a puzzle is made, when paused, after three mistakes, or if something went wrong.
struct BoardCover: View {
    let model: GameModel
    let cover: GameModel.Cover
    let onNewGame: () -> Void

    var body: some View {
        VStack(spacing: 14) {
            Text(title).font(.system(.title, design: .serif, weight: .bold)).accessibilityAddTraits(.isHeader)
            Text(text).multilineTextAlignment(.center).foregroundStyle(Theme.muted)
            actions.frame(maxWidth: 240)
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.surface.opacity(0.95))
    }

    private var title: String {
        switch cover {
        case .settingUp: "Setting up"
        case .paused: "Paused"
        case .threeMistakes: "Three mistakes"
        case .problem(let problem): problem.title
        }
    }

    private var text: String {
        let level = model.level.label
        switch cover {
        case .settingUp:
            if model.isRanked { return "Finding a puzzle for your rank." }
            return model.isDaily ? "Opening the \(level) puzzle for \(DailyDates.name(of: model.day))."
                : "Finding a \(level) puzzle. Harder levels can take a few seconds."
        case .paused:
            return model.isNonStop
                ? "The board is hidden. The clock keeps running in a \(model.isRanked ? "ranked game" : "daily puzzle")."
                : "The board is hidden and the clock is stopped."
        case .threeMistakes:
            return model.isDaily ? "Keep playing without a limit. The clock is still running."
                : "Keep playing without a limit, or start a new puzzle."
        case .problem(let problem):
            return problem.text
        }
    }

    @ViewBuilder
    private var actions: some View {
        switch cover {
        case .settingUp: ProgressView()
        case .paused:
            Button("Resume") { model.resume() }.buttonStyle(PaperButtonStyle(isMain: true))
        case .threeMistakes:
            Button("Keep playing") { model.keepPlaying() }.buttonStyle(PaperButtonStyle(isMain: true))
            if !model.isDaily { Button("New game", action: onNewGame).buttonStyle(PaperButtonStyle()) }
        case .problem(.signedOut):
            AccountButton(cloud: model.cloud, label: "Sign in", isMain: true)
            Button("Try again") { Task { await model.retry() } }.buttonStyle(PaperButtonStyle())
        case .problem(let problem):
            Button(problem == .late ? "Play again" : problem != .unreadableSave ? "Try again"
                : model.isDaily ? "Start this puzzle again" : "New game") {
                Task { await model.retry() }
            }
            .buttonStyle(PaperButtonStyle(isMain: true))
        }
    }
}

private extension GameModel.Problem {
    var title: String {
        switch self {
        case .noPuzzle, .noStart: "The game could not start"
        case .unreadableSave: "Saved game not opened"
        case .signedOut: "Sign in to play ranked"
        case .offline: "No connection"
        case .busyServer: "The server is busy"
        case .oldServer: "Ranked is not ready yet"
        case .late: "Out of time"
        }
    }

    var text: String {
        switch self {
        case .noPuzzle: "No puzzle turned up. Please try again."
        case .noStart: "Something went wrong. Your rank has not changed."
        case .unreadableSave: "Your saved game could not be read. A copy has been kept, and you can start a new puzzle."
        case .signedOut: "Your rank is kept with your account. Other games don’t need one."
        case .offline: "Ranked games come from the server, and it could not be reached. Other games work offline."
        case .busyServer: "Wait a moment, then try again."
        case .oldServer: "The server is still being updated. Please come back later."
        case .late: "A ranked game has to be finished within a day, so this one counts as a loss."
        }
    }
}
