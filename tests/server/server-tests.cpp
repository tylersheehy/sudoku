#define DOCTEST_CONFIG_IMPLEMENT
#include <doctest.h>
#include <chrono>
#include <filesystem>
#include <iostream>
#include <random>
#include "database.hpp"
#include "routes.hpp"
#include "sudoku.hpp"
using namespace online;
// Run in a private directory even if the executable is launched by hand.
int main(int argc, char** argv) try {
  namespace fs = std::filesystem;
  auto root = fs::current_path();
  auto sandbox = fs::temp_directory_path() / ("sudoku-tests-" + std::to_string(std::random_device{}()));
  if (!fs::create_directory(sandbox)) return 1;
  fs::current_path(sandbox);
  int result = doctest::Context(argc, argv).run();
  fs::current_path(root);
  fs::remove_all(sandbox);
  return result;
} catch (const std::exception& error) {
  std::cerr << "Server test runner failed: " << error.what() << '\n';
  return 1;
}

TEST_CASE("Preparing tomorrow follows UTC leap days and year boundaries") {
  using namespace std::chrono;
  auto next = [](sys_days date) {
    return tomorrow_utc(duration_cast<milliseconds>(date.time_since_epoch()).count() + day_ms - 1);
  };
  CHECK(next(year(2028) / February / 28) == 20280229);
  CHECK(next(year(2028) / February / 29) == 20280301);
  CHECK(next(year(2026) / December / 31) == 20270101);
}
TEST_CASE("Native dependencies") { CHECK(sqlite3_libversion_number() == 3053002); }
TEST_CASE("WAL and foreign keys") {
  std::filesystem::remove("schema.db");
  Database db("schema.db");
  auto mode = db.query("PRAGMA journal_mode");
  REQUIRE(mode.next());
  CHECK(mode.str() == "wal");
  auto timeout = db.query("PRAGMA busy_timeout");
  REQUIRE(timeout.next());
  CHECK(timeout.num() == 5000);
  CHECK_THROWS(db.exec("INSERT INTO daily_sessions VALUES(20261222,0,1,0)"));
}

struct Fixture {
  static const char* fresh() {
    std::filesystem::remove("routes.db");
    return "routes.db";
  }
  Database db{fresh()};
  static constexpr Number noon = 1797940800000;
  Json key = {{"day", 20261222}, {"difficulty", 0}};
  Request r{db, noon, 1, key};
  sudoku::Puzzle p = sudoku::generate_daily_puzzle(20261222, 0);
  Fixture() {
    std::mutex mutex;
    std::unique_lock guard(mutex);
    DailyCache cache;
    cache.prepare(db, 20261222, 0, guard);
    for (int i = 1; i <= 5; ++i) db.exec("INSERT INTO users(google_sub,created_at) VALUES(?,0)", std::to_string(i));
  }
  Bytes solve(int step = 500, int mistakes = 1, bool hint = true) {
    sudoku::Game g;
    g.flags = sudoku::kDaily;
    g.clues = g.values = p.clues;
    g.solution = p.solution;
    Number t = 0;
    using enum sudoku::Action;
    for (int i = 0; i < 81; ++i)
      if (!p.clues[i]) {
        int n = p.solution[i];
        if (mistakes) {
          REQUIRE(g.apply(kNote, i, 2, t += step));
          REQUIRE(g.apply(kUndo, 0, 0, t += step));
          for (int j = 0; j < mistakes; ++j) REQUIRE(g.apply(kEnter, i, (n + j) % 9 + 1, t += step));
          if (mistakes == 3) REQUIRE(g.apply(kKeepPlaying, 0, 0, t += step));
          REQUIRE(g.apply(kErase, i, 0, t += step));
          mistakes = 0;
        }
        REQUIRE(g.apply(hint ? kHint : kEnter, i, n, t += step));
        hint = false;
      }
    return sudoku::export_log(g);
  }
  Json finish(const Bytes& log, Number time = noon) {
    r.data["move_log"] = hex(log);
    r.data["finished_at"] = time;
    r.data["mistakes"] = 0;
    r.data["hints_used"] = 0;
    return submit(r);
  }
};
TEST_CASE_FIXTURE(Fixture, "Daily clues and first signed start") {
  r.user = 0;
  auto response = daily(r);
  CHECK(response["clues"] == Json(p.clues));
  CHECK_FALSE(response.contains("solution"));
  r.user = 1;
  r.now += 1000;
  daily(r);
  r.now += 1000;
  daily(r);
  auto start = db.query("SELECT started_at FROM daily_sessions");
  REQUIRE(start.next());
  CHECK(start.num() == noon + 1000);
  r.data["day"] = 20261223;
  CHECK_THROWS_AS(daily(r), Error);
}
TEST_CASE_FIXTURE(Fixture, "Replay checks and idempotent results") {
  r.now -= 90000;
  daily(r);
  r.now = noon;
  auto log = solve();
  auto forged = log;
  forged[4 * 6 + 5] ^= 1;
  CHECK_THROWS_AS(finish(forged), Error);
  forged = log;
  forged.pop_back();
  CHECK_THROWS_AS(finish(forged), Error);
  CHECK_THROWS_AS(finish(solve(399, 0, false)), Error);
  CHECK_THROWS_AS(finish(log, noon + 120001), Error);
  r.now += 8 * day_ms;
  CHECK_THROWS_AS(finish(log), Error);
  CHECK_THROWS_AS(finish(log, noon + day_ms), Error);
  r.now = noon;
  auto score = finish(log);
  CHECK(score["hints_used"] == 1);
  CHECK(score["mistakes"] == 1);
  CHECK(score["elapsed_ms"] == 90000);
  CHECK(finish({}) == score);
  r.user = 2;
  r.now += 6 * day_ms;
  CHECK(finish(solve(500, 3))["ranked"] == false);
}
TEST_CASE_FIXTURE(Fixture, "Only replayed daily data decides skill, independent of position and client claims") {
  db.exec("UPDATE users SET nickname='Player'||id");
  r.data["ranks"] = true;
  r.data["division"] = 24;
  r.data["rating"] = 2399;
  CHECK(leaderboard(r)["my_skill"].is_null());
  CHECK_THROWS_AS(finish(solve(399, 0, false)), Error);
  CHECK(leaderboard(r)["my_skill"].is_null());
  r.now -= 90000;
  daily(r);
  r.now = noon;
  finish(solve());  // One hint and one mistake, despite zeroes sent in the body.
  finish(solve(500, 0, false));
  auto board = leaderboard(r);
  CHECK(board["my_skill"]["rating"] == 470);
  CHECK(board["my_skill"]["results"] == 1);
  CHECK(board["me"]["division"] == 5);
  CHECK(board["me"]["rank"] == 1);
  r.user = 2;
  finish(solve(500, 3));
  board = leaderboard(r);
  CHECK(board["my_skill"].is_null());
  CHECK(board["me"].is_null());
  REQUIRE(board["entries"].size() == 1);
  CHECK(board["entries"][0]["division"] == 5);
  CHECK_FALSE(board["entries"][0].contains("rating"));
  r.data.erase("ranks");
  board = leaderboard(r);
  CHECK(board.size() == 2);
  CHECK(board["entries"][0].size() == 5);
}

