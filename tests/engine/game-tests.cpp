// Tests for hints, the daily move log and saved games.
#include <doctest.h>

#include "sudoku.hpp"

using namespace sudoku;

static Game start(int level = 0, uint32_t day = 0) {
  const Puzzle p = generate(7, level, -1, kMaxAttempts);
  Game g;
  g.clues = g.values = p.clues;
  g.solution = p.solution;
  g.difficulty = static_cast<uint8_t>(level);
  g.hardest = p.rating.hardest;
  g.day = day;
  if (day) g.flags = kDaily;
  g.started_ms = g.last_event_ms = 1000;
  return g;
}
static int open_cell(const Game& g) {
  for (int i = 0; i < 81; i++)
    if (!g.locked(i)) return i;
  return -1;
}
static int wrong(const Game& g, int cell) { return g.solution[cell] % 9 + 1; }
static void fix_checksum(std::vector<uint8_t>& b) {
  const uint32_t c = crc32(std::span(b).first(b.size() - 4));
  for (int i = 0; i < 4; i++) b[b.size() - 4 + i] = static_cast<uint8_t>(c >> (8 * i));
}

TEST_CASE("hint without a selected cell solves the puzzle step by step") {
  for (int level = 0; level < 6; level++) {
    Game g = start(level);
    g.values[open_cell(g)] = static_cast<uint8_t>(wrong(g, open_cell(g)));  // a wrong digit doesn't mislead it
    while (g.status == Status::kPlaying) {
      g.hints = 3;
      const auto h = g.hint(-1);
      REQUIRE(h);
      CHECK_FALSE(g.locked(h->cell));
      CHECK(h->digit == g.solution[h->cell]);
      CHECK((h->technique < 11 || h->technique == kNestedGuessing));
      REQUIRE(g.apply(Action::kHint, -1, 0, 0));
      CHECK(g.values[h->cell] == h->digit);
    }
    CHECK(g.status == Status::kWon);
    CHECK(g.score == 0);
  }
}

TEST_CASE("hint fills the selected cell, and runs out after three") {
  Game g = start();
  for (int left = 3; left > 0; left--) {
    const int cell = open_cell(g);
    CHECK(g.hint(cell)->cell == cell);
    CHECK(g.apply(Action::kHint, cell, 0, 0));
  }
  CHECK_FALSE(g.hint(-1));
  CHECK_FALSE(g.apply(Action::kHint, -1, 0, 0));
}

TEST_CASE("refused moves change nothing") {
  Game g = start();
  const auto before = export_game(g);
  int given = 0;
  while (!g.clues[given]) given++;
  const int cell = open_cell(g);
  CHECK_FALSE(g.apply(Action::kEnter, given, 1, 0));
  CHECK_FALSE(g.apply(Action::kEnter, -1, 1, 0));
  CHECK_FALSE(g.apply(Action::kEnter, cell, 0, 0));
  CHECK_FALSE(g.apply(Action::kEnter, cell, 10, 0));
  CHECK_FALSE(g.apply(Action::kNote, cell, 0, 0));
  CHECK_FALSE(g.apply(Action::kErase, cell, 0, 0));
  CHECK_FALSE(g.apply(Action::kUndo, -1, 0, 0));
  CHECK_FALSE(g.apply(Action::kKeepPlaying, -1, 0, 0));
  CHECK_FALSE(g.apply(Action::kTick, -1, 0, 0));
  CHECK_FALSE(g.apply(static_cast<Action>(0), cell, 1, 0));
  CHECK(export_game(g) == before);
}

TEST_CASE("undo is limited to 300 steps, and saves keep the last 100") {
  Game g = start();
  const int cell = open_cell(g);
  for (int i = 0; i < 350; i++) REQUIRE(g.apply(Action::kNote, cell, i % 9 + 1, 0));
  CHECK(g.undo.size() == 300);
  Game back;
  REQUIRE(import_game(export_game(g), back) == ImportError::kOk);
  CHECK(back.undo.size() == 100);
  CHECK(back.undo.back().notes == g.undo.back().notes);
  CHECK(back.notes == g.notes);
}

TEST_CASE("daily move log") {
  Game g = start(0, 20260101);
  const int cell = open_cell(g);
  REQUIRE(g.apply(Action::kNote, cell, 5, 1500));
  REQUIRE(g.apply(Action::kEnter, cell, wrong(g, cell), 900));  // the clock went backwards
  REQUIRE(g.apply(Action::kUndo, -1, 0, 1000));
  REQUIRE(g.apply(Action::kHint, cell, 0, 3000));
  CHECK_FALSE(g.apply(Action::kTick, -1, 1, 3000));
  REQUIRE(g.log.size() == 4);
  CHECK(g.log[0].dt_ms == 500);
  CHECK(g.log[0].value == 0x15);
  CHECK(g.log[1].dt_ms == 0);
  CHECK(g.log[2].dt_ms == 100);
  CHECK(g.log[2].cell == kNone);
  CHECK(g.log[2].value == kLogUndo);
  CHECK(g.log[3].dt_ms == 2000);
  CHECK(g.log[3].value == (0x20 | g.solution[cell]));
  CHECK(export_log(g).size() == 24);

  const int other = open_cell(g);
  for (size_t i = 0; i < kMaxLog; i++) REQUIRE(g.apply(Action::kNote, other, 1, 4000));
  CHECK(g.log.size() == kMaxLog);
  CHECK((g.flags & kLogOverflow));
  while (g.undo.size() < kMaxSavedUndo) g.apply(Action::kNote, other, 1, 4000);
  CHECK(export_game(g).size() == 25973);  // the largest a save can be
}

