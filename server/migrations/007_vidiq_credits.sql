-- vidIQ credits (vidiq-data ticket 02): one reply cache and one team-wide daily credit limit for every vidIQ call.
CREATE TABLE vidiq_cache (
  tool       TEXT NOT NULL,
  args_hash  TEXT NOT NULL,     -- sha256 of the arguments as JSON with sorted keys
  reply      TEXT NOT NULL,     -- vidIQ's tool result, as JSON
  fetched_at TEXT NOT NULL,
  credits    INTEGER NOT NULL,  -- what the call cost when it was made; a cached reply costs 0
  PRIMARY KEY (tool, args_hash)
);

-- Credits youtubeIQ spent per Pacific day (resets at midnight Pacific, like the YouTube quota, DECISIONS #7).
CREATE TABLE vidiq_spend (
  day     TEXT PRIMARY KEY,
  credits INTEGER NOT NULL
);
