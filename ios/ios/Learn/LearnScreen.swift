import SwiftUI

/// The list of lessons, in the order to learn them.
struct LearnScreen: View {
    let records: Records
    private let lessons = LessonBook.shared.lessons

    var body: some View {
        List {
            Section {
                Text("\(records.finishedLessons(in: lessons)) of \(lessons.count) lessons done").foregroundStyle(Theme.muted)
            }
            ForEach(groups, id: \.self) { group in
                Section(group) {
                    ForEach(lessons.filter { $0.group == group }) { lesson in
                        NavigationLink(value: Page.lesson(lesson)) {
                            HStack {
                                Text(lesson.title)
                                Spacer()
                                if records.lessons[lesson.id] == true {
                                    Label("Done", systemImage: "checkmark.circle.fill").labelStyle(.iconOnly)
                                        .foregroundStyle(Theme.good)
                                }
                            }
                        }
                    }
                }
            }
        }
        .foregroundStyle(Theme.ink)
        .scrollContentBackground(.hidden)
        .background(Theme.page)
        .navigationTitle("Lessons")
        .navigationBarTitleDisplayMode(.inline)
    }

    private var groups: [String] {
        lessons.reduce(into: []) { if $0.last != $1.group { $0.append($1.group) } }
    }
}
