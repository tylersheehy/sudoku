// One player on the ranked ladder, for ranked-tests.cpp, placement-tests.cpp and decay-tests.cpp.
#pragma once
#include <filesystem>
#include <functional>
#include "ranked-play.hpp"
namespace online {
struct Ladder {
  static const char* fresh() {
    std::filesystem::remove("ranked.db");
    return "ranked.db";
  }
  Database db{fresh()};
  Request r{db, noon, 1, Json::object()};
  sudoku::Puzzle easy = sudoku::generate_daily_puzzle(20261222, 0);
  Json game;
  Ladder() {
    for (int i = 1; i <= 5; ++i)
      db.exec("INSERT INTO users(google_sub,nickname,created_at) VALUES(?,?,0)", std::to_string(i),
              "Player" + std::to_string(i));
  }
  void standing(Number points, Number wins = 5, Number losses = 0, Number streak = 0) {
    db.exec("INSERT OR REPLACE INTO ranked_players VALUES(?,?,?,?,?,?,?)", r.user, points, points, wins, losses, streak,
            r.now);
  }
  // Uses one easy board at every level, because making hard ones is slow.
  const Json& start(const Json& options = Json::object()) {
    r.data = Json::object();
    const auto player = ranked(r).at("player");
    r.puzzle = easy;
    r.puzzle_level = player.at("can_choose") ? options.value("level", 0) : player.at("difficulty").get<int>();
    r.data = options;
    return game = ranked_start(r);
  }
  Json send(const Bytes& log, Number finished_at) {
    r.data = {{"game_id", game.at("game_id")}, {"move_log", hex(log)}, {"finished_at", finished_at}};
    return ranked_finish(r);
  }
  Json win(Number time, const Play& play = {}) {
    start();
    r.now += time;
    return send(moves(game, play), r.now);
  }
  Json lose() {
    start();
    r.data = {{"game_id", game.at("game_id")}, {"give_up", true}};
    return ranked_finish(r);
  }
  Json profile() {
    r.data = Json::object();
    return ranked(r);
  }
};
inline int status(const std::function<void()>& action) {
  try {
    action();
  } catch (const Error& e) { return e.status; }
  return 200;
}
}  // namespace online
