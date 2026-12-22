-- Title and thumbnail history (own-data ticket 03): one row per title or thumbnail our view checks found on a video.
-- YouTube keeps a video's thumbnail at one address, so the small picture itself (about 12 KB) is stored. A replaced one
-- goes 30 days after its replacement; the current one stays.
CREATE TABLE video_looks (
  video_id TEXT NOT NULL REFERENCES videos (id) ON DELETE CASCADE,
  kind     TEXT NOT NULL CHECK (kind IN ('title', 'thumbnail')),
  seen_at  TEXT NOT NULL,           -- the check that first found it
  value    TEXT NOT NULL,           -- the title, or the picture as a data: URL
  mark     TEXT,                    -- thumbnail: its ETag, so an unchanged picture is not sent again
  PRIMARY KEY (video_id, kind, seen_at)
);
