// Ranked games. The server picks the puzzle, starts the clock, replays the moves and works out the points, so nothing
// the extension claims about its own score is ever used.
//
// Points: 100 per division, three divisions per rank, eight ranks. Division 1 is Bronze I and 24 is Legend III.
#include <optional>
#include <random>
#include "routes.hpp"
namespace online {
namespace {
struct Rank {
  int level;      // puzzles get harder with rank: Easy is 0, Insane is 5
  Number target;  // half of this earns the full speed bonus, twice this earns none
  Number loss;    // points
};
constexpr std::array<Rank, 8> ranks{{{0, 8 * minute, 5},      // Bronze
                                     {1, 10 * minute, 10},    // Silver
                                     {2, 14 * minute, 12},    // Gold
                                     {3, 18 * minute, 15},    // Emerald
                                     {4, 22 * minute, 18},    // Diamond
                                     {5, 30 * minute, 20},    // Master
                                     {5, 25 * minute, 22},    // Grandmaster
                                     {5, 20 * minute, 25}}};  // Legend
constexpr Number rank_size = 300, placement_games = 5, win_points = 15, speed_points = 15, bonus_points = 5;
// A new player can choose to start higher: 1 is Silver, 2 is Gold and 3 is Emerald, the highest rank a placement gives.
constexpr Number top_start = 3, placement_cap = (top_start + 1) * rank_size - 1;
constexpr Number placement_losses = 3, games_after_drop = 2;
// Diamond and above lose points after 30 days without a finished game, down to the top of Emerald III.
constexpr Number decay_from = (top_start + 1) * rank_size, decay_grace = 30, decay_points = 10;
// Works out a player's points now. What is stored are the points after their last game, so nothing has to run each day.
// `now` is a parameter of the query, such as "?1".
std::string points_at(const std::string& now) {
  const auto text = [](Number n) { return std::to_string(n); };
  const auto days = "max(0,(" + now + "-updated_at)/" + text(day_ms) + "-" + text(decay_grace) + ")";
  return "CASE WHEN points<" + text(decay_from) + " THEN points ELSE max(" + text(decay_from - 1) + ",points-" +
         text(decay_points) + "*" + days + ") END";
}

size_t rank_of(Number points) { return size_t(std::min<Number>(points / rank_size, ranks.size() - 1)); }

// Under way for a player who chose where to start. It decides their rank, so they aren't on the leaderboard yet.
struct Placement {
  Number games_left, losses;
};
struct Player {
  Number points = 0, best = 0, wins = 0, losses = 0, streak = 0;
  std::optional<Placement> placement{};
  Number decayed = 0, updated = 0;  // points lost by not playing, already taken off; and when the last game ended
  Number placements_left() const {
    return placement ? placement->games_left : std::max<Number>(0, placement_games - wins - losses);
  }
};
bool is_new(Database& db, Number user) {
  return !db.query("SELECT 1 FROM ranked_players WHERE user_id=?", user).next();
}
Player player(Database& db, Number user, Number now) {
  const auto sql =
      "SELECT " + points_at("?1") + ",best,wins,losses,streak,points,updated_at FROM ranked_players WHERE user_id=?2";
  auto row = db.query(sql.c_str(), now, user);
  if (!row.next()) return {};
  Player p{row.num(), row.num(1), row.num(2), row.num(3), row.num(4)};
  p.decayed = row.num(5) - p.points;
  p.updated = row.num(6);
  auto placing = db.query("SELECT games_left,losses FROM ranked_placements WHERE user_id=?", user);
  if (placing.next()) p.placement = Placement{placing.num(), placing.num(1)};
  return p;
}
Json describe(const Player& p, bool can_choose = false) {
  const auto& rank = ranks.at(rank_of(p.points));
  Json placement = nullptr;
  if (p.placement) placement = {{"games_left", p.placement->games_left}, {"losses", p.placement->losses}};
  Json decay = nullptr;  // for players who can lose points, or have lost some, by not playing
  if (p.points + p.decayed >= decay_from)
    decay = {{"starts_at", p.updated + (decay_grace + 1) * day_ms}, {"lost", p.decayed}};
  return {{"can_choose", can_choose}, {"decay", decay},           {"placement", placement},
          {"points", p.points},       {"best", p.best},           {"wins", p.wins},
          {"losses", p.losses},       {"streak", p.streak},       {"placements_left", p.placements_left()},
          {"difficulty", rank.level}, {"target_ms", rank.target}, {"loss", p.placements_left() ? 0 : rank.loss}};
}

// A loss stops at the bottom of a rank. Only losing again from there drops to the rank below.
Number after_loss(Number points) {
  const auto rank = rank_of(points);
  const Number floor = Number(rank) * rank_size, loss = ranks.at(rank).loss;
  return points == floor ? std::max<Number>(0, points - loss) : std::max(floor, points - loss);
}
// A placement's third loss, and every loss after it, drops to the start of the rank below. Two games follow the third.
void after_placement_game(Player& p, Placement& run, bool won) {
  --run.games_left;
  if (won) {
    p.points = std::min(p.points, placement_cap);
  } else if (++run.losses >= placement_losses) {
    if (run.losses == placement_losses) run.games_left = games_after_drop;
    p.points = std::max<Number>(0, Number(rank_of(p.points)) - 1) * rank_size;
  }
}

struct Outcome {
  bool won;
  const char* reason;  // solved, mistakes, gave up, or out of time
  Number elapsed, mistakes;
};
// Closes a game and updates the player. The reply is kept, so asking again gives the same answer.
Json close(Database& db, Number user, Number game, Number level, const Outcome& o, Number now) {
  auto p = player(db, user, now);
  const Number before = p.points;
  const bool placing = p.placements_left() > 0;
  Json result = {{"game_id", game},
                 {"difficulty", level},
                 {"won", o.won},
                 {"reason", o.reason},
                 {"elapsed_ms", o.elapsed},
                 {"mistakes", o.mistakes},
                 {"before", before},
                 {"finished_at", now},
                 {"doubled", o.won && placing},
                 {"placement", p.placement.has_value()}};
  if (o.won) {
    const auto target = ranks.at(rank_of(before)).target;
    const auto speed = std::clamp<Number>(speed_points * 2 * (2 * target - o.elapsed) / (3 * target), 0, speed_points);
    const auto clean = o.mistakes ? 0 : bonus_points;
    const auto streak = ++p.streak >= 3 ? bonus_points : 0;
    p.points += (win_points + speed + clean + streak) * (placing ? 2 : 1);
    ++p.wins;
    result.update({{"win", win_points}, {"speed", speed}, {"clean", clean}, {"streak", streak}});
  } else {
    if (!placing) p.points = after_loss(before);
    p.streak = 0;
    ++p.losses;
  }
  if (p.placement) {
    after_placement_game(p, *p.placement, o.won);
    if (p.placement->games_left) {
      db.exec("UPDATE ranked_placements SET games_left=?,losses=? WHERE user_id=?", p.placement->games_left,
              p.placement->losses, user);
    } else {
      db.exec("DELETE FROM ranked_placements WHERE user_id=?", user);
      p.placement.reset();
    }
  }
  if (!p.placement) p.best = std::max(p.best, p.points);  // a rank only counts once it has been earned
  db.exec("INSERT OR REPLACE INTO ranked_players VALUES(?,?,?,?,?,?,?)", user, p.points, p.best, p.wins, p.losses,
          p.streak, now);
  result["change"] = p.points - before;
  p.decayed = 0;
  p.updated = now;
  result["player"] = describe(p);
  // The board is no longer needed once the game is over.
  db.exec("UPDATE ranked_games SET result=?,clues=X'',solution=X'' WHERE id=?", result.dump(), game);
  return result;
}

// A game not finished within a day counts as a loss.
void close_abandoned(Request& r) {
  auto row = r.db.query("SELECT id,difficulty,started_at FROM ranked_games WHERE user_id=? AND result IS NULL", r.user);
  if (!row.next() || r.now - row.num(2) <= day_ms) return;
  const Number game = row.num(), level = row.num(1);
  close(r.db, r.user, game, level, {false, "out of time", day_ms, 0}, r.now);
}
Json active(const Request& r) {
  auto row = r.db.query(
      "SELECT id,difficulty,clues,solution,started_at,one_mistake FROM ranked_games WHERE user_id=? AND result IS NULL",
      r.user);
  if (!row.next()) return nullptr;
  return {{"game_id", row.num()},     {"difficulty", row.num(1)},
          {"clues", row.bytes(2)},    {"solution", row.bytes(3)},
          {"started_at", row.num(4)}, {"one_mistake", row.num(5) != 0},
          {"server_time", r.now},     {"player", describe(player(r.db, r.user, r.now))}};
}
// Where the player asks to start. Ignored unless they are new.
Number chosen_start(const Request& r) {
  const auto start = r.data.contains("level") ? number(r.data, "level") : 0;
  require(start <= top_start);
  return is_new(r.db, r.user) ? start : 0;
}
int next_level(const Request& r) {
  const auto start = chosen_start(r);
  return ranks.at(start ? size_t(start) : rank_of(player(r.db, r.user, r.now).points)).level;
}
}  // namespace

void prepare_ranked(Request& r, std::mutex& maker, std::unique_lock<std::mutex>& guard) {
  r.signed_in();
  {
    Transaction tx(r.db);
    close_abandoned(r);
    tx.commit();
  }
  if (!active(r).is_null()) return;
  // Making a puzzle can take seconds. Don't keep other players waiting, and make only one at a time.
  guard.unlock();
  std::lock_guard one(maker);
  guard.lock();
  // The same player may have asked twice, and the first request may have started the game while this one waited.
  if (!active(r).is_null()) return;
  const int level = next_level(r);
  guard.unlock();
  std::random_device random;
  const uint64_t seed = uint64_t(random()) << 32 | random();
  r.puzzle = sudoku::generate(seed, level, -1, sudoku::kMaxAttempts);
  r.puzzle_level = level;
  guard.lock();
}

// Returns the game under way, if any, so closing the tab never gets a player out of a hard puzzle.
Json ranked_start(Request& r) {
  r.signed_in();
  auto current = active(r);
  if (!current.is_null()) return current;
  // Missing, or made for a rank the player has since left.
  require(r.puzzle_level == next_level(r), 503, "try again");
  if (const auto start = chosen_start(r)) {
    r.db.exec("INSERT INTO ranked_players VALUES(?,?,0,0,0,0,?)", r.user, start * rank_size, r.now);
    r.db.exec("INSERT INTO ranked_placements VALUES(?,?,0)", r.user, placement_games);
  }
  const auto& p = r.puzzle;
  // Version 1.2.0 doesn't ask for the one-mistake rule, and its games allow three.
  const Number one_mistake = r.data.value("one_mistake", false);
  r.db.exec("INSERT INTO ranked_games(user_id,difficulty,clues,solution,started_at,one_mistake) VALUES(?,?,?,?,?,?)",
            r.user, r.puzzle_level, Bytes(p.clues.begin(), p.clues.end()), Bytes(p.solution.begin(), p.solution.end()),
            r.now, one_mistake);
  return active(r);
}

Json ranked_finish(Request& r) {
  r.signed_in();
  const auto id = number(r.data, "game_id");
  auto row = r.db.query(
      "SELECT difficulty,clues,solution,started_at,result,one_mistake FROM ranked_games WHERE id=? AND user_id=?", id,
      r.user);
  require(row.next(), 404, "unknown game");
  if (!row.str(4).empty()) return Json::parse(row.str(4));
  const Number level = row.num(), start = row.num(3), waited = std::max<Number>(0, r.now - start);
  if (waited > day_ms) return close(r.db, r.user, id, level, {false, "out of time", day_ms, 0}, r.now);
  if (r.data.value("give_up", false)) return close(r.db, r.user, id, level, {false, "gave up", waited, 0}, r.now);

  sudoku::Game game;
  game.flags = sudoku::kDaily;  // to the engine, the same as a daily: the clock never stops and moves are logged
  if (row.num(5)) game.flags |= sudoku::kOneMistake;
  const auto clues = row.bytes(1), solution = row.bytes(2);
  require(clues.size() == 81 && solution.size() == 81, 500, "invalid puzzle");
  std::copy(clues.begin(), clues.end(), game.clues.begin());
  std::copy(solution.begin(), solution.end(), game.solution.begin());
  game.values = game.clues;
  const auto played = replay(game, decode(r.data.at("move_log").get<std::string>(), 6 * sudoku::kMaxLog));
  require(game.hints == sudoku::kStartHints && !(game.flags & sudoku::kUnlimited), 400, "not allowed in ranked");
  require(game.status == sudoku::Status::kWon || game.status == sudoku::Status::kFailed, 400, "not finished");
  require(played <= waited + 2 * minute, 400, "impossible time");
  // The server's clock decides. A minute's delay on the way here is forgiven, but no more.
  const auto finish = number(r.data, "finished_at");
  const bool prompt = finish <= r.now && r.now - finish <= minute;
  const auto elapsed = prompt ? std::max(played, finish - start) : waited;
  const bool won = game.status == sudoku::Status::kWon;
  return close(r.db, r.user, id, level, {won, won ? "solved" : "mistakes", elapsed, game.mistakes}, r.now);
}

// The main leaderboard, with the player's own standing and latest games when signed in.
Json ranked(Request& r) {
  const auto limit = r.data.contains("limit") ? number(r.data, "limit") : 50;
  require(limit >= 1 && limit <= 100);
  Json reply = {{"entries", Json::array()}, {"me", nullptr}};
  if (r.user) {
    close_abandoned(r);
    const bool playing = !active(r).is_null();
    reply["player"] = describe(player(r.db, r.user, r.now), !playing && is_new(r.db, r.user));
    reply["playing"] = playing;
    Json recent = Json::array();
    auto games = r.db.query(
        "SELECT result FROM ranked_games WHERE user_id=? AND result IS NOT NULL ORDER BY id DESC LIMIT 10", r.user);
    while (games.next()) {
      const auto g = Json::parse(games.str());
      Json entry;
      for (auto field : {"difficulty", "won", "reason", "elapsed_ms", "mistakes", "change", "finished_at"})
        entry[field] = g.at(field);
      recent.push_back(entry);
    }
    reply["recent"] = recent;
  }
  const auto sql =
      "WITH players AS (SELECT user_id," + points_at("?1") + " AS points,wins,updated_at FROM ranked_players)," + R"sql(
 board AS (
 SELECT user_id,nickname,points,wins,rank() OVER (ORDER BY points DESC) AS position,
 row_number() OVER (ORDER BY points DESC,updated_at,user_id) AS line
 FROM players JOIN users ON id=user_id WHERE NOT hidden AND nickname IS NOT NULL
 AND user_id NOT IN (SELECT user_id FROM ranked_placements))
 SELECT user_id,nickname,points,wins,position,line FROM board WHERE line<=?2 OR user_id=?3 ORDER BY line
 )sql";
  auto rows = r.db.query(sql.c_str(), r.now, limit, r.user);
  while (rows.next()) {
    Json entry = {{"user_id", rows.num()},
                  {"nickname", rows.str(1)},
                  {"points", rows.num(2)},
                  {"wins", rows.num(3)},
                  {"rank", rows.num(4)}};
    if (rows.num() == r.user) reply["me"] = entry;
    if (rows.num(5) <= limit) reply["entries"].push_back(entry);
  }
  return reply;
}
}  // namespace online
