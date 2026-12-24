// Placements: a new player chooses where to start, and five to seven games decide the rank. Also the one-mistake rule.
#include <doctest.h>
#include "ladder.hpp"
using namespace online;
namespace {
struct Newcomer : Ladder {
  // The first game of a placement starting at `level`: 1 is Medium (Silver), 3 is Expert (Emerald).
  void choose(int level) { start({{"level", level}, {"one_mistake", true}}); }
  Json solve(Number time = minute) {
    r.now += time;
    return send(moves(game), r.now);
  }
  Json give_up() {
    r.data = {{"game_id", game.at("game_id")}, {"give_up", true}};
    return ranked_finish(r);
  }
  Json win_next(Number time = minute) {
    start();
    return solve(time);
  }
};
Number points(const Json& result) { return result.at("player").at("points").get<Number>(); }
Json placement(Number games_left, Number losses) { return {{"games_left", games_left}, {"losses", losses}}; }
}  // namespace

TEST_CASE_FIXTURE(Newcomer, "A new player can start at the bottom of Silver, Gold or Emerald") {
  for (int level = 1; level <= 3; ++level) {
    CAPTURE(level);
    r.user = level;
    CHECK(profile()["player"]["can_choose"] == true);
    choose(level);
    CHECK(game["difficulty"] == level);
    CHECK(game["one_mistake"] == true);
    const auto& player = game["player"];
    CHECK(player["points"] == 300 * level);
    CHECK(player["placement"] == placement(5, 0));
    CHECK(player["placements_left"] == 5);
    CHECK(player["loss"] == 0);
    CHECK(player["best"] == 0);
    CHECK(player["can_choose"] == false);
  }
}
TEST_CASE_FIXTURE(Newcomer, "Starting at the bottom is the same as before") {
  choose(0);
  CHECK(game["difficulty"] == 0);
  CHECK(game["player"]["placement"].is_null());
  CHECK(profile()["player"]["can_choose"] == false);  // the first game is under way
  CHECK(give_up()["change"] == 0);
  CHECK(profile()["player"]["can_choose"] == false);
  CHECK(profile()["player"]["placements_left"] == 4);
}
TEST_CASE_FIXTURE(Newcomer, "Only a new player's choice counts, and only real levels are accepted") {
  for (const auto& bad : {Json(4), Json(-1), Json("3"), Json(1.5), Json(nullptr)}) {
    r.puzzle = easy;
    r.puzzle_level = 3;
    r.data = {{"level", bad}};
    CHECK(status([&] { ranked_start(r); }) == 400);
  }
  r.data = {{"level", 3}};
  r.puzzle_level = 0;  // the puzzle was made for another level
  CHECK(status([&] { ranked_start(r); }) == 503);
  CHECK(profile()["player"]["can_choose"] == true);

  choose(2);
  const auto first = game["game_id"];
  choose(3);  // asked again while the first game is under way
  CHECK(game["game_id"] == first);
  CHECK(game["player"]["points"] == 600);
  give_up();
  choose(3);
  CHECK(game["player"]["points"] == 600);
  CHECK(game["difficulty"] == 2);

  r.user = 2;
  standing(150);
  choose(3);
  CHECK(game["difficulty"] == 0);
  CHECK(game["player"]["points"] == 150);
}
TEST_CASE_FIXTURE(Newcomer, "Wins count double but never pass Emerald III, and the rank is kept after five games") {
  choose(3);
  auto first = solve();
  CHECK(first["placement"] == true);
  CHECK(first["doubled"] == true);
  CHECK(first["change"] == 70);
  CHECK(first["player"]["placement"] == placement(4, 0));
  CHECK(first["player"]["best"] == 0);
  CHECK(points(win_next()) == 1040);
  CHECK(points(win_next()) == 1120);
  CHECK(points(win_next()) == 1199);
  auto last = win_next();
  CHECK(last["placement"] == true);
  CHECK(last["change"] == 0);
  CHECK(last["player"]["points"] == 1199);
  CHECK(last["player"]["best"] == 1199);
  CHECK(last["player"]["placement"].is_null());
  CHECK(last["player"]["placements_left"] == 0);
  auto after = win_next();  // ordinary games may go on to Diamond
  CHECK(after["placement"] == false);
  CHECK(after["change"] == 40);
  CHECK(after["player"]["difficulty"] == 4);
}
TEST_CASE_FIXTURE(Newcomer, "Five fast wins from Gold reach Emerald") {
  choose(2);
  solve();
  for (int i = 0; i < 3; ++i) win_next();
  auto last = win_next();
  CHECK(points(last) == 980);
  CHECK(last["player"]["difficulty"] == 3);
}
TEST_CASE_FIXTURE(Newcomer, "The third loss drops a rank, and each of the next two games lost drops another") {
  choose(3);
  CHECK(give_up()["change"] == 0);
  CHECK(lose()["player"]["placement"] == placement(3, 2));
  auto third = lose();
  CHECK(third["change"] == -300);
  CHECK(third["player"]["difficulty"] == 2);
  CHECK(third["player"]["placement"] == placement(2, 3));
  auto fourth = lose();
  CHECK(points(fourth) == 300);
  CHECK(fourth["player"]["placement"] == placement(1, 4));
  auto fifth = lose();
  CHECK(points(fifth) == 0);
  CHECK(fifth["player"]["placement"].is_null());
  CHECK(fifth["player"]["placements_left"] == 0);
  CHECK(fifth["player"]["best"] == 0);
}
TEST_CASE_FIXTURE(Newcomer, "Losses count in total, and two games follow the drop even when it comes last") {
  choose(3);
  solve();
  lose();
  win_next();
  lose();
  auto fifth = lose();
  CHECK(points(fifth) == 600);
  CHECK(fifth["change"] == -440);
  CHECK(fifth["player"]["placement"] == placement(2, 3));
  CHECK(points(win_next()) == 670);
  auto last = win_next();
  CHECK(points(last) == 740);
  CHECK(last["player"]["placement"].is_null());
  CHECK(last["player"]["best"] == 740);
}
TEST_CASE_FIXTURE(Newcomer, "A placement never drops below Bronze I") {
  choose(1);
  give_up();
  lose();
  CHECK(points(lose()) == 0);
  CHECK(points(lose()) == 0);
  auto last = win_next();
  CHECK(points(last) == 70);
  CHECK(last["player"]["placement"].is_null());
}
TEST_CASE_FIXTURE(Newcomer, "A game left for more than a day counts as a placement loss") {
  choose(3);
  r.now += day_ms + 1;
  auto seen = profile();
  CHECK(seen["player"]["placement"] == placement(4, 1));
  CHECK(seen["player"]["points"] == 900);
}
TEST_CASE_FIXTURE(Newcomer, "Players are on the leaderboard only once they are placed") {
  r.user = 2;
  standing(500);
  r.user = 1;
  choose(3);
  solve();
  auto during = profile();
  CHECK(during["me"].is_null());
  REQUIRE(during["entries"].size() == 1);
  CHECK(during["entries"][0]["rank"] == 1);
  for (int i = 0; i < 4; ++i) win_next();
  auto placed = profile();
  CHECK(placed["me"]["rank"] == 1);
  CHECK(placed["entries"].size() == 2);
}
TEST_CASE_FIXTURE(Newcomer, "One wrong digit loses a game with the one-mistake rule, and only then") {
  standing(150);
  start({{"one_mistake", true}});
  r.now += minute;
  auto failed = send(moves(game, {.mistakes = 1}), r.now);
  CHECK(failed["won"] == false);
  CHECK(failed["reason"] == "mistakes");
  CHECK(failed["mistakes"] == 1);
  CHECK(failed["change"] == -5);
  CHECK(profile()["recent"][0]["mistakes"] == 1);

  // A player who sends the moves of a game with three mistakes allowed is refused.
  start({{"one_mistake", true}});
  r.now += minute;
  auto lenient = game;
  lenient["one_mistake"] = false;
  CHECK(status([&] { send(moves(lenient, {.mistakes = 1}), r.now); }) == 400);
  CHECK(solve()["won"] == true);

  start();  // version 1.2.0
  CHECK(game["one_mistake"] == false);
  r.now += minute;
  CHECK(send(moves(game, {.mistakes = 2}), r.now)["won"] == true);
  CHECK_THROWS_AS(start({{"one_mistake", "yes"}}), Json::exception);
}
TEST_CASE_FIXTURE(Newcomer, "Deleting the account removes the placement") {
  choose(3);
  db.exec("DELETE FROM users WHERE id=1");
  CHECK_FALSE(db.query("SELECT 1 FROM ranked_placements").next());
}
