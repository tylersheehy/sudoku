import Foundation

/// The names and score multipliers of the levels (see shared/levels.js).
extension Engine.Level {
    /// The name used in saved data, the same as the extension's.
    var key: String { ["easy", "medium", "hard", "expert", "evil", "insane"][rawValue] }

    var multiplier: Double { [1, 1.5, 2, 3, 4, 5][rawValue] }

    /// "×1.5"
    var multiplierText: String { RulesBridge.levelMultiplierText(level: rawValue) }

    init?(key: String) {
        guard let level = Self.allCases.first(where: { $0.key == key }) else { return nil }
        self = level
    }

    /// The score the player sees: the engine's points times the level's multiplier.
    func total(for points: Int) -> Int { RulesBridge.levelTotal(level: rawValue, points: points) }
}
