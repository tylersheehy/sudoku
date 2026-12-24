// Ranked games through the web addresses the extension uses.
#include <doctest.h>
#include <httplib.h>
#include <atomic>
#include <filesystem>
#include <functional>
#include <future>
#include <set>
#include <thread>
#include "http.hpp"
#include "ranked-play.hpp"
using namespace online;
namespace {
struct Google final : GoogleVerifier {
  std::optional<Identity> verify(const std::string& token) override { return Identity{token, "app", INT64_MAX}; }
};
struct Online {
  Google google;
  std::atomic<Number> now{noon}, tick{0};  // tick: how far the clock moves each time it is read
  std::function<void()> on_clock;          // runs whenever the server reads the clock
  httplib::Server server;
  std::thread worker;
  int port = 0;
  Online() {
    std::filesystem::remove("ranked-http.db");
    Config config;
    config.path = "ranked-http.db";
    config.audiences = {"app"};
    config.key_id = "a";
    config.keys["a"] = std::string(32, 'k');
    config.verifier = &google;
    config.clock = [this] {
      if (on_clock) on_clock();
      return now.fetch_add(tick) + tick;
    };
    routes(server, config);
    port = server.bind_to_any_port("127.0.0.1");
    REQUIRE(port > 0);
    worker = std::thread([this] { server.listen_after_bind(); });
    server.wait_until_ready();
  }
  ~Online() {
    server.stop();
    worker.join();
  }
  httplib::Client client() const {
    httplib::Client c("127.0.0.1", port);
    c.set_read_timeout(60);
    return c;
  }
  httplib::Headers sign_in(const std::string& who) const {
    auto reply = client().Post("/v1/auth/google", Json{{"token", who}}.dump(), "application/json");
    REQUIRE(reply);
    REQUIRE(reply->status == 200);
    return {{"Authorization", "Bearer " + Json::parse(reply->body).at("token").get<std::string>()}};
  }
  // The status, and the reply if there is one.
  std::pair<int, Json> post(const httplib::Headers& who, const std::string& path, const Json& body) const {
    auto reply = client().Post("/v1/ranked/" + path, who, body.dump(), "application/json");
    if (!reply) return {0, nullptr};
    return {reply->status, reply->body.empty() ? Json(nullptr) : Json::parse(reply->body)};
  }
};
}  // namespace
TEST_CASE_FIXTURE(Online, "Ranked over HTTP: play, retry, leaderboard and account deletion") {
  CHECK(post({}, "start", Json::object()).first == 401);
  CHECK(post({}, "finish", Json::object()).first == 401);
  auto me = sign_in("me");
  auto named = client().Put("/v1/me/nickname", me, R"({"nickname":"Owl"})", "application/json");
  REQUIRE(named->status == 200);
  auto [started, game] = post(me, "start", Json::object());
  REQUIRE(started == 200);
  now += 2 * minute;
  CHECK(post(me, "start", Json::object()).second["game_id"] == game["game_id"]);
  Json finish = {{"game_id", game["game_id"]}, {"give_up", "yes"}};
  CHECK(post(me, "finish", finish).first == 400);
  CHECK(post(me, "finish", Json::object()).first == 400);
  CHECK(post(sign_in("other"), "finish", finish).first == 404);
  finish = {{"game_id", game["game_id"]}, {"move_log", hex(moves(game))}, {"finished_at", now.load()}};
  auto [status, result] = post(me, "finish", finish);
  CHECK(status == 200);
  CHECK(result["change"] == 70);
  now += minute;
  CHECK(post(me, "finish", finish).second == result);
  auto visitor = Json::parse(client().Get("/v1/ranked?limit=1")->body);
  CHECK(visitor.size() == 2);
  CHECK(visitor["entries"][0]["nickname"] == "Owl");
  auto mine = Json::parse(client().Get("/v1/ranked", me)->body);
  CHECK(mine["me"] == visitor["entries"][0]);
  CHECK(mine["recent"].size() == 1);
  CHECK(client().Get("/v1/ranked?limit=101")->status == 400);
  REQUIRE(post(me, "start", Json::object()).first == 200);
  REQUIRE(client().Delete("/v1/me", me)->status == 200);
  CHECK(post(me, "start", Json::object()).first == 401);
  Database db("ranked-http.db");
  CHECK_FALSE(db.query("SELECT 1 FROM ranked_players").next());
  CHECK_FALSE(db.query("SELECT 1 FROM ranked_games").next());
}
TEST_CASE_FIXTURE(Online, "Starting in several tabs at once gives one puzzle, and its clock starts when it is ready") {
  auto me = sign_in("me");
  tick = 1000;
  std::vector<std::future<std::pair<int, Json>>> tabs;
  tabs.reserve(4);
  for (int i = 0; i < 4; ++i)
    tabs.push_back(std::async(std::launch::async, [&] { return post(me, "start", Json::object()); }));
  std::set<Number> games;
  for (auto& tab : tabs) {
    auto [status, game] = tab.get();
    REQUIRE(status == 200);
    games.insert(game["game_id"].get<Number>());
  }
  CHECK(games.size() == 1);
  // A request reads the clock when it arrives and again when the puzzle is ready.
  auto other = sign_in("other");
  const auto asked = now.load();
  CHECK(post(other, "start", Json::object()).second["started_at"] == asked + 2000);
}
TEST_CASE_FIXTURE(Online, "Ranked games are limited to twenty requests a minute, apart from the leaderboard") {
  auto me = sign_in("me");
  for (int i = 0; i < 20; ++i) CHECK(post(me, "finish", {{"game_id", 1}, {"give_up", true}}).first == 404);
  CHECK(post(me, "start", Json::object()).first == 429);
  CHECK(client().Get("/v1/ranked", me)->status == 200);
  now += minute;
  CHECK(post(me, "start", Json::object()).first == 200);
}
TEST_CASE_FIXTURE(Online, "Deleting the account while its puzzle is being made leaves nothing behind") {
  auto me = sign_in("me");
  Database db("ranked-http.db");
  int reads = 0;
  // The second reading comes once the puzzle is ready.
  on_clock = [&] {
    if (++reads == 2) db.exec("DELETE FROM users");
  };
  CHECK(post(me, "start", Json::object()).first == 401);
  on_clock = nullptr;
  CHECK(reads == 2);
  CHECK_FALSE(db.query("SELECT 1 FROM ranked_games").next());
  CHECK_FALSE(db.query("SELECT 1 FROM ranked_players").next());
}
