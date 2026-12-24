import SwiftUI

/// The high scores, for all levels or one.
struct ScoresScreen: View {
    let records: Records
    @State private var level: Engine.Level?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                LevelFilter(level: $level)
                let entries = records.scores.filter { level == nil || $0.diff == level?.key }.prefix(10)
                if entries.isEmpty {
                    Text("No finished rounds here yet. Solve a puzzle without giving up and it will be listed.")
                        .foregroundStyle(Theme.muted)
                } else {
                    ScoreList(entries: Array(entries))
                }
            }
            .foregroundStyle(Theme.ink)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding()
        }
        .background(Theme.page)
        .navigationTitle("High scores")
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// Choosing all levels or one of them.
struct LevelFilter: View {
    @Binding var level: Engine.Level?

    var body: some View {
        Picker("Level", selection: $level) {
            Text("All levels").tag(Engine.Level?.none)
            ForEach(Engine.Level.allCases) { Text($0.label).tag(Optional($0)) }
        }
        .pickerStyle(.menu)
    }
}

/// Numbered lines, each with the score and how it was earned.
struct ScoreList: View {
    let entries: [ScoreEntry]

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(Array(entries.enumerated()), id: \.element.id) { index, entry in
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    Text("\(index + 1)").foregroundStyle(Theme.muted).frame(minWidth: 20, alignment: .trailing)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("\(entry.score.formatted()) points").font(.headline)
                        Text(GameText.details(of: entry)).font(.caption).foregroundStyle(Theme.muted)
                    }
                }
                .monospacedDigit()
                .accessibilityElement(children: .combine)
            }
        }
    }
}
