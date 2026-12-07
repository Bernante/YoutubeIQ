# 02: Server can run on a network address

**What to build:** The server's listen address, port and public URL come from `.env`, so it can run behind Caddy on a cloud server. On the laptop, with nothing set, it behaves exactly as today: answers only locally on port 4545 and opens the browser on Windows.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] `HOST`, `PORT` and `PUBLIC_URL` are read from `.env`; defaults are the loopback address, 4545 and `http://localhost:4545`.
- [ ] The API host check accepts the host of `PUBLIC_URL` as well as localhost, and still refuses any other host.
- [ ] The JSON-only rule for POSTs is unchanged.
- [ ] The browser is opened only on Windows.
- [ ] Tests at the HTTP seam: public host accepted, foreign host refused, defaults unchanged.
