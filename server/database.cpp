#include "database.hpp"
#include <filesystem>
namespace online {
Database::Database(const char* path) {
  sqlite3* raw = nullptr;
  int rc = sqlite3_open(path, &raw);
  db.reset(raw);
  check(rc);
  check(sqlite3_busy_timeout(raw, 5000));
  auto mode = query("PRAGMA journal_mode=WAL");
  if (!mode.next() || mode.str() != "wal") throw std::runtime_error("WAL unavailable");
  mode.next();
  check(sqlite3_exec(raw, R"sql(
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(
 id INTEGER PRIMARY KEY AUTOINCREMENT, google_sub TEXT UNIQUE NOT NULL, nickname TEXT,
 nickname_key TEXT UNIQUE, nickname_changed_at INTEGER,
 hidden INTEGER NOT NULL DEFAULT 0, token_epoch INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS daily_puzzles(
 day INTEGER NOT NULL,difficulty INTEGER NOT NULL,generator_version INTEGER NOT NULL,
 clues BLOB NOT NULL,solution BLOB NOT NULL,PRIMARY KEY(day,difficulty));
CREATE TABLE IF NOT EXISTS daily_sessions(
 day INTEGER NOT NULL,difficulty INTEGER NOT NULL,user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
 started_at INTEGER NOT NULL,PRIMARY KEY(day,difficulty,user_id));
CREATE TABLE IF NOT EXISTS daily_scores(
 day INTEGER NOT NULL,difficulty INTEGER NOT NULL,user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
 hints_used INTEGER NOT NULL,elapsed_ms INTEGER NOT NULL,mistakes INTEGER NOT NULL,finished_at INTEGER NOT NULL,
 move_log BLOB NOT NULL,ranked INTEGER NOT NULL,PRIMARY KEY(day,difficulty,user_id));
CREATE INDEX IF NOT EXISTS daily_rank ON daily_scores(day,difficulty,hints_used,elapsed_ms,finished_at);
CREATE TABLE IF NOT EXISTS cloud_saves(
 user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,slot_key TEXT NOT NULL,revision INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,edited_at INTEGER NOT NULL,state_blob BLOB NOT NULL,PRIMARY KEY(user_id,slot_key));
CREATE TABLE IF NOT EXISTS nickname_reports(
 reporter_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
 reported_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
 created_at INTEGER NOT NULL,PRIMARY KEY(reporter_id,reported_id));
CREATE TABLE IF NOT EXISTS ranked_players(
 user_id INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE,points INTEGER NOT NULL,best INTEGER NOT NULL,
 wins INTEGER NOT NULL,losses INTEGER NOT NULL,streak INTEGER NOT NULL,updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ranked_board ON ranked_players(points DESC,updated_at);
CREATE TABLE IF NOT EXISTS ranked_games(
 id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
 difficulty INTEGER NOT NULL,clues BLOB NOT NULL,solution BLOB NOT NULL,started_at INTEGER NOT NULL,result TEXT,
 one_mistake INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS ranked_placements(
 user_id INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE,games_left INTEGER NOT NULL,losses INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS ranked_playing ON ranked_games(user_id) WHERE result IS NULL;
CREATE INDEX IF NOT EXISTS ranked_recent ON ranked_games(user_id,id DESC);
)sql",
                     nullptr, nullptr, nullptr));
  // Databases from version 1.2.0 don't have this column. Games from then keep their three mistakes.
  if (!query("SELECT 1 FROM pragma_table_info('ranked_games') WHERE name='one_mistake'").next())
    exec("ALTER TABLE ranked_games ADD COLUMN one_mistake INTEGER NOT NULL DEFAULT 0");
}
}  // namespace online
void online::Database::backup(const char* path) {
  if (std::filesystem::exists(path)) throw std::runtime_error("destination exists");
  auto copy = query("VACUUM INTO ?", std::string(path));
  copy.next();
  Database restored(path);
  auto test = restored.query("PRAGMA integrity_check");
  if (!test.next() || test.str() != "ok") throw std::runtime_error("backup failed");
}