TEST_CASE_FIXTURE(Fixture, "Skill uses the ten latest eligible finishes, across difficulties") {
  r.data["ranks"] = true;
  auto result = [&](Number day, Number level, Number elapsed, Number ranked) {
    db.exec("INSERT INTO daily_scores VALUES(?,?,1,0,?,0,?,X'00',?)", day, level, elapsed, day, ranked);
  };
  result(20261201, 0, 12 * minute, 1);
  CHECK(leaderboard(r)["my_skill"]["division"] == 1);
  for (int day = 2; day <= 11; ++day) result(20261200 + day, 5, minute, 1);
  result(20261212, 0, 20 * minute, 0);
  auto rank = leaderboard(r)["my_skill"];
  CHECK(rank["rating"] == 2399);
  CHECK(rank["division"] == 24);
  CHECK(rank["results"] == 10);
  result(20261213, 0, 5 * minute, 1);
  CHECK(leaderboard(r)["my_skill"]["rating"] == 2219);
  result(20261214, 0, 6 * minute, 1);
  CHECK(leaderboard(r)["my_skill"]["rating"] == 2027);
  CHECK(leaderboard(r)["entries"].empty());  // No score today, no name.
  db.exec("UPDATE users SET hidden=1 WHERE id=1");
  CHECK(leaderboard(r)["my_skill"].is_null());
}
TEST_CASE_FIXTURE(Fixture, "Nickname moderation ignores spacing, case and common digit substitutions") {
  for (auto name : {"A d-M_1 N", "4DM1N99", "M0d 3r4-t0R", "5u_p p0r7", "F_u C-k", "5 h-1_7", "SudokuAdmin",
                    "Badminton_Admin", "Supporter 5h17"}) {
    CAPTURE(name);
    r.data["nickname"] = name;
    CHECK_THROWS_WITH_AS(nickname(r), "blocked nickname", Error);
  }
  for (auto name : {"BadmintonFan", "Grid Supporter", "SushiTime", "Ashita", "Sudoku_101", "Puzzl3-54"}) {
    CAPTURE(name);
    r.now += day_ms;
    r.data["nickname"] = name;
    CHECK(nickname(r).at("nickname") == name);
  }
  auto saved = db.query("SELECT nickname_key FROM users WHERE id=1");
  REQUIRE(saved.next());
  CHECK(saved.str() == "puzzl3-54");
}
TEST_CASE_FIXTURE(Fixture, "Ties, own rank, reports and nickname rules") {
  CHECK(leaderboard(r)["entries"].empty());
  auto set_name = [&](const std::string& n) {
    r.data["nickname"] = n;
    return nickname(r);
  };
  CHECK_THROWS_AS(set_name("Admin"), Error);
  set_name("Player");
  CHECK_THROWS_AS(set_name("Another"), Error);
  r.user = 2;
  CHECK_THROWS_AS(set_name("pLaYer"), Error);
  for (int i = 1; i <= 4; i++) {
    r.user = i;
    if (i > 1) set_name("Player" + std::to_string(i));
    finish(solve(i == 3 ? 600 : 500, i == 4 ? 3 : 0, false), noon - i);
  }
  r.user = 3;
  r.data["limit"] = 2;
  r.data["ranks"] = true;
  auto board = leaderboard(r);
  CHECK(board["entries"][0]["user_id"] == 2);
  CHECK(board["entries"][1]["rank"] == 1);
  CHECK(board["me"]["rank"] == 3);
  CHECK(board["me"]["division"] == board["my_skill"]["division"]);
  r.data["user_id"] = 1;
  report(r);
  report(r);
  r.user = 2;
  report(r);
  CHECK(leaderboard(r)["entries"][1]["user_id"] == 1);
  r.user = 4;
  report(r);
  r.user = 1;
  CHECK(leaderboard(r)["me"].is_null());
  CHECK(leaderboard(r)["my_skill"].is_null());
  r.user = 3;
  CHECK(leaderboard(r)["me"]["rank"] == 2);
}
TEST_CASE_FIXTURE(Fixture, "Save validation and conflict copy") {
  sudoku::Game game;
  game.clues = game.values = p.clues;
  game.solution = p.solution;
  game.hardest = p.rating.hardest;
  auto b = sudoku::export_game(game);
  r.data = {{"base_revision", 0}, {"edited_at", noon + 500}, {"state_blob", hex(b)}};
  CHECK(save(r, "game")["edited_at"] == noon);
  b[100] ^= 1;
  r.data["state_blob"] = hex(b);
  CHECK_THROWS_AS(save(r, "game"), Error);
  r.data["state_blob"] = std::string(65538, '0');
  CHECK_THROWS_AS(save(r, "game"), Error);
  CHECK_THROWS_AS(save(r, "progress"), Error);
  r.data["state_blob"] = "invalid";
  CHECK_THROWS_AS(save(r, "progress"), Error);
  r.data["state_blob"] = "{}";
  CHECK(save(r, "progress")["revision"] == 1);
  r.data["state_blob"] = "[]";
  auto conflict = save(r, "progress");
  CHECK(r.status == 409);
  CHECK(conflict["state_blob"] == "{}");
  CHECK(conflict["revision"] == 1);
  CHECK(conflict["edited_at"] == noon);
  r.data["base_revision"] = 1;
  CHECK(save(r, "progress")["revision"] == 2);
  CHECK(saves(r)["slots"]["progress"]["state_blob"] == "[]");
  r.user = 2;
  CHECK(saves(r)["slots"].empty());
}
TEST_CASE_FIXTURE(Fixture, "Backup restored to another file") {
  std::filesystem::remove("backup.db");
  std::filesystem::remove("restore.db");
  finish(solve());
  db.backup("backup.db");
  CHECK_THROWS(db.backup("backup.db"));
  std::filesystem::copy_file("backup.db", "restore.db");
  Database restored("restore.db");
  auto row = restored.query("SELECT mistakes FROM daily_scores");
  REQUIRE(row.next());
  CHECK(row.num() == 1);
}
TEST_CASE_FIXTURE(Fixture, "Daily saves match the requested difficulty") {
  sudoku::Game g;
  g.clues = g.values = p.clues;
  g.solution = p.solution;
  g.flags = sudoku::kDaily;
  g.day = 20261222;
  r.data = {{"base_revision", 0}, {"edited_at", noon}, {"state_blob", hex(sudoku::export_game(g))}};
  CHECK_THROWS_AS(save(r, "daily-1"), Error);
  CHECK_THROWS_AS(save(r, "game"), Error);
  CHECK(save(r, "daily-0")["revision"] == 1);
  CHECK(saves(r)["slots"]["daily-0"]["state_blob"] == r.data["state_blob"]);
}
TEST_CASE_FIXTURE(Fixture, "Own score outside the top fifty") {
  for (int i = 6; i <= 56; ++i) db.exec("INSERT INTO users(google_sub,created_at) VALUES(?,0)", std::to_string(i));
  db.exec("UPDATE users SET nickname='P'||id");
  db.exec("INSERT INTO daily_scores SELECT 20261222,0,id,0,30000+id,0,0,X'00',1 FROM users");
  r.user = 56;
  auto board = leaderboard(r);
  CHECK(board["entries"].size() == 50);
  CHECK(board["me"]["rank"] == 56);
  CHECK(board["me"]["elapsed_ms"] == 30056);
}
