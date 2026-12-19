-- Connect vidIQ (vidiq-data ticket 01): the owner's vidIQ account, signed in once through vidIQ's MCP server (OAuth).
CREATE TABLE vidiq_connection (
  id            INTEGER PRIMARY KEY CHECK (id = 1),  -- one vidIQ account for the whole team
  client_id     TEXT NOT NULL,      -- the client vidIQ registered for us; refresh must use the same one
  access_token  TEXT NOT NULL,      -- encrypted with TOKEN_KEY
  refresh_token TEXT NOT NULL,      -- encrypted; vidIQ may rotate it on every refresh
  expires_at    TEXT NOT NULL,      -- when access_token ends
  connected_by  TEXT,               -- the owner who connected (null on the laptop)
  connected_at  TEXT NOT NULL,
  last_error    TEXT                -- set when vidIQ refused the refresh: reconnect in Settings
);
