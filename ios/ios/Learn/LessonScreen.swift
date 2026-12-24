import SwiftUI

/// One lesson: what the technique is, a worked example, and a board to try it on.
struct LessonScreen: View {
    @State private var model: LessonModel
    @State private var playing: Task<Void, Never>?
    let onPractice: (Technique) -> Void

    init(lesson: Lesson, records: Records, onPractice: @escaping (Technique) -> Void) {
        _model = State(initialValue: LessonModel(lesson: lesson, records: records))
        self.onPractice = onPractice
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(model.lesson.what)
                Text(.init("**How to spot it.** " + model.lesson.look)).foregroundStyle(Theme.muted)
                if model.lesson.isBasics { terms } else { modePicker }
                if let example = model.example {
                    LessonBoard(example: example, marks: model.marks, showsResult: model.showsResult,
                                picked: model.picked, chosenCell: model.mode == .tryIt ? model.chosenCell : nil) { model.tap($0) }
                }
                message
                if !model.lesson.isBasics {
                    if model.mode == .example { exampleControls } else { tryControls }
                    more
                }
            }
            .foregroundStyle(Theme.ink)
            .padding()
            .frame(maxWidth: 600)
            .frame(maxWidth: .infinity)
        }
        .background(Theme.page)
        .navigationTitle(model.lesson.title)
        .navigationBarTitleDisplayMode(.inline)
        .onDisappear { playing?.cancel() }
    }

    private var message: some View {
        let message = model.message
        return Text(.init(message.text)) // shows ** as bold
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(12)
            .background(message.kind == .bad ? Theme.wrongCell : message.kind == .good ? Theme.selected : Theme.surface,
                        in: .rect(cornerRadius: 10))
    }

    private var terms: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 100))], spacing: 8) {
            ForEach(LessonTerm.allCases) { term in
                Button(term.rawValue) { model.show(term) }
                    .buttonStyle(PaperButtonStyle(isMain: term == model.term))
                    .accessibilityAddTraits(term == model.term ? .isSelected : [])
            }
        }
    }

    private var modePicker: some View {
        Picker("Mode", selection: $model.mode) {
            ForEach(LessonModel.Mode.allCases) { Text($0.rawValue).tag($0) }
        }
        .pickerStyle(.segmented)
        .onChange(of: model.mode) { playing?.cancel() }
    }

    private var exampleControls: some View {
        VStack(spacing: 10) {
            Picker("Show", selection: $model.stage) {
                ForEach(LessonModel.Stage.allCases) { Text($0.label).tag($0) }
            }
            .pickerStyle(.segmented)
            Button("Play the steps", systemImage: "play.fill") {
                playing?.cancel()
                playing = Task { await model.play() }
            }
            .buttonStyle(PaperButtonStyle())
        }
    }

    @ViewBuilder
    private var tryControls: some View {
        if !model.isSolved {
            Text(model.prompt)
            if !model.isSingle { candidates }
            Button(model.showsPattern ? "Hide the pattern" : "Show the pattern") { model.togglePattern() }
                .buttonStyle(PaperButtonStyle())
        }
    }

    /// The chosen cell's candidates as big buttons: the small digits on the board are too small to tap.
    @ViewBuilder
    private var candidates: some View {
        if let cell = model.chosenCell, let example = model.example {
            VStack(alignment: .leading, spacing: 8) {
                Text("Remove from \(LessonText.name(cell)):").font(.subheadline.weight(.semibold))
                HStack(spacing: 6) {
                    ForEach(LessonText.digits(example.cand[cell]), id: \.self) { digit in
                        let candidate = Candidate(cell: cell, digit: digit), isPicked = model.picked.contains(candidate)
                        Button("\(digit)") { model.toggle(candidate) }
                            .buttonStyle(PaperButtonStyle(isMain: isPicked))
                            .accessibilityAddTraits(isPicked ? .isSelected : [])
                    }
                }
            }
        }
        HStack {
            Button("Check") { model.check() }.buttonStyle(PaperButtonStyle(isMain: true))
            Button("Clear") { model.clear() }.buttonStyle(PaperButtonStyle()).disabled(model.picked.isEmpty)
        }
    }

    private var more: some View {
        VStack(spacing: 10) {
            Button(model.isMakingExample ? "Finding an example…" : "New example") {
                playing?.cancel()
                Task { await model.newExample() }
            }
            .buttonStyle(PaperButtonStyle())
            .disabled(model.isMakingExample)
            if let technique = Technique(rawValue: model.lesson.id) {
                Button("Practice in a real puzzle") { onPractice(technique) }
                    .buttonStyle(PaperButtonStyle())
            }
            Text("First needed in \(model.lesson.level.label) puzzles").font(.caption).foregroundStyle(Theme.muted)
        }
    }
}
