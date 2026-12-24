// Diamond and above lose points after 30 days without a finished ranked game.
#include <doctest.h>
#include "ladder.hpp"
using namespace online;
namespace {
struct Idle : Ladder {
  // The player's standing after not playing for this long.
  Json after(Number points, Number idle) {
    r.now = noon;
    standing(points);
    r.now += idle;
    return profile()["player"];
  }
};
}  // namespace

TEST_CASE_FIXTURE(Idle, "Points drop by ten a day from the 31st day, down to the top of Emerald") {
  const auto kept = after(1250, 31 * day_ms - 1);
  CHECK(kept["points"] == 1250);
  CHECK(kept["decay"] == Json{{"starts_at", noon + 31 * day_ms}, {"lost", 0}});
  const auto first = after(1250, 31 * day_ms);
  CHECK(first["points"] == 1240);
  CHECK(first["decay"]["lost"] == 10);
  CHECK(first["best"] == 1250);
  CHECK(after(1250, 32 * day_ms - 1)["points"] == 1240);
  const auto last = after(1250, 35 * day_ms);
  CHECK(last["points"] == 1200);
  CHECK(last["difficulty"] == 4);
  for (int days : {36, 400}) {
    const auto fallen = after(1250, days * day_ms);
    CHECK(fallen["points"] == 1199);
    CHECK(fallen["difficulty"] == 3);
    CHECK(fallen["decay"]["lost"] == 51);
  }
  CHECK(after(2650, 130 * day_ms)["points"] == 1650);
  CHECK(after(1200, 31 * day_ms)["points"] == 1199);
  CHECK(after(1250, -minute)["points"] == 1250);  // the server's clock was put back
}
TEST_CASE_FIXTURE(Idle, "Emerald and below never decay") {
  for (Number points : {0, 450, 1199}) {
    const auto player = after(points, 400 * day_ms);
    CHECK(player["points"] == points);
    CHECK(player["decay"].is_null());
  }
}
TEST_CASE_FIXTURE(Idle, "Any finished game stops the decay and starts the thirty days again") {
  CHECK(after(1350, 40 * day_ms)["points"] == 1250);
  auto lost = lose();
  CHECK(lost["before"] == 1250);
  CHECK(lost["change"] == -18);
  CHECK(lost["player"]["decay"] == Json{{"starts_at", r.now + 31 * day_ms}, {"lost", 0}});
  r.now += 30 * day_ms;
  CHECK(profile()["player"]["points"] == 1232);
  CHECK(win(minute)["player"]["points"] == 1267);
  r.now += 31 * day_ms;
  CHECK(profile()["player"]["points"] == 1257);

  // Looking, or only starting a game, doesn't count as playing.
  start();
  r.now += day_ms;
  CHECK(profile()["player"]["points"] == 1247);

  CHECK(after(1350, 60 * day_ms)["points"] == 1199);
}
TEST_CASE_FIXTURE(Idle, "The leaderboard uses the points left") {
  r.now = noon;
  standing(1500);
  r.now += 40 * day_ms;
  r.user = 2;
  standing(1450);
  auto board = profile();
  REQUIRE(board["entries"].size() == 2);
  CHECK(board["entries"][0]["user_id"] == 2);
  CHECK(board["entries"][1]["points"] == 1400);
  r.user = 1;
  auto mine = profile()["me"];
  CHECK(mine["points"] == 1400);
  CHECK(mine["rank"] == 2);
}
