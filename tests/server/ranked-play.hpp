// Plays a ranked puzzle for the tests.
#pragma once
#include <doctest.h>
#include "routes.hpp"
namespace online {
constexpr Number noon = 1797940800000;

// A finished game's moves, made by the real engine.
struct Play {
  int step = 500, mistakes = 0;
  bool hint = false, keep_playing = false, stop_early = false;
};
inline sudoku::Game board(const Json& start) {
  sudoku::Game g;
  g.flags = sudoku::kDaily | (start.at("one_mistake").get<bool>() ? sudoku::kOneMistake : 0);
  g.clues = g.values = start.at("clues").get<sudoku::Grid>();
  g.solution = start.at("solution").get<sudoku::Grid>();
  return g;
}
inline Bytes moves(const Json& start, const Play& play = {}) {
  using enum sudoku::Action;
  auto g = board(start);
  Number t = 0;
  bool hint = play.hint;
  int wrong = play.mistakes;
  for (int i = 0; i < 81; ++i) {
    if (g.clues[i]) continue;
    const int digit = g.solution[i];
    for (int j = 0; wrong > 0; ++j, --wrong) REQUIRE(g.apply(kEnter, i, (digit + j) % 9 + 1, t += play.step));
    if (g.status == sudoku::Status::kFailed) {
      if (!play.keep_playing) break;
      REQUIRE(g.apply(kKeepPlaying, 0, 0, t += play.step));
    }
    if (play.stop_early) break;
    REQUIRE(g.apply(hint ? kHint : kEnter, i, digit, t += play.step));
    hint = false;
  }
  return sudoku::export_log(g);
}
}  // namespace online
