import UIKit

/// Taptic Engine feedback coordinator, gated by `preferences.haptics`.
@MainActor
enum Haptics {
    static var isEnabled = true

    private static let selection = UISelectionFeedbackGenerator()
    private static let light = UIImpactFeedbackGenerator(style: .light)
    private static let medium = UIImpactFeedbackGenerator(style: .medium)
    private static let rigid = UIImpactFeedbackGenerator(style: .rigid)
    private static let notification = UINotificationFeedbackGenerator()

    static func cellTap() {
        guard isEnabled else { return }
        selection.selectionChanged()
    }

    static func penPlace() {
        guard isEnabled else { return }
        medium.impactOccurred(intensity: 0.75)
    }

    static func noteToggle() {
        guard isEnabled else { return }
        light.impactOccurred(intensity: 0.65)
    }

    static func houseComplete() {
        guard isEnabled else { return }
        notification.notificationOccurred(.success)
    }

    static func win() {
        guard isEnabled else { return }
        notification.notificationOccurred(.success)
    }

    static func mistake() {
        guard isEnabled else { return }
        notification.notificationOccurred(.error)
    }

    static func digitLock() {
        guard isEnabled else { return }
        rigid.impactOccurred(intensity: 0.85)
    }
}
