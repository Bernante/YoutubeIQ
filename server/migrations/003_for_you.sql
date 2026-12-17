-- Keywords > For you (ticket 12): the keyword ideas of the latest run, two per topic. The topics are in `settings`.
CREATE TABLE for_you_ideas (
  keyword    TEXT PRIMARY KEY,      -- normalized, like saved_keywords
  topic      TEXT NOT NULL,         -- the topic it came from
  score      TEXT,                  -- JSON KeywordScore; NULL when the day's searches ran out before it
  updated_at TEXT NOT NULL          -- the score's age (YouTube data: pruned after 30 days)
);
