#include <doctest.h>
#include <httplib.h>
#include <atomic>
#include <filesystem>
#include <future>
#include <random>
#include <thread>
#include "http.hpp"
#include "sudoku.hpp"
using namespace online;
namespace {
struct Fake final : GoogleVerifier {
  std::promise<void> asked, answer;  // for the token "slow"
  std::optional<Identity> verify(const std::string& token) override {
    if (token == "invalid") return {};
    if (token == "slow") {
      asked.set_value();
      answer.get_future().wait();
    }
    const auto* audience = token == "wrong" ? "other" : token == "iphone" ? "iphone-app" : "app";
    return Identity{"subject", audience, token == "expired" ? 0 : INT64_MAX};
  }
};
// Sign in with Apple, for the iPhone app. The same account number as Google's, to show the two stay apart.
struct FakeApple final : AppleVerifier {
  std::optional<Identity> verify(const std::string& token, const std::string& nonce) override {
    if (token == "invalid" || nonce != "nonce") return {};
    return Identity{"subject", token == "wrong" ? "other" : "com.example.sudoku", INT64_MAX, true};
  }
};
struct Site {
  Fake fake;
  FakeApple apple;
  std::atomic<Number> now{1797940800000};
  Config config;
  httplib::Server server;
  std::thread worker;
  int port;
  explicit Site(bool testing = true, const std::string& proxy = {}, bool prewarm = false) {
    config.prepare_tomorrow = prewarm;
    config.trusted_proxy = proxy;
    config.path = "http.db";
    std::filesystem::remove(config.path);
    config.origin = "chrome-extension://test";
    config.audiences = {"app", "iphone-app"};
    config.apple_audience = "com.example.sudoku";
    config.key_id = "a";
    std::random_device random;
    for (int i = 0; i < 32; ++i) config.keys["a"] += char(random() & 255);
    if (testing) {
      config.verifier = &fake;
      config.apple = &apple;
    }
    config.clock = [this] { return now.load(); };
    routes(server, config);
    port = server.bind_to_any_port("127.0.0.1");
    REQUIRE(port > 0);
    worker = std::thread([this] { server.listen_after_bind(); });
    server.wait_until_ready();
  }
  ~Site() {
    server.stop();
    worker.join();
  }
  httplib::Client client() const { return httplib::Client("127.0.0.1", port); }
  httplib::Result sign(const std::string& input) const {
    return client().Post("/v1/auth/google", Json{{"token", input}}.dump(), "application/json");
  }
  httplib::Result sign_apple(const std::string& input, const std::string& nonce = "nonce") const {
    return client().Post("/v1/auth/apple", Json{{"token", input}, {"nonce", nonce}}.dump(), "application/json");
  }
  httplib::Headers headers() const {
    auto reply = sign("valid");
    REQUIRE(reply);
    REQUIRE(reply->status == 200);
    return {{"Authorization", "Bearer " + Json::parse(reply->body).at("token").get<std::string>()}};
  }
};
}  // namespace
TEST_CASE("All six prepared dailies stay private until UTC midnight") {
  Site site(true, {}, true);
  Database db(site.config.path.c_str());
  auto complete = [&] {
    auto q = db.query("SELECT count(*) FROM daily_puzzles WHERE day=20261223 AND difficulty BETWEEN 0 AND 5");
    return q.next() && q.num() == 6;
  };
  auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(15);
  while (!complete() && std::chrono::steady_clock::now() < deadline)
    std::this_thread::sleep_for(std::chrono::milliseconds(10));
  REQUIRE(complete());
  CHECK_FALSE(db.query("SELECT 1 FROM daily_sessions").next());
  auto c = site.client();
  auto path = "/v1/daily?day=20261223&difficulty=0";
  auto early = c.Get(path);
  REQUIRE(early);
  CHECK(early->status == 400);
  site.now += day_ms / 2;
  auto published = c.Get(path);
  REQUIRE(published);
  CHECK(published->status == 200);
  CHECK(Json::parse(published->body).at("clues") == Json(sudoku::generate_daily_puzzle(20261223, 0).clues));
}
TEST_CASE_FIXTURE(Site, "Concurrent first requests share a cached puzzle") {
  auto load = [this] {
    auto result = client().Get("/v1/daily?day=20261203&difficulty=3");
    if (!result || result->status != 200) return Json(nullptr);
    return Json::parse(result->body);
  };
  auto one = std::async(std::launch::async, load);
  auto two = load();
  REQUIRE(two.contains("clues"));
  CHECK(one.get() == two);
  Database db(config.path.c_str());
  auto count = db.query("SELECT count(*) FROM daily_puzzles WHERE day=20261203 AND difficulty=3");
  REQUIRE(count.next());
  CHECK(count.num() == 1);
}
TEST_CASE("Only the configured socket peer may supply a client IP") {
  for (const auto& proxy : {"", "192.0.2.1", "127.0.0.1"}) {
    Site site(false, proxy);
    auto client = site.client();
    auto post = [&](const httplib::Headers& h) {
      auto reply = client.Post("/v1/auth/google", h, "{}", "application/json");
      REQUIRE(reply);
      return reply->status;
    };
    auto forwarded = [&](const std::string& value) { return post({{"X-Forwarded-For", value}}); };
    for (int i = 0; i < 10; i++) CHECK(forwarded("192.0.2." + std::to_string(i) + ", 2001:db8::1") == 503);
    CHECK(forwarded("2001:0db8:0:0:0:0:0:1") == 429);
    if (std::string_view(proxy) != "127.0.0.1") {
      CHECK(forwarded("198.51.100.1") == 429);
      continue;
    }
    CHECK(forwarded("198.51.100.1") == 503);
    for (int i = 0; i < 10; i++) CHECK(post({}) == 503);
    CHECK(forwarded("198.51.100.2, invalid") == 429);
    CHECK(forwarded("198.51.100.2,") == 429);
    CHECK(post({{"X-Forwarded-For", "192.0.2.1"}, {"X-Forwarded-For", "192.0.2.2"}}) == 429);
    CHECK(post({{"X-Real-IP", "192.0.2.2"}}) == 429);
  }
  CHECK_THROWS_AS(Site(false, "*"), Error);
}
TEST_CASE("Waiting for Google doesn't hold up other players") {
  Site site;
  auto slow = std::async(std::launch::async, [&] { return site.sign("slow")->status; });
  site.fake.asked.get_future().wait();
  auto other = site.client();
  other.set_read_timeout(3);
  auto health = other.Get("/health");
  site.fake.answer.set_value();
  REQUIRE(health);
  CHECK(health->status == 200);
  CHECK(slow.get() == 200);
}
TEST_CASE("Without verifier sign-in fails closed") {
  Site site(false);
  CHECK(site.sign("valid")->status == 503);
  CHECK(site.sign_apple("valid")->status == 503);
}
TEST_CASE_FIXTURE(Site, "The same Google account is the same player in Chrome and on iPhone") {
  auto chrome = sign("valid"), phone = sign("iphone");
  REQUIRE(chrome);
  REQUIRE(phone);
  REQUIRE(chrome->status == 200);
  REQUIRE(phone->status == 200);
  CHECK(Json::parse(chrome->body).at("user_id") == Json::parse(phone->body).at("user_id"));
}
TEST_CASE_FIXTURE(Site, "Sign in with Apple makes its own account and returns to it") {
  auto google = sign("valid"), first = sign_apple("valid"), again = sign_apple("valid");
  REQUIRE(google);
  REQUIRE(first);
  REQUIRE(again);
  REQUIRE(first->status == 200);
  REQUIRE(again->status == 200);
  auto account = Json::parse(first->body);
  CHECK(account.size() == 3);
  CHECK(account.at("user_id") == Json::parse(again->body).at("user_id"));
  // Apple and Google each said "subject", but they are different people.
  CHECK(account.at("user_id") != Json::parse(google->body).at("user_id"));
  CHECK(client().Get("/v1/sync", {{"Authorization", "Bearer " + account.at("token").get<std::string>()}})->status ==
        200);
  CHECK(sign_apple("invalid")->status == 401);
  CHECK(sign_apple("valid", "other nonce")->status == 401);
  CHECK(sign_apple("wrong")->status == 401);
  CHECK(client().Post("/v1/auth/apple", R"({"token":"valid"})", "application/json")->status == 400);
}
TEST_CASE_FIXTURE(Site, "HTTP health, daily, CORS and limits") {
  auto c = client();
  CHECK(c.Get("/health")->status == 200);
  CHECK(c.Get("/v1/daily?day=20261222&difficulty=0")->status == 200);
  CHECK(c.Get("/v1/daily?day=20261223&difficulty=0")->status == 400);
  CHECK(c.Get("/v1/sync")->status == 401);
  CHECK(c.Get("/health", {{"Origin", "https://example.invalid"}})->status == 403);
  auto pre = c.Options("/v1/sync", {{"Origin", config.origin}});
  CHECK(pre->status == 204);
  CHECK(pre->get_header_value("Access-Control-Allow-Origin") == config.origin);
  for (int i = 0; i < 10; i++) CHECK(sign("invalid")->status == 401);
  CHECK(sign("invalid")->status == 429);
  now += minute;
  CHECK(sign("expired")->status == 401);
  CHECK(sign("wrong")->status == 401);
}
TEST_CASE_FIXTURE(Site, "Multi-origin CORS allows extension and web app origins") {
  Config multi = config;
  multi.origin = "chrome-extension://test, https://play.example.com, http://127.0.0.1:8088";
  httplib::Server second;
  routes(second, multi);
  int other = second.bind_to_any_port("127.0.0.1");
  REQUIRE(other > 0);
  std::thread runner([&] { second.listen_after_bind(); });
  second.wait_until_ready();
  httplib::Client c("127.0.0.1", other);
  for (const auto* ok : {"chrome-extension://test", "https://play.example.com", "http://127.0.0.1:8088"}) {
    auto pre = c.Options("/v1/sync", {{"Origin", ok}});
    REQUIRE(pre);
    CHECK(pre->status == 204);
    CHECK(pre->get_header_value("Access-Control-Allow-Origin") == ok);
  }
  auto bad = c.Get("/health", {{"Origin", "https://evil.example.invalid"}});
  REQUIRE(bad);
  CHECK(bad->status == 403);
  second.stop();
  runner.join();
}
TEST_CASE_FIXTURE(Site, "Google login returns the local ID and latest nickname across devices") {
  auto first = sign("valid");
  REQUIRE(first);
  REQUIRE(first->status == 200);
  auto account = Json::parse(first->body);
  REQUIRE(account.at("user_id").get<Number>() > 0);
  CHECK(account.at("nickname") == "");
  CHECK(account.size() == 3);
  httplib::Headers auth = {{"Authorization", "Bearer " + account.at("token").get<std::string>()}};
  auto named = client().Put("/v1/me/nickname", auth, R"({"nickname":"Player One"})", "application/json");
  REQUIRE(named);
  REQUIRE(named->status == 200);
  auto second = sign("new-google-token");
  REQUIRE(second);
  REQUIRE(second->status == 200);
  auto returning = Json::parse(second->body);
  CHECK(returning.at("user_id") == account.at("user_id"));
  CHECK(returning.at("nickname") == "Player One");
  CHECK(returning.size() == 3);
}
TEST_CASE_FIXTURE(Site, "Rotation, renewal, expiry, epoch and deletion") {
  auto c = client();
  auto h = headers();
  CHECK(c.Put("/v1/me/nickname", h, R"({"nickname":"Player"})", "application/json")->status == 200);
  CHECK(c.Get("/v1/sync", {{"Authorization", h.begin()->second + "x"}})->status == 401);
  auto altered = h;
  auto& token = altered.begin()->second;
  token.back() = token.back() == '0' ? '1' : '0';
  CHECK(c.Get("/v1/sync", altered)->status == 401);
  Database db(config.path.c_str());
  config.key_id = "b";
  config.keys["b"] = config.keys["a"];
  config.keys["b"][0] ^= 1;
  CHECK(authorize(db, config, h.begin()->second, now).user == 1);
  config.keys.erase("a");
  CHECK_THROWS_AS(authorize(db, config, h.begin()->second, now), Error);
  now += 7 * day_ms;
  auto renewed = c.Get("/v1/sync", h)->get_header_value("X-Session-Token");
  CHECK_FALSE(renewed.empty());
  now += 23 * day_ms;
  CHECK(c.Get("/v1/sync", h)->status == 401);
  h = {{"Authorization", "Bearer " + renewed}};
  CHECK(c.Get("/v1/sync", h)->status == 200);
  db.exec("UPDATE users SET token_epoch=token_epoch+1");
  CHECK(c.Get("/v1/sync", h)->status == 401);
  h = headers();
  CHECK(c.Get("/v1/daily?day=20261222&difficulty=0", h)->status == 200);
  CHECK(c.Delete("/v1/me", h)->status == 200);
  auto fresh = headers();
  CHECK(c.Get("/v1/sync", fresh)->status == 200);
  CHECK(c.Get("/v1/sync", h)->status == 401);
  CHECK_FALSE(db.query("SELECT 1 FROM daily_sessions").next());
}
TEST_CASE_FIXTURE(Site, "Two independent servers race to write revision zero") {
  auto h = headers();
  httplib::Server second;
  routes(second, config);
  int other = second.bind_to_any_port("127.0.0.1");
  REQUIRE(other > 0);
  std::thread runner([&] { second.listen_after_bind(); });
  second.wait_until_ready();
  auto write = [&](int p) {
    httplib::Client c("127.0.0.1", p);
    auto reply =
        c.Put("/v1/sync/progress", h, R"({"base_revision":0,"edited_at":1,"state_blob":"{}"})", "application/json");
    return reply ? reply->status : 0;
  };
  auto concurrent = std::async(std::launch::async, write, other);
  int a = write(port), b = concurrent.get();
  second.stop();
  runner.join();
  CHECK(std::min(a, b) == 200);
  CHECK(std::max(a, b) == 409);
}
TEST_CASE("Sliding windows per caller and route") {
  Limits limits;
  for (const auto& [path, cap] : std::map<std::string, int>{
           {"/v1/daily/submit", 10}, {"/v1/auth/google", 10}, {"/v1/daily", 120}, {"/v1/sync/game", 60}}) {
    for (int i = 0; i < cap; ++i) limits.take("user:1", path, 0);
    CHECK_THROWS_AS(limits.take("user:1", path, minute - 1), Error);
    limits.take("user:2", path, 0);
  }
  limits.take("user:1", "/v1/sync", minute);
}
TEST_CASE_FIXTURE(Site, "HTTP submit, ranking, replay retry and cascade") {
  auto c = client();
  auto auth = headers();
  auto p = sudoku::generate_daily_puzzle(20261222, 0);
  sudoku::Game game;
  game.clues = game.values = p.clues;
  game.solution = p.solution;
  game.flags = sudoku::kDaily;
  for (int i = 0; i < 81; ++i)
    if (!p.clues[i]) REQUIRE(game.apply(sudoku::Action::kEnter, i, p.solution[i], game.last_event_ms + 500));
  Json data = {
      {"day", 20261222}, {"difficulty", 0}, {"finished_at", now.load()}, {"move_log", hex(sudoku::export_log(game))}};
  auto send = [&] { return c.Post("/v1/daily/submit", auth, data.dump(), "application/json"); };
  REQUIRE(c.Put("/v1/me/nickname", auth, R"({"nickname":"Player"})", "application/json")->status == 200);
  auto score = send();
  REQUIRE(score->status == 200);
  CHECK(Json::parse(score->body)["elapsed_ms"] == game.last_event_ms);
  data["move_log"] = "";
  CHECK(send()->body == score->body);
  auto board = c.Get("/v1/leaderboard?day=20261222&difficulty=0", auth);
  CHECK(Json::parse(board->body)["me"]["rank"] == 1);
  REQUIRE(c.Delete("/v1/me", auth)->status == 200);
  Database db(config.path.c_str());
  CHECK_FALSE(db.query("SELECT 1 FROM daily_scores").next());
}
