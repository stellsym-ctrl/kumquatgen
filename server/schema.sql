-- The Kumquat Generation: leaderboard and The Void (D56).
CREATE TABLE IF NOT EXISTS runs (
  day   TEXT    NOT NULL,          -- the daily island, YYYY-MM-DD (UTC)
  who   TEXT    NOT NULL,          -- hash of the player's address and the day
  score INTEGER NOT NULL,          -- camaraderie, as the server's replay scored it
  ended TEXT    NOT NULL,          -- 'lasted', 'starvation', 'death' or 'killed'
  days  INTEGER NOT NULL,
  PRIMARY KEY (day, who)
);
CREATE INDEX IF NOT EXISTS runs_by_score ON runs (day, score);

CREATE TABLE IF NOT EXISTS void (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  code   TEXT    NOT NULL UNIQUE,  -- a Traveller code (voidpool.ts), already validated
  origin TEXT    NOT NULL,
  at     INTEGER NOT NULL,         -- ms since epoch
  taken  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS void_open ON void (taken);
