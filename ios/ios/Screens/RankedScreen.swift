import SwiftUI

/// The player's rank, the main leaderboard, the latest games and how ranks work (see ranked/ranked.js).
struct RankedScreen: View {
    let model: GameModel
    let onPlay: () -> Void
    @State private var board: RankedBoard?
    @State private var problem = ""
    @State private var start = 0

    private var cloud: Cloud { model.cloud }

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                if cloud.account.isSignedIn {
                    standing
                    if !problem.isEmpty { problemCard }
                    if let board {
                        leaderboard(board)
                        recent(board.recent ?? [])
                    }
                } else {
                    invitation
                }
                RanksExplained(mine: cloud.account.isSignedIn ? cloud.player.map { Rank(points: $0.points).rank } : nil)
            }
            .foregroundStyle(Theme.ink)
            .padding()
        }
        .background(Theme.page)
        .navigationTitle("Ranked")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: LoadKey(isSignedIn: cloud.account.isSignedIn, name: cloud.account.details.nickname, outcome: cloud.outcome)) {
            await load()
        }
        .refreshable { await load() }
    }

    private struct LoadKey: Equatable { let isSignedIn: Bool, name: String, outcome: RankedOutcome? }

    private func load() async {
        guard cloud.account.isSignedIn else {
            (board, problem) = (nil, "")
            return
        }
        do {
            (board, problem) = (try await cloud.rankedBoard(), "")
        } catch {
            if Task.isCancelled { return }
            problem = switch (error as? RequestError)?.status {
            case 0: "The server could not be reached. Check your connection and try again."
            case 404: "Ranked games are not open yet. Try again later."
            default: "Your rank could not be loaded. Try again later."
            }
        }
    }

    private var problemCard: some View {
        Card(kicker: "Problem", title: "Not up to date") {
            Text(problem)
            Button("Try again") { Task { await load() } }.buttonStyle(PaperButtonStyle())
        }
    }

    private var invitation: some View {
        let expired = cloud.account.details.expired
        return Card(kicker: "Ranked", title: expired ? "You have been signed out" : "Climb from Bronze to Legend") {
            HStack { ForEach(Rank.names.indices, id: \.self) { RankEmblem(rank: $0).frame(maxWidth: .infinity) } }
            Text(expired ? "Sign in again to see your rank and keep playing."
                : "Win ranked games to earn points. The puzzles get harder as you rise.")
            AccountButton(cloud: cloud, label: "Sign in to play ranked", isMain: true)
        }
    }

    // MARK: - Your rank

    private var isPlaying: Bool { board?.playing == true || model.hasRankedGame }

    @ViewBuilder
    private var standing: some View {
        if let player = cloud.player, player.mayChoose && !isPlaying {
            choice
        } else if let player = cloud.player {
            let place = Rank(points: player.points)
            Card(kicker: "Your rank", title: place.name) {
                HStack(spacing: 16) {
                    RankEmblem(points: player.points, size: 72)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(place.next == nil ? GameText.count(player.points, "point") : "\(place.into) of 100 points").font(.headline)
                        RankBar(points: player.points)
                    }
                }
                play
                if let level = Engine.Level(rawValue: player.difficulty) {
                    Text("Next puzzle: \(level.label)" + (player.loss > 0 ? " · a loss costs \(GameText.count(player.loss, "point"))" : ""))
                        .font(.subheadline)
                }
                ForEach([RankText.firstGames(player), RankText.decay(player, nowMs: Engine.nowMs)].filter { !$0.isEmpty }, id: \.self) {
                    Text($0).font(.subheadline).foregroundStyle(Theme.muted)
                }
                Divider()
                LabeledContent("Wins", value: player.wins.formatted())
                LabeledContent("Losses", value: player.losses.formatted())
                LabeledContent("Win streak", value: player.streak.formatted())
                // Decided when the placement ends.
                LabeledContent("Best rank", value: player.placement == nil ? Rank(points: player.best).name : "–")
            }
        } else {
            Card(kicker: "Ranked", title: "Your rank") { if problem.isEmpty { ProgressView() } else { play } }
        }
    }

    private var play: some View {
        Button(isPlaying ? "Continue your game" : "Play ranked") {
            onPlay()
            Task { await model.startRanked(level: start) }
        }
        .buttonStyle(PaperButtonStyle(isMain: true))
    }

    /// A new player chooses where to start, once.
    private var choice: some View {
        Card(kicker: "Before your first game", title: "Where do you want to start?") {
            ForEach(0..<4, id: \.self) { level in
                Button { start = level } label: {
                    HStack(spacing: 12) {
                        RankEmblem(rank: level)
                        VStack(alignment: .leading) {
                            Text(Rank.names[level]).font(.headline)
                            Text("\(RankText.levels[level].label) puzzles").font(.caption).foregroundStyle(Theme.muted)
                        }
                        Spacer()
                        Image(systemName: start == level ? "checkmark.circle.fill" : "circle").foregroundStyle(Theme.pen)
                    }
                    .padding(10)
                    .background(start == level ? Theme.selected : Theme.cell, in: .rect(cornerRadius: 10))
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(start == level ? .isSelected : [])
            }
            Text(RankText.start(start)).font(.subheadline).foregroundStyle(Theme.muted)
            play
        }
    }

    // MARK: - Leaderboard and latest games

    private func leaderboard(_ board: RankedBoard) -> some View {
        let isBelow = board.me.map { me in !board.entries.contains { $0.id == me.id } } ?? false
        return Card(kicker: "All players", title: "Leaderboard") {
            if cloud.account.details.nickname.isEmpty {
                Text("Only players with a name are listed.").font(.subheadline)
                AccountButton(cloud: cloud, label: "Choose your name")
            }
            if board.player?.placement != nil {
                Text("You will be on the leaderboard when your placement is finished.").foregroundStyle(Theme.muted)
            } else if board.entries.isEmpty {
                Text("Nobody is on the leaderboard yet. Finish a game to be the first.").foregroundStyle(Theme.muted)
            }
            ForEach(board.entries + (isBelow ? [board.me].compactMap { $0 } : [])) { entry in
                PlayerRow(place: entry.rank, name: entry.nickname, isMine: entry.id == board.me?.id,
                          onReport: { try await cloud.report(entry.id) }) {
                    VStack(alignment: .trailing) {
                        Text("\(entry.points.formatted()) points").font(.subheadline)
                        Text(Rank(points: entry.points).name).font(.caption).foregroundStyle(Theme.muted)
                    }
                    RankEmblem(points: entry.points, size: 24, showsDivision: false)
                }
            }
        }
    }

    @ViewBuilder
    private func recent(_ games: [RankedBoard.Game]) -> some View {
        if !games.isEmpty {
            Card(kicker: "Your ranked games", title: "Latest games") {
                ForEach(Array(games.enumerated()), id: \.offset) { _, game in
                    HStack {
                        VStack(alignment: .leading) {
                            Text("\(game.won ? "Won" : "Lost") · \(Engine.Level(rawValue: game.difficulty)?.label ?? "")").font(.headline)
                            Text(details(game)).font(.caption).foregroundStyle(Theme.muted)
                        }
                        Spacer()
                        Text(RankText.signed(game.change)).font(.headline).monospacedDigit()
                            .foregroundStyle(game.change > 0 ? Theme.good : game.change < 0 ? Theme.wrong : Theme.muted)
                            .accessibilityLabel("\(game.change) points")
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }

    private func details(_ game: RankedBoard.Game) -> String {
        let how = game.won ? Scores.time(Int(game.elapsedMs / 1000)) : switch game.reason {
        case "gave up": "Gave up"
        case "out of time": "Not finished in time"
        default: game.mistakes == 1 ? "A wrong digit" : "Three mistakes"
        }
        let when = Date(timeIntervalSince1970: game.finishedAt / 1000)
        return "\(how) · \(when.formatted(.dateTime.month(.abbreviated).day()))"
    }
}

/// How ranks work, in the words of ranked/ranked.html.
private struct RanksExplained: View {
    /// The player's rank, 0 to 7.
    let mine: Int?

    private static let sections: [(title: String, lines: [String])] = [
        ("Winning", ["A win earns 20 points.", "A fast win earns up to 15 more.",
                     "From your third win in a row, each win earns 5 more."]),
        ("Losing", ["One wrong digit ends the game. You also lose if you give up or don’t finish within a day.",
                    "A loss costs 5 points in Bronze, rising to 25 in Legend.",
                    "A loss stops at the bottom of your rank. If you lose again from there, you drop a rank.",
                    "In Diamond and above, you lose 10 points a day after 30 days without a finished ranked game. This stops at Emerald III, or when you finish a game."]),
        ("Your first games", ["Before your first game, you choose where to start: Bronze, Silver, Gold or Emerald. You can choose only once.",
                              "From Bronze, wins count double and losses cost nothing in your first 5 games.",
                              "From a higher rank, 5 placement games decide where you belong, up to Emerald III. Wins count double.",
                              "Your third placement loss moves you down a rank. You then play two more games, and each loss moves you down again.",
                              "You join the leaderboard when your placement is finished."]),
        ("Good to know", ["There are no hints, and the clock never stops, even if you close the app.",
                          "Ordinary games and the daily puzzle don’t change your rank."]),
    ]

    var body: some View {
        DisclosureGroup("How ranks work") {
            VStack(alignment: .leading, spacing: 10) {
                Text("There are eight ranks, each with three divisions: I, II and III. Every 100 points takes you up a division.")
                ForEach(Rank.names.indices, id: \.self) { rank in
                    HStack {
                        RankEmblem(rank: rank)
                        Text(Rank.names[rank]).fontWeight(rank == mine ? .bold : .regular)
                        Spacer()
                        Text(rank == mine ? "You are here" : "\(RankText.levels[rank].label) puzzles").foregroundStyle(Theme.muted)
                    }
                    .accessibilityElement(children: .combine)
                }
                ForEach(Self.sections, id: \.title) { section in
                    Text(section.title).font(.headline).padding(.top, 6).accessibilityAddTraits(.isHeader)
                    ForEach(section.lines, id: \.self) { Text("• " + $0) }
                }
            }
            .font(.subheadline)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 8)
        }
        .font(.headline)
        .padding(16)
        .background(Theme.surface, in: .rect(cornerRadius: 14))
    }
}
