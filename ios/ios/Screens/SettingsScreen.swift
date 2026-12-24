import SwiftUI

/// The account, the theme and how the board behaves.
struct SettingsScreen: View {
    @Bindable var records: Records
    let cloud: Cloud
    @State private var isAccountOpen = false

    var body: some View {
        Form {
            Section {
                Button(cloud.account.isSignedIn ? "Your account" : "Sign in") { isAccountOpen = true }
                if cloud.account.isSignedIn, let player = cloud.player {
                    NavigationLink(value: Page.ranked) {
                        HStack(spacing: 10) {
                            RankEmblem(points: player.points, size: 24)
                            Text(Rank(points: player.points).name).font(.headline)
                            Spacer()
                            Text("\(player.points.formatted()) points").foregroundStyle(Theme.muted).monospacedDigit()
                        }
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityHint("See your rank")
                }
            } header: {
                Text("Account")
            } footer: {
                Text(cloud.account.isSignedIn ? "Your games, scores and lessons are synced." : "Playing as a guest. Everything stays on this phone.")
            }
            Section("Theme") {
                Picker("Theme", selection: $records.preferences.theme) {
                    ForEach(Preferences.Theme.allCases) { Text($0.label).tag($0) }
                }
                .pickerStyle(.segmented)
                .labelsHidden()
            }
            Section("Board") {
                Toggle("Shade the row, column and box", isOn: $records.preferences.highlightLines)
                Toggle("Highlight matching digits", isOn: $records.preferences.highlightSame)
                Toggle("Show the clock", isOn: $records.preferences.showClock)
                Toggle("Haptics", isOn: $records.preferences.haptics)
            }
            Section {
                Toggle("Pause when I leave the app", isOn: $records.preferences.pauseAway)
            } footer: {
                Text("The clock always keeps running in a daily puzzle or ranked game.")
            }
            Section("About") {
                Link("Privacy policy", destination: URL(string: "https://tylersheehy.github.io/sudoku/privacy")!)
                if let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String {
                    LabeledContent("Version", value: version)
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.page)
        .sheet(isPresented: $isAccountOpen) { AccountScreen(cloud: cloud) }
        .navigationTitle("Settings")
        .navigationBarTitleDisplayMode(.inline)
    }
}
