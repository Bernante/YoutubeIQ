-- Every 15 minutes the public view counts of my newest videos (your-channel ticket 07). Kept 30 days.
CREATE TABLE live_checks (
  channel_id  TEXT NOT NULL REFERENCES channels (id) ON DELETE CASCADE,
  taken_at    TEXT NOT NULL,
  previous_at TEXT,                 -- the check `gained` counts from; NULL for the first
  day         TEXT NOT NULL,        -- Pacific day, for the daily unit limit
  units       INTEGER NOT NULL,
  counts      TEXT NOT NULL,        -- JSON: video ID to its views, also of videos missing from this one answer
  gained      TEXT NOT NULL,        -- JSON: video ID to views since the check before, only where it changed
  found       TEXT NOT NULL,        -- JSON: video ID to publish time, for videos counted for the first time
  subscribers BIGINT,               -- NULL when hidden, or not asked in this check
  subscribers_asked INTEGER NOT NULL, -- 0/1
  PRIMARY KEY (channel_id, taken_at),
  UNIQUE (channel_id, previous_at)  -- two checks at once: only one may count from the same check
);
