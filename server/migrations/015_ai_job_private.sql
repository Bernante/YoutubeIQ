-- Questions made from data only my Google connection gives (your-channel ticket 01), such as a private video's captions:
-- only the owner's laptop answers them, and they are deleted with the connection.
ALTER TABLE ai_jobs ADD COLUMN private INTEGER NOT NULL DEFAULT 0;  -- 0/1
