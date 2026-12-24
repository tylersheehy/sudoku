import SwiftUI

/// Games, wins and times, for all levels or one.
struct StatsScreen: View {
    let records: Records
    @State private var level: Engine.Level?

    static func percent(_ rate: Double) -> String { "\(Int((rate * 100).rounded()))%" }

    var body: some View {
        let total = records.stats.summary(level.map { [$0] } ?? Engine.Level.allCases)
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                LevelFilter(level: $level)
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 12)], spacing: 12) {
                    tile("Games started", total.started.formatted())
                    tile("Games won", total.solved.formatted())
                    tile("Win rate", total.started > 0 ? Self.percent(total.winRate) : "–")
                    tile("Won with no mistakes", total.perfect.formatted())
                    tile("Best score", total.best > 0 ? total.best.formatted() : "–")
                    tile("Fastest time", time(total.fastest))
                    tile("Average time", time(total.average))
                }
            }
            .padding()
        }
        .background(Theme.page)
        .navigationTitle("Statistics")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func time(_ seconds: Int) -> String { seconds > 0 ? Scores.time(seconds) : "–" }

    private func tile(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(.caption).foregroundStyle(Theme.muted)
            Text(value).font(.title2.weight(.semibold)).monospacedDigit().foregroundStyle(Theme.ink)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Theme.surface, in: .rect(cornerRadius: 12))
        .accessibilityElement(children: .combine)
    }
}
