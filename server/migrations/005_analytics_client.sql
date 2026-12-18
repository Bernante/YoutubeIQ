-- Connect my channel online (vercel-supabase ticket 11): which Google OAuth client made the saved token, so refresh
-- uses the same one. Tokens from before were made on the laptop's Desktop client.
ALTER TABLE analytics_connection ADD COLUMN client TEXT NOT NULL DEFAULT 'desktop' CHECK (client IN ('desktop', 'web'));
