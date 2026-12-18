-- Keywords > Rising (ticket 14): the keywords we follow and the daily views of their top 10 videos.
CREATE TABLE rising_keywords (
  keyword   TEXT PRIMARY KEY,       -- normalized, like saved_keywords
  video_ids TEXT NOT NULL,          -- JSON array: the top 10 of its latest search
  ids_at    TEXT NOT NULL           -- when that search ran; a keyword only searched drops out 30 days later
);
CREATE TABLE rising_views (
  video_id     TEXT NOT NULL,
  day          TEXT NOT NULL,       -- Pacific YYYY-MM-DD of the daily job (YouTube data: pruned after 30 days)
  views        BIGINT NOT NULL,
  published_at TEXT NOT NULL,       -- before this a video had 0 views
  PRIMARY KEY (video_id, day)
);