TEST_CASE("three mistakes stop the game until the player keeps going") {
  Game g = start(0, 20260101);
  for (int i = 0; i < 3; i++) {
    const int cell = open_cell(g);
    REQUIRE(g.apply(Action::kEnter, cell, (g.solution[cell] + i) % 9 + 1, 0));
  }
  CHECK(g.status == Status::kFailed);
  CHECK_FALSE(g.apply(Action::kUndo, -1, 0, 0));
  REQUIRE(g.apply(Action::kKeepPlaying, -1, 0, 0));
  CHECK(g.log.back().value == kLogKeepPlaying);
  CHECK(g.apply(Action::kUndo, -1, 0, 0));
}

TEST_CASE("one mistake ends a game with the one-mistake rule, also after saving and opening it") {
  Game g = start(0, 20260101);
  g.flags |= kOneMistake;
  Game back;
  REQUIRE(import_game(export_game(g), back) == ImportError::kOk);
  CHECK(back.flags == (kDaily | kOneMistake));
  const int cell = open_cell(back);
  REQUIRE(back.apply(Action::kEnter, cell, back.solution[cell] % 9 + 1, 0));
  CHECK(back.status == Status::kFailed);
  CHECK_FALSE(back.apply(Action::kUndo, -1, 0, 0));

  // Only games with a running clock can have the rule.
  g.flags = kOneMistake;
  g.day = 0;
  CHECK(import_game(export_game(g), back) == ImportError::kCorrupt);
}

static Game played() {
  Game g = start(1, 20260101);
  SplitMix64 rng(5);
  for (int i = 0; i < 40; i++) {
    const int cell = static_cast<int>(rng.below(81));
    g.apply(i % 3 ? Action::kNote : Action::kEnter, cell, i % 3 ? int(rng.below(9)) + 1 : g.solution[cell], 1000u * i);
  }
  g.apply(Action::kHint, -1, 0, 50000);
  return g;
}

TEST_CASE("saved games round-trip exactly") {
  const auto bytes = export_game(played());
  Game back;
  REQUIRE(import_game(bytes, back) == ImportError::kOk);
  CHECK(export_game(back) == bytes);
}

TEST_CASE("damaged saves are refused and leave the current game alone") {
  const Game original = played();
  const auto good = export_game(original);
  Game target = original;
  const auto refused = [&](std::vector<uint8_t> b, bool fix) {
    if (fix) fix_checksum(b);
    return import_game(b, target) != ImportError::kOk;
  };
  for (size_t n = 0; n < good.size(); n++) REQUIRE(import_game(std::span(good).first(n), target) != ImportError::kOk);
  for (size_t i = 0; i < good.size(); i++) {
    auto b = good;
    b[i] ^= 1;
    REQUIRE(refused(b, false));
  }
  auto longer = good;
  longer.push_back(0);
  CHECK(refused(longer, true));

  // Each of these has a correct checksum, so only the specific check can catch it.
  const auto with = [&](size_t at, uint8_t v) {
    auto b = good;
    b[at] = v;
    return refused(b, true);
  };
  CHECK(with(5, 0x41));                                      // unknown flag
  CHECK(with(5, 0));                                         // a day without the daily flag
  CHECK(with(6, 6));                                         // difficulty
  CHECK(with(7, 4));                                         // status
  CHECK(with(8, 0));                                         // 1 January becomes a day that doesn't exist
  CHECK(with(14, 12));                                       // technique
  CHECK(with(15, 11));                                       // hardest
  CHECK(with(40, 4));                                        // hints
  CHECK(with(41, 1));                                        // reserved
  CHECK(with(42, 101));                                      // too many undo steps
  CHECK(with(45, 0xFF));                                     // too many moves
  CHECK(with(46, 1));                                        // reserved
  CHECK(with(48, 0));                                        // body size
  CHECK(with(92, static_cast<uint8_t>(good[92] | 0x10)));    // padding after the clues
  CHECK(with(93, static_cast<uint8_t>(good[93] ^ 1)));       // solution no longer valid
  CHECK(with(52, 0xBB));                                     // digit 11
  CHECK(with(266, static_cast<uint8_t>(good[266] | 0x80)));  // padding after the notes
  CHECK(with(good.size() - 5, 0x1F));                        // unknown move
  CHECK(with(good.size() - 6, 81));                          // move outside the board
  CHECK(export_game(target) == good);
}

TEST_CASE("random damage never crashes, and whatever is accepted can be saved again") {
  const auto good = export_game(played());
  SplitMix64 rng(2026);
  int accepted = 0;
  for (int round = 0; round < 30000; round++) {
    auto b = good;
    for (uint32_t k = rng.below(4) + 1; k > 0; k--)
      b[rng.below(static_cast<uint32_t>(b.size()))] = static_cast<uint8_t>(rng.next());
    if (rng.below(8) == 0) b.resize(rng.below(static_cast<uint32_t>(b.size())) + 4);
    fix_checksum(b);
    Game g;
    if (import_game(b, g) != ImportError::kOk) continue;
    accepted++;
    REQUIRE(export_game(g) == b);
    for (int a = 1; a <= 8; a++) g.apply(static_cast<Action>(a), static_cast<int>(rng.below(81)), 5, rng.next() >> 12);
  }
  CHECK(accepted > 0);
}
