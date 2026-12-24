#include "http.hpp"
#include <httplib.h>
#include <algorithm>
#include <condition_variable>
#include <iostream>
#include <mutex>
#include <ranges>
#include <thread>
#ifndef _WIN32
#include <arpa/inet.h>
#endif
namespace online {
using Incoming = httplib::Request;
using Reply = httplib::Response;
// Keep httplib's proxy rewriting disabled. We need the actual socket peer.
static std::string numeric_ip(const std::string& text) {
  if (text.empty() || text.size() >= INET6_ADDRSTRLEN || text.find('\0') != std::string::npos) return {};
  std::array<unsigned char, 16> bytes{};
  std::array<char, INET6_ADDRSTRLEN> formatted{};
  for (int family : {AF_INET, AF_INET6}) {
    if (inet_pton(family, text.c_str(), bytes.data()) == 1 &&
        inet_ntop(family, bytes.data(), formatted.data(), formatted.size()))
      return formatted.data();
  }
  return {};
}
static std::string client_ip(const Incoming& input, const std::string& proxy) {
  if (proxy.empty() || numeric_ip(input.remote_addr) != proxy || input.get_header_value_count("X-Forwarded-For") != 1)
    return input.remote_addr;
  // The one trusted hop must overwrite this header or append its observed peer.
  auto chain = input.get_header_value("X-Forwarded-For");
  auto comma = chain.rfind(',');
  size_t start = chain.find_first_not_of(" \t", comma == std::string::npos ? 0 : comma + 1);
  if (start == std::string::npos) return input.remote_addr;
  auto client = numeric_ip(chain.substr(start, chain.find_last_not_of(" \t") - start + 1));
  return client.empty() ? input.remote_addr : client;
}
static Json parse(const Incoming& input) {
  if (input.method == "GET") {
    Json data = Json::object();
    for (auto name : {"day", "difficulty", "limit"})
      if (input.has_param(name)) data[name] = decimal(input.get_param_value(name));
    return data;
  }
  if (input.body.empty()) return Json::object();
  // All envelopes are flat. Bound recursion before parsing attacker-controlled data.
  auto data = Json::parse(input.body, [](int depth, Json::parse_event_t, Json&) {
    require(depth <= 2);
    return true;
  });
  require(data.is_object());
  return data;
}
static Json dispatch(Request& r, const Incoming& input) {
  auto& path = input.path;
  if (path == "/v1/daily") return daily(r);
  if (path == "/v1/daily/submit") return submit(r);
  if (path == "/v1/leaderboard") return leaderboard(r);
  if (path == "/v1/leaderboard/report") return report(r);
  if (path == "/v1/ranked") return ranked(r);
  if (path == "/v1/ranked/start") return ranked_start(r);
  if (path == "/v1/ranked/finish") return ranked_finish(r);
  if (path == "/v1/me/nickname") return nickname(r);
  if (path == "/v1/me") {
    r.db.exec("DELETE FROM users WHERE id=?", r.signed_in());
    return {{"deleted", true}};
  }
  if (path == "/v1/sync") return saves(r);
  return save(r, path.substr(9));
}
struct Service {
  Config config;
  Database db;
  Limits limits;
  std::mutex lock;
  DailyCache cache;
  std::mutex ranked_maker;
  // Destroy the worker first so all resources it uses remain alive until it joins.
  std::jthread worker;
  void prepare_days(const std::stop_token& stop) {
    Number prepared = 0;
    std::condition_variable_any timer;
    while (!stop.stop_requested()) {
      try {
        auto day = tomorrow_utc(config.clock());
        if (day != prepared) {
          for (int level = 0; level < 6; level++) {
            if (stop.stop_requested()) return;
            std::unique_lock guard(lock);
            cache.prepare(db, day, level, guard);
          }
          prepared = day;
        }
      } catch (const std::exception&) { std::cerr << "Daily preparation failed. Retrying in one minute.\n"; }
      std::unique_lock guard(lock);
      timer.wait_for(guard, stop, std::chrono::minutes(1), [] { return false; });
    }
  }
  explicit Service(const Config& c) : config(c), db(c.path.c_str()) {
    if (!config.trusted_proxy.empty()) {
      config.trusted_proxy = numeric_ip(config.trusted_proxy);
      require(!config.trusted_proxy.empty(), 400, "SUDOKU_TRUSTED_PROXY must be a single IP address.");
    }
    if (config.prepare_tomorrow) worker = std::jthread([this](const std::stop_token& stop) { prepare_days(stop); });
  }
  Json handle(const Incoming& input, Reply& reply) {
    std::unique_lock guard(lock);
    auto now = config.clock();
    auto& path = input.path;
    limits.take("ip:" + client_ip(input, config.trusted_proxy), path, now);
    if (path == "/health") {
      db.exec("SELECT 1 FROM users LIMIT 1");
      return {{"ok", true}};
    }
    if (path == "/v1/auth/google" || path == "/v1/auth/apple") {
      const bool apple = path == "/v1/auth/apple";  // Sign in with Apple, from the iPhone app
      if (apple) require(config.apple != nullptr, 503, "Apple sign-in unavailable");
      else require(config.verifier != nullptr, 503, "Google sign-in unavailable");
      auto data = parse(input);
      auto proof = data.at("token").get<std::string>();  // from Google or Apple
      auto nonce = apple ? data.at("nonce").get<std::string>() : std::string();
      // Google or Apple can take seconds to answer. Don't keep other players waiting meanwhile.
      guard.unlock();
      auto identity = apple ? config.apple->verify(proof, nonce) : config.verifier->verify(proof);
      guard.lock();
      now = config.clock();
      Transaction tx(db);
      auto account = login(db, config, identity, now);
      auto s = account.session;
      limits.take("user:" + std::to_string(s.user), path, now);
      auto token = issue(config, s, now);
      tx.commit();
      return {{"user_id", s.user}, {"nickname", account.nickname}, {"token", token}};
    }
    Session s;
    if (input.has_header("Authorization")) s = authorize(db, config, input.get_header_value("Authorization"), now);
    if (s.user) limits.take("user:" + std::to_string(s.user), path, now);
    Request r{db, now, s.user, parse(input)};
    if (path == "/v1/daily" || path == "/v1/daily/submit") {
      if (path == "/v1/daily/submit") r.signed_in();
      Daily d(r);
      cache.prepare(db, d.day, d.level, guard);
    }
    if (path == "/v1/ranked/start") {
      prepare_ranked(r, ranked_maker, guard);
      r.now = config.clock();  // the player's time starts now, not before the puzzle was made
    }
    Transaction tx(db);
    // A player can sign out or delete the account while generation runs.
    if (s.user)
      require(db.query("SELECT 1 FROM users WHERE id=? AND token_epoch=?", s.user, s.epoch).next(), 401,
              "invalid token");
    auto result = dispatch(r, input);
    tx.commit();
    if (s.user && path != "/v1/me" && now - s.issued >= 7 * day_ms)
      reply.set_header("X-Session-Token", issue(config, s, now));
    reply.status = r.status;
    return result;
  }
};
static std::vector<std::string> allowed_origins(const Config& config) {
  if (!config.origins.empty()) return config.origins;
  std::vector<std::string> list;
  for (const auto part : std::views::split(config.origin, ',')) {
    std::string item(part.begin(), part.end());
    const auto first = item.find_first_not_of(" \t");
    if (first == std::string::npos) continue;
    list.push_back(item.substr(first, item.find_last_not_of(" \t") - first + 1));
  }
  return list;
}
void routes(httplib::Server& server, const Config& config) {
  auto service = std::make_shared<Service>(config);
  server.set_payload_max_length(400 * 1024);
  server.set_pre_routing_handler([origins = allowed_origins(config)](const Incoming& req, Reply& res) {
    using Result = httplib::Server::HandlerResponse;
    res.set_header("Cache-Control", "no-store");
    res.set_header("Vary", "Origin");
    if (req.has_header("Origin")) {
      const auto requested = req.get_header_value("Origin");
      const bool allowed = req.get_header_value_count("Origin") == 1 &&
                           std::find(origins.begin(), origins.end(), requested) != origins.end();
      if (!allowed) {
        res.status = 403;
        return Result::Handled;
      }
      res.set_header("Access-Control-Allow-Origin", requested);
      res.set_header("Access-Control-Allow-Headers", "Authorization, Content-Type");
      res.set_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
      res.set_header("Access-Control-Expose-Headers", "X-Session-Token");
    }
    if (req.method == "OPTIONS") {
      res.status = 204;
      return Result::Handled;
    }
    return Result::Unhandled;
  });
  auto run = [service](const Incoming& req, Reply& res) {
    try {
      res.set_content(service->handle(req, res).dump(), "application/json");
    } catch (const Error& e) {
      res.status = e.status;
      res.set_content(Json{{"error", e.what()}}.dump(), "application/json");
    } catch (const Json::exception&) { res.status = 400; } catch (...) {
      res.status = 500;
    }
  };
  for (auto path : {"/health", "/v1/daily", "/v1/leaderboard", "/v1/ranked", "/v1/sync"}) server.Get(path, run);
  for (auto path : {"/v1/auth/google", "/v1/auth/apple", "/v1/daily/submit", "/v1/leaderboard/report",
                    "/v1/ranked/start", "/v1/ranked/finish"})
    server.Post(path, run);
  server.Put("/v1/me/nickname", run);
  server.Put("/v1/sync/[^/]+", run);
  server.Delete("/v1/me", run);
}
bool listen(const Config& config, const std::string& host, int port) {
  httplib::Server server;
  routes(server, config);
  return server.listen(host, port);
}
}  // namespace online
