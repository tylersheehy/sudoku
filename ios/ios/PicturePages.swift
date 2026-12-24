#if DEBUG
import SwiftUI

/// Opens a page straight away, for the pictures taken by .github/workflows/ios.yml: -showPage game.
/// Not part of the released app.
enum PicturePages {
    static func open(model: GameModel, path: Binding<[Page]>) async {
        switch UserDefaults.standard.string(forKey: "showPage") {
        case "game":
            path.wrappedValue = [.game]
            await model.startNew(.easy)
            model.select(40)
        case "playing":
            path.wrappedValue = [.game]
            await model.openDaily()
        case "paused":
            path.wrappedValue = [.game]
            await model.startNew(.easy)
            model.pause()
        case "solved":
            path.wrappedValue = [.game]
            await model.startNew(.easy)
            for cell in 0..<81 {
                guard let game = model.view, !game.isLocked(cell) else { continue }
                model.selected = cell
                model.press(Int(game.solution[cell]))
            }
        case "daily": path.wrappedValue = [.daily]
        case "ranked": path.wrappedValue = [.ranked]
        case "learn": path.wrappedValue = [.learn]
        case "lesson":
            if let lesson = LessonBook.shared.lessons.first(where: { $0.id == "x-wing" }) { path.wrappedValue = [.lesson(lesson)] }
        case "scores": path.wrappedValue = [.scores]
        case "stats": path.wrappedValue = [.stats]
        case "settings": path.wrappedValue = [.settings]
        default: break
        }
    }
}
#endif
