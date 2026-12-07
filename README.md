# youtubeIQ

Personal YouTube research tool for the Agent Desk channel. Plan and decisions: `docs/`.

## Setup

1. One-time accounts and keys (Google Cloud, Telegram bot, `.env`): run the setup wizard in Git Bash from the project folder:

   ```bash
   bash scripts/setup-wizard.sh
   ```

   It is safe to re-run: values already in `.env` are offered as defaults.

   Optional: `QUOTA_WARN_UNITS=8000` in `.env` sets when Telegram gets the daily quota warning (1 to 10000, default 8000).
2. `npm install`
3. `npm start` (builds the page, starts http://localhost:4545 and opens it)

Tests: `npm test`. Typecheck: `npm run typecheck`.
