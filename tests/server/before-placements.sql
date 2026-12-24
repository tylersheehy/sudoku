-- The ranked tables of version 1.2.0, from server/database.cpp at 465d959. Keep frozen for the upgrade test.
CREATE TABLE IF NOT EXISTS ranked_players(
 user_id INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE,points INTEGER NOT NULL,best INTEGER NOT NULL,
 wins INTEGER NOT NULL,losses INTEGER NOT NULL,streak INTEGER NOT NULL,updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ranked_board ON ranked_players(points DESC,updated_at);
CREATE TABLE IF NOT EXISTS ranked_games(
 id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
 difficulty INTEGER NOT NULL,clues BLOB NOT NULL,solution BLOB NOT NULL,started_at INTEGER NOT NULL,result TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS ranked_playing ON ranked_games(user_id) WHERE result IS NULL;
CREATE INDEX IF NOT EXISTS ranked_recent ON ranked_games(user_id,id DESC);
