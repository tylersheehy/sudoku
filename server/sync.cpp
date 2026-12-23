#include "routes.hpp"
#include "sudoku.hpp"
namespace online {
static Json slot_data(const Query& q) {
  auto bytes = q.bytes(3);
  return {{"revision", q.num(1)},
          {"edited_at", q.num(2)},
          {"state_blob", q.str() == "progress" ? std::string(bytes.begin(), bytes.end()) : hex(bytes)}};
}
Json saves(Request& r) {
  auto rows =
      r.db.query("SELECT slot_key,revision,edited_at,state_blob FROM cloud_saves WHERE user_id=?", r.signed_in());
  Json slots = Json::object();
  while (rows.next()) slots[rows.str()] = slot_data(rows);
  return {{"slots", slots}, {"server_time", r.now}};
}
Json save(Request& r, const std::string& slot) {
  r.signed_in();
  auto base = number(r.data, "base_revision"), edited = std::min(r.now, number(r.data, "edited_at"));
  auto input = r.data.at("state_blob").get<std::string>();
  Bytes blob;
  if (slot == "progress") {
    require(input.size() <= 65536, 413, "too large");
    require(Json::accept(input));
    blob.assign(input.begin(), input.end());
  } else {
    bool daily_slot = slot.size() == 7 && slot.starts_with("daily-") && slot.back() >= '0' && slot.back() <= '5';
    require(slot == "game" || daily_slot);
    blob = decode(input, sudoku::kMaxState);
    sudoku::Game game;
    require(sudoku::import_game(blob, game) == sudoku::ImportError::kNone);
    require(bool(game.flags & sudoku::kDaily) == daily_slot && (!daily_slot || game.difficulty == slot.back() - '0'));
  }
  // The request owns a BEGIN IMMEDIATE transaction through the read and write.
  auto q = r.db.query("SELECT slot_key,revision,edited_at,state_blob FROM cloud_saves WHERE user_id=? AND slot_key=?",
                      r.user, slot);
  bool exists = q.next();
  if (base != (exists ? q.num(1) : 0)) {
    r.status = 409;
    if (exists) return slot_data(q);
    return {{"revision", 0}, {"edited_at", 0}, {"state_blob", nullptr}};
  }
  r.db.exec("INSERT OR REPLACE INTO cloud_saves VALUES(?,?,?,?,?,?)", r.user, slot, base + 1, r.now, edited, blob);
  return {{"revision", base + 1}, {"edited_at", edited}};
}
}  // namespace online
