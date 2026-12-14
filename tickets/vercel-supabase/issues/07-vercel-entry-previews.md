# 07: Vercel entry and preview deploys

**What to build:** youtubeIQ runs on Vercel. The built page is served by Vercel; every `/api/*` and `/auth/*` request goes to one Node function that runs the existing server code, in the Singapore region. Pushing a branch gives a working preview address that uses the preview Supabase database.

**Blocked by:** 06 (Connect to Supabase).

**Status:** ready-for-human (code done; the manual phone check waits for the Vercel project, ticket 12)

- [x] Vercel config: build command, static output folder, one function for `/api` and `/auth`, region Singapore, function time limit high enough for a keyword search.
- [x] The function reuses the existing request handler: same routes, host guard, JSON-only POST rule and owner-only rules.
- [x] From ticket 06: the function gives its database connection back when a request ends (the store's 20 s idle timeout covers only the long-running laptop server), so a frozen function never holds a pooler connection.
- [x] Production: `PUBLIC_URL` is the Vercel address and Google sign-in is on.
- [x] Previews: Google can't accept changing preview addresses, so a preview relies on Vercel's own deployment protection (Vercel login) and turns the app's Google sign-in off. This is honoured only when Vercel reports a preview environment; on production it is refused at startup (test).
- [x] Tests at the new thin seam: a page route, an `/api` route and an `/auth` route through the Vercel entry reach the same answers as through the server.
- [ ] Manual check: a branch push opens on the phone at its preview address.

## Comments

**Notes (2026-12-14):**
- Entry: `api/index.ts` calls `createVercelHandler` (`server/vercel.ts`), which runs the app's own request handler (`handle` from `createApp`). Each request gets a fresh app and one database connection, closed when the response ends. Tests: `test/vercel-entry.test.ts`.
- `vercel.json`: build `vite build`, static output `dist`, region `sin1`, function limit 60 s. Routes: `/api/*`, `/auth/*` and the page (`/`, `/index.html`) go to the function, so a stranger still gets the sign-in page; the built files under `/assets` are served by Vercel directly (no data in them). `dist/index.html` is packed into the function.
- Preview: when Vercel says `VERCEL_ENV=preview`, sign-in is off (even if `PUBLIC_URL` is set) and the API accepts the preview's own addresses (`VERCEL_URL`, `VERCEL_BRANCH_URL`). Vercel's Deployment Protection must stay on for previews (ticket 12 setup). Owner OK 2026-12-14, recorded as DECISIONS #22.
- The live app (any Vercel run, `VERCEL=1`, that is not a preview or `vercel dev`) refuses to start unless `PUBLIC_URL` is a real https address (so sign-in is on). The function also refuses to start without `DATABASE_URL`.
- Not verified locally: `vercel build` fails on Windows (it can't make symlinks without Developer Mode). Vercel's Node builder (v36) compiles with the project's TypeScript 7 and rewrites `.ts` imports, so the first real deploy (ticket 12) is the build check.
- Manual check still open: a branch push opens on the phone at its preview address (needs the Vercel project from ticket 12).
