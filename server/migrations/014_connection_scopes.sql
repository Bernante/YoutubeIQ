-- Connect my channel for reading and publishing (your-channel ticket 01): what I allowed at Google, separated by spaces.
-- Connections from before could only read YouTube Analytics.
ALTER TABLE analytics_connection ADD COLUMN scopes TEXT NOT NULL DEFAULT 'https://www.googleapis.com/auth/yt-analytics.readonly';
