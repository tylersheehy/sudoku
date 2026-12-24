import SwiftUI

/// The paper and dark colours of shared/theme.css. The values are in Assets.xcassets, one colour set each.
enum Theme {
    static let page = Color("PaperPage")
    static let surface = Color("PaperSurface")
    static let cell = Color("PaperCell")
    static let ink = Color("PaperInk")
    static let muted = Color("PaperMuted")
    static let line = Color("PaperLine")
    static let boxLine = Color("PaperBoxLine")
    static let pen = Color("PaperPen")
    static let onPen = Color("PaperOnPen")
    static let selected = Color("PaperSelected")
    static let peer = Color("PaperPeer")
    static let same = Color("PaperSame")
    static let wrong = Color("PaperWrong")
    static let wrongCell = Color("PaperWrongCell")
    static let good = Color("PaperGood")
    static let chip = Color("PaperChip")
}

extension Preferences.Theme {
    var label: String {
        switch self {
        case .system: "Match iPhone"
        case .paper: "Paper"
        case .dark: "Dark"
        }
    }

    var colorScheme: ColorScheme? {
        switch self {
        case .system: nil
        case .paper: .light
        case .dark: .dark
        }
    }
}

/// A big button: filled for the main action, otherwise grey.
struct PaperButtonStyle: ButtonStyle {
    var isMain = false
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .frame(maxWidth: .infinity, minHeight: 48)
            .padding(.horizontal, 14)
            .foregroundStyle(isMain ? Theme.onPen : Theme.ink)
            .background(isMain ? Theme.pen : Theme.chip, in: .rect(cornerRadius: 10))
            .opacity(!isEnabled ? 0.45 : configuration.isPressed ? 0.75 : 1)
    }
}

/// A titled panel on the home page.
struct Card<Content: View>: View {
    let kicker: String
    let title: String
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(kicker).font(.caption.weight(.semibold)).textCase(.uppercase).foregroundStyle(Theme.muted)
            Text(title).font(.system(.title2, design: .serif, weight: .bold)).accessibilityAddTraits(.isHeader)
            content
        }
        .foregroundStyle(Theme.ink)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Theme.surface, in: .rect(cornerRadius: 14))
    }
}
