-- Keywords > Rising (ticket 14): the keywords we follow and the daily views of their videos.
CREATE TABLE rising_keywords (
  kind      TEXT NOT NULL,          -- 'niche': Saved, For you, searched; 'chart': a tag shared by trending chart videos
  keyword   TEXT NOT NULL,          -- normalized, like saved_keywords
  video_ids TEXT NOT NULL,          -- JSON array: the top 10 of its latest search, or its chart videos (up to 10)
  ids_at    TEXT NOT NULL,          -- when that search ran or the chart was read: dropped 30 days later
  first_at  TEXT NOT NULL,          -- followed since; growth needs twice the period after this
  score     TEXT,                   -- chart: JSON KeywordScore from its chart videos; niche: NULL (scores live elsewhere)
  language  TEXT,                   -- chart: most common spoken language of its videos (en, es, ...)
  category  TEXT,                   -- chart: most common YouTube category id of its videos
  PRIMARY KEY (kind, keyword)
);
CREATE TABLE rising_views (
  video_id     TEXT NOT NULL,
  day          TEXT NOT NULL,       -- Pacific YYYY-MM-DD of the daily job (YouTube data: pruned after 30 days)
  views        BIGINT NOT NULL,
  published_at TEXT NOT NULL,       -- before this a video had 0 views
  PRIMARY KEY (video_id, day)
);
