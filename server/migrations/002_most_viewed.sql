-- Most Viewed (ticket 07). Chart videos stay out of `videos`, so they never reach Outliers, Competitors or the alerts.
-- Only the two latest view checks are kept (enough for views per hour): hourly history of ~600 videos would fill the
-- free database.
CREATE TABLE chart_videos (
  id            TEXT PRIMARY KEY,
  channel_id    TEXT NOT NULL,
  channel_title TEXT NOT NULL,
  title         TEXT NOT NULL,
  published_at  TEXT NOT NULL,
  duration_sec  INTEGER NOT NULL,
  tags          TEXT NOT NULL,      -- JSON array
  thumbnail     TEXT,
  ad_tagged     INTEGER NOT NULL,   -- 0/1
  views         BIGINT NOT NULL,
  likes         BIGINT,             -- NULL when hidden
  comments      BIGINT,             -- NULL when turned off
  taken_at      TEXT NOT NULL,
  prev_views    BIGINT,             -- the check before; NULL on the first
  prev_taken_at TEXT
);
CREATE TABLE chart_entries (
  category TEXT NOT NULL,           -- 'all', or YouTube's category id
  video_id TEXT NOT NULL REFERENCES chart_videos (id) ON DELETE CASCADE,
  PRIMARY KEY (category, video_id)
);
-- YouTube's category id, so a tracked video can join its category's list. NULL until the video's next view check.
ALTER TABLE videos ADD COLUMN category_id TEXT;
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL               -- JSON
);
CREATE TABLE chart_channels (
  id          TEXT PRIMARY KEY,
  subscribers BIGINT,               -- NULL when the channel hides its count
  checked_at  TEXT NOT NULL
);
