#pragma once
#include <algorithm>
#include <array>
#include <charconv>
#include <json.hpp>
#include <map>
#include <mutex>
#include <span>
#include "database.hpp"
#include "sudoku.hpp"
namespace online {
using Json = nlohmann::json;
constexpr Number minute = 60000, day_ms = 1440 * minute;
struct Error : std::runtime_error {
  int status;
  Error(int code, const char* message) : std::runtime_error(message), status(code) {}
};
inline void require(bool ok, int status = 400, const char* reason = "invalid request") {
  if (!ok) throw Error{status, reason};
}
inline Number decimal(std::string_view s) {
  Number n = 0;
  auto result = std::from_chars(s.data(), s.data() + s.size(), n);
  require(result.ec == std::errc() && result.ptr == s.data() + s.size() && n >= 0);
  return n;
}
inline Number number(const Json& j, const char* field) {
  const auto& n = j.at(field);
  require(n.is_number_integer() && n.get<Number>() >= 0);
  return n.get<Number>();
}
inline std::string hex(std::span<const uint8_t> bytes) {
  constexpr std::string_view digits = "0123456789abcdef";
  std::string out;
  out.reserve(2 * bytes.size());
  for (auto b : bytes) {
    out += digits[b >> 4];
    out += digits[b & 15];
  }
  return out;
}
inline Bytes decode(const std::string& s, size_t limit) {
  require(s.size() <= limit * 2, 413, "too large");
  require(s.size() % 2 == 0);
  Bytes b(s.size() / 2);
  for (size_t i = 0; i < b.size(); ++i) {
    const char* p = s.data() + 2 * i;
    auto r = std::from_chars(p, p + 2, b[i], 16);
    require(r.ec == std::errc() && r.ptr == p + 2);
  }
  return b;
}
struct Request {
  Database& db;
  Number now, user;
  Json data;
  int status = 200;
  // A new puzzle for a ranked game, made before the request's transaction starts.
  sudoku::Puzzle puzzle{};
  int puzzle_level = -1;
  Number signed_in() const {
    require(user > 0, 401, "sign in required");
    return user;
  }
};
struct Daily {
  Number day, level, start;
  explicit Daily(const Request& r);
};
// The caller owns the database lock on entry and on successful return.
class DailyCache {
  std::array<std::mutex, 6> makers;

 public:
  void prepare(Database& db, Number day, Number level, std::unique_lock<std::mutex>& guard);
};
Number tomorrow_utc(Number now);
// Plays a move log on a fresh game and returns the time it took. Throws if any move isn't allowed or it was too fast.
Number replay(sudoku::Game& game, const Bytes& log);
Json daily(Request& r);
Json submit(Request& r);
Json leaderboard(Request& r);
Json report(Request& r);
// Makes the next ranked puzzle if one is needed. The caller owns the database lock on entry and on return.
void prepare_ranked(Request& r, std::mutex& maker, std::unique_lock<std::mutex>& guard);
Json ranked_start(Request& r);
Json ranked_finish(Request& r);
Json ranked(Request& r);
Json nickname(Request& r);
Json saves(Request& r);
Json save(Request& r, const std::string& slot);
}  // namespace online
