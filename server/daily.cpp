#include <chrono>
#include "routes.hpp"
#include "sudoku.hpp"
namespace online {
Daily::Daily(const Request& r) : day(number(r.data, "day")), level(number(r.data, "difficulty")), start(0) {
  using namespace std::chrono;
  require(day <= 99991231 && sudoku::is_date(day) && level < 6);
  sys_days date = year(int(day / 10000)) / unsigned(day / 100 % 100) / unsigned(day % 100);
  start = duration_cast<milliseconds>(date.time_since_epoch()).count();
  require(start <= r.now);
}
Number tomorrow_utc(Number now) {
  using namespace std::chrono;
  const year_month_day date(floor<days>(sys_time<milliseconds>(milliseconds(now))) + days(1));
  return int(date.year()) * 10000 + unsigned(date.month()) * 100 + unsigned(date.day());
}

void DailyCache::prepare(Database& db, Number day, Number level, std::unique_lock<std::mutex>& guard) {
  require(level >= 0 && level < 6 && day >= 0 && day <= 99991231 && sudoku::is_date(day));
  const auto cached = [&] {
    return db.query("SELECT 1 FROM daily_puzzles WHERE day=? AND difficulty=?", day, level).next();
  };
  if (cached()) return;
  // Never wait for another maker or run the engine while owning the database lock.
  guard.unlock();
  std::lock_guard maker(makers[level]);
  guard.lock();
  if (cached()) return;
  guard.unlock();
  auto p = sudoku::generate_daily_puzzle(day, level);
  guard.lock();
  // A second process using this database may have finished first.
  db.exec("INSERT INTO daily_puzzles VALUES(?,?,?,?,?) ON CONFLICT(day,difficulty) DO NOTHING", day, level,
          sudoku::kGeneratorVersion, Bytes(p.clues.begin(), p.clues.end()),
          Bytes(p.solution.begin(), p.solution.end()));
}

static sudoku::Game puzzle(Database& db, const Daily& d) {
  sudoku::Game game;
  game.flags = sudoku::kDaily;
  game.day = d.day;
  game.difficulty = d.level;
  auto cached = db.query("SELECT generator_version,clues,solution FROM daily_puzzles WHERE day=? AND difficulty=?",
                         d.day, d.level);
  require(cached.next(), 500, "missing puzzle");
  game.generator_version = cached.num();
  auto clues = cached.bytes(1), solution = cached.bytes(2);
  require(clues.size() == 81 && solution.size() == 81, 500, "invalid puzzle");
  std::copy(clues.begin(), clues.end(), game.clues.begin());
  std::copy(solution.begin(), solution.end(), game.solution.begin());
  game.values = game.clues;
  return game;
}
Json daily(Request& r) {
  Daily d(r);
  auto g = puzzle(r.db, d);
  if (r.user) r.db.exec("INSERT OR IGNORE INTO daily_sessions VALUES(?,?,?,?)", d.day, d.level, r.user, r.now);
  return {{"day", d.day},
          {"difficulty", d.level},
          {"generator_version", g.generator_version},
          {"server_time", r.now},
          {"clues", g.clues}};
}

// Compare the engine's own encoding after each action. This also checks the
// sentinel cell for undo/continue and the exact cell and digit for a hint.
Number replay(sudoku::Game& game, const Bytes& log) {
  using enum sudoku::Action;
  require(!log.empty() && log.size() % 6 == 0);
  Number total = 0, placed = 0;
  for (size_t i = 0; i < log.size(); i += 6) {
    for (int j = 0; j < 4; j++) total += Number(log[i + j]) << (8 * j);
    int cell = log[i + 4], value = log[i + 5];
    sudoku::Action action = kErase;
    if (value == 0) action = kErase;
    else if (value <= 9) {
      action = kEnter;
      ++placed;
    } else if (value >= 0x11 && value <= 0x19) action = kNote;
    else if (value >= 0x21 && value <= 0x29) {
      action = kHint;
      ++placed;
    } else if (value == 0x40) action = kUndo;
    else if (value == 0x41) action = kKeepPlaying;
    else throw Error{400, "unknown move"};
    require(game.apply(action, cell, value & 15, total));
    require(game.log.back().cell == cell && game.log.back().value == value);
  }
  // Only a win can be too good to be true. A quick loss is still a loss.
  require(game.status != sudoku::Status::kWon || total >= 400 * placed, 400, "too fast");
  return total;
}
Json submit(Request& r) {
  r.signed_in();
  Daily d(r);
  auto result = [&]() {
    auto row = r.db.query(
        "SELECT hints_used,elapsed_ms,mistakes,finished_at,ranked FROM daily_scores WHERE day=? AND difficulty=? AND "
        "user_id=?",
        d.day, d.level, r.user);
    if (!row.next()) return Json(nullptr);
    return Json{{"hints_used", row.num()},
                {"elapsed_ms", row.num(1)},
                {"mistakes", row.num(2)},
                {"finished_at", row.num(3)},
                {"ranked", row.num(4) != 0}};
  };
  auto previous = result();
  if (!previous.is_null()) return previous;
  auto finish = number(r.data, "finished_at");
  require(finish >= d.start && finish < d.start + 36 * 60 * minute && finish <= r.now + 2 * minute &&
              r.now - finish <= 7 * day_ms,
          400, "outside finish window");
  auto log = decode(r.data.at("move_log").get<std::string>(), 6 * sudoku::kMaxLog);
  auto game = puzzle(r.db, d);
  auto elapsed = replay(game, log);
  require(game.status == sudoku::Status::kWon && game.values == game.solution);
  require(elapsed <= finish - d.start + 2 * minute);
  auto session = r.db.query("SELECT started_at FROM daily_sessions WHERE day=? AND difficulty=? AND user_id=?", d.day,
                            d.level, r.user);
  if (session.next()) elapsed = std::max(elapsed, finish - session.num());
  bool ranked = !(game.flags & sudoku::kUnlimited);
  r.db.exec("INSERT INTO daily_scores VALUES(?,?,?,?,?,?,?,?,?)", d.day, d.level, r.user,
            sudoku::kStartHints - game.hints, elapsed, game.mistakes, finish, log, ranked);
  return result();
}
}  // namespace online
