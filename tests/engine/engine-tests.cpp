// Tests for the solver, puzzle maker and exported functions. Agreement with the old JavaScript is in parity.cpp.
#define DOCTEST_CONFIG_IMPLEMENT_WITH_MAIN
#include <doctest.h>

#include <cmath>

#include "sudoku.hpp"

using namespace sudoku;

extern "C" {
uint32_t engine_version();
int32_t generate_daily(uint32_t, int32_t, uint8_t*, uint8_t*);
int32_t generate_puzzle(uint32_t, uint32_t, int32_t, int32_t, uint32_t, uint8_t*, uint8_t*, uint8_t*);
int32_t rate_steps(const uint8_t*, uint8_t*, uint32_t);
int32_t game_new(const uint8_t*, const uint8_t*, int32_t, uint32_t, int32_t, uint32_t, double);
int32_t game_action(int32_t, int32_t, int32_t, double);
int32_t game_view(uint8_t*, uint32_t);
int32_t get_hint(int32_t, uint8_t*);
int32_t export_move_log(uint8_t*, uint32_t);
int32_t export_state(uint8_t*, uint32_t);
int32_t import_state(const uint8_t*, uint32_t);
}

TEST_CASE("SplitMix64 matches its published test values") {
  SplitMix64 rng(1234567);
  CHECK(rng.next() == 6457827717110365317ull);
  CHECK(rng.next() == 3203168211198807973ull);
  CHECK(rng.next() == 9817491932198370423ull);
}

TEST_CASE("search counts no, one and several solutions") {
  const Puzzle p = generate(1, 0, -1, 1);
  CHECK(search(p.clues, 2, nullptr).count == 1);
  CHECK(search(p.clues, 2, nullptr).solution == p.solution);
  CHECK(search(Grid{}, 5, nullptr).count == 5);
  Grid stuck = p.solution;  // the empty cell can only take a digit its row already has
  stuck[0] = 0;
  stuck[1] = p.solution[0];
  CHECK(search(stuck, 1, nullptr).count == 0);
}

TEST_CASE("every level makes unique puzzles rated within its limits") {
  for (int level = 0; level < 6; level++) {
    const Puzzle p = generate(42, level, -1, kMaxAttempts);
    CHECK(p.hit);
    CHECK(is_solved_grid(p.solution));
    CHECK(search(p.clues, 2, nullptr).count == 1);
    CHECK(p.rating.level >= kDifficulties[level].level);
    CHECK(p.rating.level <= kDifficulties[level].cap);
    int clues = 0;
    for (int v : p.clues) clues += v != 0;
    CHECK(clues == p.clue_count);
  }
}

TEST_CASE("dates") {
  CHECK(is_date(20280229));
  CHECK(is_date(20000229));
  CHECK_FALSE(is_date(20270229));
  CHECK_FALSE(is_date(21000229));
  CHECK_FALSE(is_date(20261301));
  CHECK_FALSE(is_date(20260431));
  CHECK_FALSE(is_date(20260100));
  CHECK_FALSE(is_date(0));
}

TEST_CASE("exported functions refuse bad input") {
  uint8_t clues[81], solution[81], meta[8], small[10], hint[4];
  CHECK(engine_version() == (1u << 16 | 1u));
  CHECK(export_state(small, 10) == -5);  // no game yet
  CHECK(game_view(small, 10) == -5);
  CHECK(get_hint(-1, hint) == -5);
  CHECK(game_action(1, 0, 1, 0) == -5);

  CHECK(generate_daily(20260230, 0, clues, solution) == -1);
  CHECK(generate_daily(20260101, 6, clues, solution) == -1);
  CHECK(generate_daily(20260101, -1, clues, solution) == -1);
  CHECK(generate_daily(20260101, 0, nullptr, solution) == -1);
  REQUIRE(generate_daily(20260101, 0, clues, solution) >= 0);
  CHECK(generate_puzzle(1, 0, 0, 12, 10, clues, solution, meta) == -1);
  CHECK(generate_puzzle(1, 0, 0, -1, 0, clues, solution, meta) == -1);
  CHECK(generate_puzzle(1, 0, 0, -1, 4097, clues, solution, meta) == -1);
  REQUIRE(generate_puzzle(1, 0, 0, -1, 4096, clues, solution, meta) == 1);
  CHECK(meta[0] == 1);
  CHECK(rate_steps(clues, small, 10) == -2);

  CHECK(game_new(clues, solution, 0, 0, -1, 0, NAN) == -1);
  CHECK(game_new(clues, solution, 0, 0, -1, 0, -1) == -1);
  CHECK(game_new(clues, solution, 0, 20260101, -1, 0, 0) == -1);  // a day without the daily flag
  CHECK(game_new(clues, solution, 0, 0, -1, 1, 0) == -1);         // the daily flag without a day
  CHECK(game_new(clues, clues, 0, 0, -1, 0, 0) == -1);            // the solution isn't complete
  REQUIRE(game_new(clues, solution, 0, 0, -1, 0, 1000) == 0);
  CHECK(game_action(99, 0, 1, 1000) == -5);
  CHECK(game_action(1, 81, 1, 1000) == -1);
  CHECK(game_view(small, 10) == -2);
  CHECK(export_state(small, 10) == -2);
  CHECK(import_state(small, 10) == -3);
  CHECK(export_move_log(small, 10) == 0);

  std::vector<uint8_t> view(4096), state(kMaxState);
  CHECK(game_view(view.data(), 4096) == 52 + 81 * 7 + 162);
  const int32_t size = export_state(state.data(), kMaxState);
  REQUIRE(size == 385);
  CHECK(import_state(state.data(), static_cast<uint32_t>(size)) == 0);
  state[4] = 2;
  CHECK(import_state(state.data(), static_cast<uint32_t>(size)) == -4);
}
