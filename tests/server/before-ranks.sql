-- Schema from server/database.cpp at e3dc75b. Keep frozen for the upgrade test.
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
