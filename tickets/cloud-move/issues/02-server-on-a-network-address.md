# 02: Server can run on a network address

**What to build:** The server's listen address, port and public URL come from `.env`, so it can run behind Caddy on a cloud server. On the laptop, with nothing set, it behaves exactly as today: answers only locally on port 4545 and opens the browser on Windows.

**Blocked by:** None (can start immediately).

**Status:** implemented

- [x] `HOST`, `PORT` and `PUBLIC_URL` are read from `.env`; defaults are the loopback address, 4545 and `http://localhost:4545`.
- [x] The API host check accepts the host of `PUBLIC_URL` as well as localhost, and still refuses any other host.
- [x] The JSON-only rule for POSTs is unchanged.
- [x] The browser is opened only on Windows.
- [x] Tests at the HTTP seam: public host accepted, foreign host refused, defaults unchanged.

## Comments

2026-12-07: `HOST`, `PORT`, `PUBLIC_URL` read by one settings function (bad values stop the app with a message naming the setting). The API host check accepts the `PUBLIC_URL` host (case-insensitive, any port) plus localhost; everything else stays 403. Tests in `test/server-address.test.ts`. Also checked by starting the real server: defaults, values from `.env`, and a bad `PUBLIC_URL`.
