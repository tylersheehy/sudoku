import Foundation
import Testing
@testable import ios

/// Checks the lessons: the words, the worked examples and the player's try.
@MainActor
struct LessonTests {
    private let book = LessonBook.shared

    @Test func everyLessonHasAnExample() throws {
        #expect(book.lessons.count == 13 && book.examples.count == 12)
        for technique in Technique.allCases {
            let example = try #require(book.examples[technique.rawValue])
            #expect(example.type == technique)
            #expect(book.lessons.contains { $0.id == technique.rawValue && $0.title == technique.title })
            check(example)
        }
    }

    /// No example may ask the player to remove a right digit or place a wrong one.
    private func check(_ example: LessonExample) {
        #expect(!LessonText.pattern(example).isEmpty && !LessonText.result(example).isEmpty)
        #expect(!LessonMarks(example).pattern.isEmpty)
        #expect(example.removed.allSatisfy { example.solution[$0.cell] != $0.digit })
        if example.type.isSingle { #expect(example.placement.map { example.solution[$0.cell] == $0.digit } == true) }
        else { #expect(!example.shownRemoved.isEmpty) }
    }

    @Test func explanationsMatchTheExtension() throws {
        let pointing = try #require(book.examples["pointing"])
        #expect(LessonText.pattern(pointing) == "In **box 4**, every candidate for **6** is in **row 4**: r4c1 and r4c3.")
        #expect(LessonText.result(pointing) == "The 6 of that box has to be in row 4, so no other cell of row 4 can be 6. "
            + "You can remove **6** from **r4c7**.")
        let wing = try #require(book.examples["x-wing"])
        #expect(LessonText.pattern(wing) == "In **column 5 and column 9**, the digit **7** appears only in **row 1 and row 9**.")
    }

    @Test(arguments: [Technique.nakedSingle, .hiddenSingle, .pointing, .nakedPair, .xWing])
    func newExamplesAreRight(_ technique: Technique) async throws {
        // A search may run out of tries, but then it says so instead of showing something wrong.
        if let example = await ExampleMaker.make(technique, not: nil) {
            #expect(example.type == technique)
            check(example)
        }
    }

    @Test func tryingALesson() throws {
        let phone = TestPhone(), lesson = try #require(book.lessons.first { $0.id == "naked-pair" })
        let model = LessonModel(lesson: lesson, records: phone.records)
        model.mode = .tryIt
        #expect(model.marks.pattern.isEmpty && !model.showsResult)
        model.check()
        #expect(model.message.kind == .bad)
        let example = try #require(model.example), right = try #require(example.removed.first)
        // A candidate that stays is taken back out.
        let wrong = Candidate(cell: right.cell, digit: example.solution[right.cell])
        model.toggle(wrong)
        model.check()
        #expect(model.picked.isEmpty && !model.isSolved)
        example.removed.forEach { model.toggle($0) }
        model.check()
        #expect(model.isSolved && model.message.kind == .good && phone.records.lessons["naked-pair"] == true)
    }

    @Test func theBasicsAreDoneOnceEveryWordIsSeen() throws {
        let phone = TestPhone(), lesson = try #require(book.lessons.first)
        let model = LessonModel(lesson: lesson, records: phone.records)
        LessonTerm.allCases.dropLast().forEach { model.show($0) }
        #expect(phone.records.lessons.isEmpty)
        model.show(.names)
        #expect(phone.records.lessons == ["basics": true])
    }
}
