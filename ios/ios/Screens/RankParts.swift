import SwiftUI

/// A rank's badge, with one to three small diamonds for its division. Decoration: always put the name beside it.
struct RankEmblem: View {
    let rank: Int
    var division: Int?
    var size: CGFloat = 28

    init(points: Int, size: CGFloat = 28, showsDivision: Bool = true) {
        let place = Rank(points: points)
        self.init(rank: place.rank, division: showsDivision ? place.division : nil, size: size)
    }

    init(rank: Int, division: Int? = nil, size: CGFloat = 28) {
        (self.rank, self.division, self.size) = (rank, division, size)
    }

    var body: some View {
        VStack(spacing: size * 0.08) {
            Image("rank-" + Rank.names[rank].lowercased()).resizable().scaledToFit().frame(width: size, height: size)
            if let division {
                HStack(spacing: size * 0.1) {
                    ForEach(0...division, id: \.self) { _ in
                        Rectangle().fill(Theme.muted).frame(width: size * 0.12, height: size * 0.12).rotationEffect(.degrees(45))
                    }
                }
            }
        }
        .accessibilityHidden(true)
    }
}

/// How far into the division, and what is left to the next.
struct RankBar: View {
    let points: Int

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            ProgressView(value: Double(max(0, Rank(points: points).into)), total: 100).tint(Theme.pen)
            Text(RankText.toNext(points)).font(.caption).foregroundStyle(Theme.muted)
        }
        .accessibilityElement(children: .combine)
    }
}

/// One player on a leaderboard. Other players' names can be reported.
struct PlayerRow<Detail: View>: View {
    let place: Int
    let name: String
    let isMine: Bool
    let onReport: () async throws -> Void
    @ViewBuilder let detail: Detail
    @State private var isAsking = false
    @State private var outcome = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 10) {
                Text("\(place)").foregroundStyle(Theme.muted).frame(minWidth: 26, alignment: .trailing)
                Text(verbatim: isMine ? "\(name) (you)" : name).fontWeight(isMine ? .bold : .regular).lineLimit(1)
                Spacer()
                detail
                if !isMine {
                    Button("Report the name \(name)", systemImage: "flag") { isAsking = true }
                        .labelStyle(.iconOnly).font(.caption).foregroundStyle(Theme.muted)
                        .frame(minWidth: 32, minHeight: 32)
                }
            }
            .monospacedDigit()
            if !outcome.isEmpty { Text(outcome).font(.caption).foregroundStyle(Theme.muted) }
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .background(isMine ? Theme.selected : .clear, in: .rect(cornerRadius: 8))
        .confirmationDialog("Report the name “\(name)”?", isPresented: $isAsking, titleVisibility: .visible) {
            Button("Report", role: .destructive) { report() }
        }
    }

    private func report() {
        Task {
            do {
                try await onReport()
                outcome = "Thank you. The name will be hidden if other players report it too."
            } catch {
                outcome = "The report could not be sent. Try again later."
            }
        }
    }
}
