#include "routes.hpp"
namespace online {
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
  Json entries = Json::array(), me = nullptr;
  while (rows.next()) {
    Json entry = {{"user_id", rows.num()},
                  {"nickname", rows.str(1)},
                  {"hints_used", rows.num(2)},
                  {"elapsed_ms", rows.num(3)},
                  {"rank", rows.num(4)}};
    if (rows.num() == r.user) me = entry;
    if (rows.num(5) <= limit) entries.push_back(entry);
  }
  return {{"entries", entries}, {"me", me}};
}
Json nickname(Request& r) {
  r.signed_in();
  auto name = r.data.at("nickname").get<std::string>();
  require(name.size() >= 3 && name.size() <= 20 && name.front() != ' ' && name.back() != ' ');
  auto key = name;
  for (char& c : key) {
    if (c >= 'A' && c <= 'Z') c = char(c - 'A' + 'a');
    require((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == ' ' || c == '_' || c == '-');
  }
  auto compact = key;
  std::erase_if(compact, [](char c) { return c == ' ' || c == '-' || c == '_'; });
  for (auto word : {"admin", "moderator", "support", "fuck", "shit"})
    require(compact.find(word) == std::string::npos, 400, "blocked nickname");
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
