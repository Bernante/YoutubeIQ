# 07: Vercel entry and preview deploys

**What to build:** youtubeIQ runs on Vercel. The built page is served by Vercel; every `/api/*` and `/auth/*` request goes to one Node function that runs the existing server code, in the Singapore region. Pushing a branch gives a working preview address that uses the preview Supabase database.

**Blocked by:** 06 (Connect to Supabase).

**Status:** ready-for-agent

- [ ] Vercel config: build command, static output folder, one function for `/api` and `/auth`, region Singapore, function time limit high enough for a keyword search.
- [ ] The function reuses the existing request handler: same routes, host guard, JSON-only POST rule and owner-only rules.
- [ ] From ticket 06: the function gives its database connection back when a request ends (the store's 20 s idle timeout covers only the long-running laptop server), so a frozen function never holds a pooler connection.
- [ ] Production: `PUBLIC_URL` is the Vercel address and Google sign-in is on.
- [ ] Previews: Google can't accept changing preview addresses, so a preview relies on Vercel's own deployment protection (Vercel login) and turns the app's Google sign-in off. This is honoured only when Vercel reports a preview environment; on production it is refused at startup (test).
- [ ] Tests at the new thin seam: a page route, an `/api` route and an `/auth` route through the Vercel entry reach the same answers as through the server.
- [ ] Manual check: a branch push opens on the phone at its preview address.
