import SwiftUI

/// The theme and how the board behaves.
struct SettingsScreen: View {
    @Bindable var records: Records

    var body: some View {
        Form {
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
            }
            Section {
                Toggle("Pause when I leave the app", isOn: $records.preferences.pauseAway)
            } footer: {
                Text("The clock always keeps running in a daily puzzle.")
            }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.page)
        .navigationTitle("Settings")
        .navigationBarTitleDisplayMode(.inline)
    }
}
