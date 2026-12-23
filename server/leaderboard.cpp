#include "routes.hpp"
namespace online {
namespace {
// A rating is a moving average, never a sum of wins. Only consume replayed, eligible results.
// The index keeps each lookup bounded even for players with years of history.
Json skill(Database& db, Number user) {
  auto scores = db.query(R"sql(
 SELECT difficulty,elapsed_ms,hints_used,mistakes FROM daily_scores
 WHERE user_id=? AND ranked
 ORDER BY finished_at DESC,day DESC,difficulty DESC LIMIT 10
 )sql",
                         user);
  constexpr std::array<Number, 6> targets = {5, 8, 12, 16, 22, 30};  // minutes
  Number total = 0, count = 0;
  while (scores.next()) {
    const auto level = scores.num();
    const auto target = targets.at(level) * minute;
    // Limit the speed bonus before deductions, so even a very fast solve pays for hints and errors.
    const auto pace = std::min<Number>(2399, 1200 + 270 * level - 600 * scores.num(1) / target);
    total += std::max<Number>(0, pace - 400 * scores.num(2) - 150 * scores.num(3));
    ++count;
  }
  if (!count) return nullptr;
  const auto rating = total / count;
  return {{"rating", rating}, {"division", rating / 100 + 1}, {"results", count}};
}
}  // namespace
Json leaderboard(Request& r) {
  Daily d(r);
  auto limit = r.data.contains("limit") ? number(r.data, "limit") : 50;
  require(limit >= 1 && limit <= 100);
  auto rows = r.db.query(R"sql(
 WITH scores AS (
 SELECT user_id,nickname,hints_used,elapsed_ms,finished_at,
 rank() OVER (ORDER BY hints_used,elapsed_ms) AS position,
 row_number() OVER (ORDER BY hints_used,elapsed_ms,finished_at,user_id) AS line
 FROM daily_scores JOIN users ON id=user_id
 WHERE day=? AND difficulty=? AND ranked AND NOT hidden AND nickname IS NOT NULL)
 SELECT user_id,nickname,hints_used,elapsed_ms,position,line FROM scores
 WHERE line<=? OR user_id=? ORDER BY line
 )sql",
                         d.day, d.level, limit, r.user);
  // Older clients get exactly the original response. Only the owner sees their points and sample size.
  const bool ranks = r.data.value("ranks", false);
  Json mine = nullptr;
  if (ranks && r.user && r.db.query("SELECT 1 FROM users WHERE id=? AND NOT hidden", r.user).next())
    mine = skill(r.db, r.user);
  Json entries = Json::array(), me = nullptr;
  while (rows.next()) {
    Json entry = {{"user_id", rows.num()},
                  {"nickname", rows.str(1)},
                  {"hints_used", rows.num(2)},
                  {"elapsed_ms", rows.num(3)},
                  {"rank", rows.num(4)}};
    if (ranks) {
      const auto rank = rows.num() == r.user ? mine : skill(r.db, rows.num());
      if (!rank.is_null()) entry["division"] = rank.at("division");
    }
    if (rows.num() == r.user) me = entry;
    if (rows.num(5) <= limit) entries.push_back(entry);
  }
  Json board = {{"entries", entries}, {"me", me}};
  if (ranks) board["my_skill"] = mine;
  return board;
}
namespace {
// Compare only for moderation. Keep the original spelling and the separate case-insensitive uniqueness key.
bool blocked(std::string key) {
  // Exempt only literal innocent spellings, never their digit or spaced variants.
  // Mask one interior letter so another blocked word in the same name is still checked.
  for (std::string_view safe : {"badminton", "supporter", "sushitime", "ashita"}) {
    for (auto pos = key.find(safe); pos != std::string::npos; pos = key.find(safe, pos + 1)) key[pos + 3] = '*';
  }
  std::string compact;
  for (char c : key) {
    if (c == ' ' || c == '-' || c == '_') continue;
    // Common digit substitutions in the words below. Leave unrelated digits alone.
    constexpr std::string_view digits = "013457";
    constexpr std::string_view letters = "oieast";
    auto i = digits.find(c);
    compact += i == std::string_view::npos ? c : letters[i];
  }
  for (auto word : {"admin", "moderator", "support", "fuck", "shit"})
    if (compact.find(word) != std::string::npos) return true;
  return false;
}
}  // namespace
Json nickname(Request& r) {
  r.signed_in();
  auto name = r.data.at("nickname").get<std::string>();
  require(name.size() >= 3 && name.size() <= 20 && name.front() != ' ' && name.back() != ' ');
  auto key = name;
  for (char& c : key) {
    if (c >= 'A' && c <= 'Z') c = char(c - 'A' + 'a');
    require((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == ' ' || c == '_' || c == '-');
  }
  require(!blocked(key), 400, "blocked nickname");
  auto current = r.db.query("SELECT nickname, nickname_changed_at FROM users WHERE id=?", r.user);
  require(current.next(), 401);
  if (current.str() != name) {
    require(current.num(1) <= r.now - day_ms, 429, "one change per day");
    require(!r.db.query("SELECT 1 FROM users WHERE nickname_key=? AND id<>?", key, r.user).next(), 409, "name taken");
    r.db.exec("UPDATE users SET nickname=?,nickname_key=?,nickname_changed_at=? WHERE id=?", name, key, r.now, r.user);
  }
  return {{"nickname", name}};
}
Json report(Request& r) {
  r.signed_in();
  auto target = number(r.data, "user_id");
  require(target != r.user);
  require(r.db.query("SELECT 1 FROM users WHERE id=? AND nickname IS NOT NULL", target).next(), 404, "unknown player");
  r.db.exec("INSERT OR IGNORE INTO nickname_reports VALUES(?,?,?)", r.user, target, r.now);
  r.db.exec("UPDATE users SET hidden=1 WHERE id=? AND (SELECT count(*) FROM nickname_reports WHERE reported_id=?)>=3",
            target, target);
  return {{"reported", true}};
}
}  // namespace online
