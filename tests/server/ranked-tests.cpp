// Ranked games: points, ranks, cheating, and the leaderboard. The web addresses are in ranked-http-tests.cpp.
#include <doctest.h>
#include <array>
#include <filesystem>
#include <functional>
#include "ranked-play.hpp"
using namespace online;
namespace {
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
  const Json& start() {
    r.data = Json::object();
    r.puzzle = easy;
    r.puzzle_level = ranked(r).at("player").at("difficulty").get<int>();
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
int status(const std::function<void()>& action) {
  try {
    action();
  } catch (const Error& e) { return e.status; }
  return 200;
}
}  // namespace

TEST_CASE_FIXTURE(Ladder, "A new player starts in Bronze, and starting again resumes the same puzzle") {
  auto before = profile();
  CHECK(before["me"].is_null());
  CHECK(before["playing"] == false);
  CHECK(before["recent"].empty());
  CHECK(before["player"] == Json{{"points", 0},
                                 {"best", 0},
                                 {"wins", 0},
                                 {"losses", 0},
                                 {"streak", 0},
                                 {"placements_left", 5},
                                 {"difficulty", 0},
                                 {"target_ms", 8 * minute},
                                 {"loss", 0}});
  auto first = start();
  CHECK(first["started_at"] == noon);
  CHECK(first["clues"] == Json(easy.clues));
  CHECK(first["solution"] == Json(easy.solution));
  CHECK(first.size() == 7);
  easy = sudoku::generate_daily_puzzle(20261221, 0);
  r.now += minute;
  auto again = start();
  CHECK(again["server_time"] == noon + minute);
  again["server_time"] = noon;
  CHECK(again == first);
  CHECK(profile()["playing"] == true);
}
TEST_CASE_FIXTURE(Ladder, "A puzzle that is missing or made for another rank is refused") {
  standing(300);
  CHECK(status([&] { ranked_start(r); }) == 503);
  r.puzzle = easy;
  r.puzzle_level = 0;
  CHECK(status([&] { ranked_start(r); }) == 503);
  CHECK_FALSE(db.query("SELECT 1 FROM ranked_games").next());
}
TEST_CASE_FIXTURE(Ladder, "Speed, clean play and streaks add points") {
  standing(0);
  auto fast = win(4 * minute);
  CHECK(fast["won"] == true);
  CHECK(fast["reason"] == "solved");
  CHECK(fast["elapsed_ms"] == 4 * minute);
  CHECK(fast["win"] == 15);
  CHECK(fast["speed"] == 15);
  CHECK(fast["clean"] == 5);
  CHECK(fast["streak"] == 0);
  CHECK(fast["change"] == 35);
  CHECK(fast["doubled"] == false);
  auto usual = win(8 * minute, {.mistakes = 2});
  CHECK(usual["mistakes"] == 2);
  CHECK(usual["speed"] == 10);
  CHECK(usual["clean"] == 0);
  CHECK(usual["change"] == 25);
  auto third = win(16 * minute);
  CHECK(third["speed"] == 0);
  CHECK(third["streak"] == 5);
  CHECK(third["change"] == 25);
  CHECK(win(5 * 60 * minute)["change"] == 25);
  auto lost = lose();
  CHECK(lost["before"] == 110);
  CHECK(lost["change"] == -5);
  CHECK(lost["player"]["streak"] == 0);
  CHECK(lost["player"]["best"] == 110);
  CHECK(win(16 * minute)["streak"] == 0);
}
TEST_CASE_FIXTURE(Ladder, "The first five games count double when won and cost nothing when lost") {
  auto first = win(minute);
  CHECK(first["doubled"] == true);
  CHECK(first["win"] == 15);
  CHECK(first["change"] == 70);
  auto lost = lose();
  CHECK(lost["change"] == 0);
  CHECK(lost["doubled"] == false);
  CHECK(lost["player"]["placements_left"] == 3);
  CHECK(lost["player"]["loss"] == 0);
  CHECK(win(minute)["change"] == 70);
  CHECK(win(minute)["change"] == 70);
  auto fifth = win(minute);
  CHECK(fifth["change"] == 80);
  CHECK(fifth["player"]["placements_left"] == 0);
  CHECK(fifth["player"]["loss"] == 5);
  auto sixth = lose();
  CHECK(sixth["before"] == 290);
  CHECK(sixth["change"] == -5);
}
TEST_CASE_FIXTURE(Ladder, "Losses and levels rise with rank") {
  const std::array<int, 8> losses{5, 10, 12, 15, 18, 20, 22, 25}, levels{0, 1, 2, 3, 4, 5, 5, 5};
  for (int rank = 0; rank < 8; ++rank) {
    CAPTURE(rank);
    standing(rank * 300 + 150);
    auto lost = lose();
    CHECK(lost["change"] == -losses.at(rank));
    CHECK(lost["difficulty"] == levels.at(rank));
    CHECK(lost["player"]["loss"] == losses.at(rank));
  }
  standing(1000000);
  CHECK(lose()["player"]["points"] == 999975);
  standing(290);
  auto promoted = win(minute);
  CHECK(promoted["difficulty"] == 0);
  CHECK(promoted["player"]["difficulty"] == 1);
  CHECK(start()["difficulty"] == 1);
}
TEST_CASE_FIXTURE(Ladder, "A loss stops at the bottom of a rank, and the next one drops a rank") {
  standing(304);
  CHECK(lose()["player"]["points"] == 300);
  auto dropped = lose();
  CHECK(dropped["change"] == -10);
  CHECK(dropped["player"]["points"] == 290);
  CHECK(dropped["player"]["difficulty"] == 0);
  CHECK(dropped["player"]["best"] == 304);
  standing(3);
  CHECK(lose()["change"] == -3);
  CHECK(lose()["change"] == 0);
}
TEST_CASE_FIXTURE(Ladder, "Three mistakes, giving up and running out of time are losses") {
  standing(150);
  start();
  r.now += minute;
  auto failed = send(moves(game, {.step = 50, .mistakes = 3}), r.now);  // too fast for a win, but not for a loss
  CHECK(failed["won"] == false);
  CHECK(failed["reason"] == "mistakes");
  CHECK(failed["mistakes"] == 3);
  CHECK(failed["elapsed_ms"] == minute);
  CHECK_FALSE(failed.contains("speed"));
  start();
  r.now += 2 * minute;
  r.data = {{"game_id", game["game_id"]}, {"give_up", true}};
  auto quit = ranked_finish(r);
  CHECK(quit["reason"] == "gave up");
  CHECK(quit["elapsed_ms"] == 2 * minute);
  start();
  r.now += day_ms;
  CHECK(profile()["playing"] == true);
  r.now += 1;
  auto late = send(moves(game), r.now - 1);
  CHECK(late["reason"] == "out of time");
  CHECK(late["elapsed_ms"] == day_ms);
  start();
  r.now += day_ms + 1;
  auto seen = profile();
  CHECK(seen["playing"] == false);
  CHECK(seen["player"]["points"] == 130);
  CHECK(seen["player"]["losses"] == 4);
  CHECK(seen["recent"].size() == 4);
  CHECK(seen["recent"][3] == Json{{"difficulty", 0},
                                  {"won", false},
                                  {"reason", "mistakes"},
                                  {"elapsed_ms", minute},
                                  {"change", -5},
                                  {"finished_at", noon + minute}});
  CHECK(send(moves(game), r.now)["reason"] == "out of time");
}
TEST_CASE_FIXTURE(Ladder, "Hints, extra mistakes and forged moves are refused without ending the game") {
  start();
  r.now += 5 * minute;
  const auto good = moves(game);
  auto refused = [&](const Bytes& log) { return status([&] { send(log, r.now); }); };
  CHECK(refused(moves(game, {.hint = true})) == 400);
  CHECK(refused(moves(game, {.mistakes = 3, .keep_playing = true})) == 400);
  CHECK(refused(moves(game, {.stop_early = true})) == 400);
  CHECK(refused(moves(game, {.step = 399})) == 400);
  CHECK(refused(moves(game, {.step = 60000})) == 400);  // longer than the time since the start
  CHECK(refused({}) == 400);
  auto forged = good;
  forged.pop_back();
  CHECK(refused(forged) == 400);
  forged.resize(good.size() - 6);
  CHECK(refused(forged) == 400);
  forged = good;
  forged[5] = 0x7F;
  CHECK(refused(forged) == 400);
  forged = good;
  forged[4] = 81;
  CHECK(refused(forged) == 400);
  forged = good;
  forged.insert(forged.end(), good.begin(), good.begin() + 6);
  CHECK(refused(forged) == 400);
  CHECK(refused(Bytes(6 * sudoku::kMaxLog + 1)) == 413);
  for (const auto& bad : {Json("yes"), Json(1), Json(nullptr), Json::array({true})}) {
    r.data = {{"game_id", game["game_id"]}, {"give_up", bad}};
    CHECK_THROWS_AS(ranked_finish(r), Json::exception);
  }
  r.data = {{"game_id", game["game_id"]}, {"move_log", hex(good)}, {"finished_at", UINT64_MAX}};
  CHECK(status([&] { ranked_finish(r); }) == 400);
  CHECK(profile()["playing"] == true);
  CHECK(send(good, r.now)["won"] == true);
}
TEST_CASE_FIXTURE(Ladder, "Only a minute's delay is forgiven; otherwise the server's clock decides") {
  standing(0);
  auto elapsed = [&](Number waited, Number claimed) {
    start();
    const auto began = r.now;
    r.now += waited;
    return send(moves(game), began + claimed)["elapsed_ms"].get<Number>();
  };
  CHECK(elapsed(10 * minute, 9 * minute) == 9 * minute);
  CHECK(elapsed(10 * minute, 9 * minute - 1) == 10 * minute);
  CHECK(elapsed(10 * minute, 10 * minute + 1) == 10 * minute);
  CHECK(elapsed(10 * minute, -5 * minute) == 10 * minute);
  // The moves themselves took longer than the time claimed.
  start();
  const auto played = Number(moves(game).size() / 6) * 500;
  CHECK(elapsed(minute, 0) == played);
}
TEST_CASE_FIXTURE(Ladder, "Sending a finish twice, or for someone else's game, changes nothing") {
  auto first = win(minute);
  r.now += 3 * day_ms;
  r.data = {{"game_id", game["game_id"]}};
  CHECK(ranked_finish(r) == first);
  r.data["give_up"] = true;
  CHECK(ranked_finish(r) == first);
  CHECK(profile()["player"]["wins"] == 1);
  auto kept = db.query("SELECT length(clues)+length(solution) FROM ranked_games");
  REQUIRE(kept.next());
  CHECK(kept.num() == 0);
  start();
  r.user = 2;
  for (const auto& id : {game["game_id"], Json(999)}) {
    r.data = {{"game_id", id}, {"give_up", true}};
    CHECK(status([&] { ranked_finish(r); }) == 404);
  }
  r.user = 1;
  CHECK(profile()["playing"] == true);
}
TEST_CASE_FIXTURE(Ladder, "The leaderboard shares ranks on ties and leaves out hidden and unnamed players") {
  for (int user = 1; user <= 5; ++user) {
    r.user = user;
    r.now = noon + (user == 1 ? 10 : user);
    standing(user <= 3 ? 500 : 900 - user, 4 + user);
  }
  db.exec("UPDATE users SET hidden=1 WHERE id=4");
  r.user = 1;
  r.data = {{"limit", 2}};
  auto reply = ranked(r);
  REQUIRE(reply["entries"].size() == 2);
  CHECK(reply["entries"][0] ==
        Json{{"user_id", 5}, {"nickname", "Player5"}, {"points", 895}, {"wins", 9}, {"rank", 1}});
  CHECK(reply["entries"][1]["user_id"] == 2);  // reached 500 points first
  CHECK(reply["entries"][1]["rank"] == 2);
  CHECK(reply["me"]["user_id"] == 1);
  CHECK(reply["me"]["rank"] == 2);
  db.exec("UPDATE users SET nickname=NULL WHERE id=1");
  auto unnamed = profile();
  CHECK(unnamed["me"].is_null());
  CHECK(unnamed["player"]["points"] == 500);
  CHECK(unnamed["entries"].size() == 3);
  r.user = 4;
  CHECK(profile()["me"].is_null());
  for (int limit : {0, 101}) {
    r.data = {{"limit", limit}};
    CHECK(status([&] { ranked(r); }) == 400);
  }
}
TEST_CASE_FIXTURE(Ladder, "Only the latest ten games are listed, newest first") {
  for (int i = 0; i < 12; ++i) {
    r.now += minute;
    lose();
  }
  auto recent = profile()["recent"];
  REQUIRE(recent.size() == 10);
  CHECK(recent[0]["finished_at"] == noon + 12 * minute);
  CHECK(recent[9]["finished_at"] == noon + 3 * minute);
}
TEST_CASE_FIXTURE(Ladder, "Signed-out visitors see only the leaderboard, and deleting an account removes its games") {
  win(minute);
  start();
  r.user = 0;
  auto visitor = profile();
  CHECK(visitor.size() == 2);
  CHECK(visitor["me"].is_null());
  CHECK(visitor["entries"].size() == 1);
  CHECK(status([&] { ranked_start(r); }) == 401);
  CHECK(status([&] { ranked_finish(r); }) == 401);
  db.exec("DELETE FROM users WHERE id=1");
  CHECK_FALSE(db.query("SELECT 1 FROM ranked_players").next());
  CHECK_FALSE(db.query("SELECT 1 FROM ranked_games").next());
  CHECK(profile()["entries"].empty());
}
