# 01: Connect my channel for reading and publishing

**What to build:** Channel Settings page with the YouTube connection: connected channel, what it may do, Re-authenticate, Remove. Adds the permission to read private videos and edit video details.

**Blocked by:** vercel-supabase 11 (Connect my channel online).

**Status:** ready-for-agent

- [ ] Settings page shows the channel, its permissions and when the connection runs out (7 days while the Google app is in testing).
- [ ] Reading works without the publish permission; pages that publish say which permission is missing.
- [ ] The Google setup steps are written out click by click.
- [ ] Only the owner can connect, remove or publish; members can view.
- [ ] Removing the connection deletes the stored token and private video data.
- [ ] With the wider permission (`youtube.force-ssl`), `/api/my-channel/videos` adds private, unlisted and scheduled videos, and `/api/videos/:id/transcript` gives own captions as timed lines (`captions.download`, 200 units; reader of timed lines: `git show 877be19:server/vidiq-my-channel.ts`, `timedLines`). Their `missing` texts and the note in Channel Settings go (left open by own-data 03).
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Channel settings (web report)
