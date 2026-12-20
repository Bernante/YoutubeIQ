# 05: Script Writer

**What to build:** Idea, Long-form / Shorts, length, tone, reference video; result in an editor with revisions.

**Blocked by:** 01 (AI foundation).

**Status:** ready-for-agent

- [ ] Follows SCRIPT_GUIDE.md and adds ElevenLabs break tags in the voice version, with the seconds they add.
- [ ] Select a part and: shorter, stronger hook, change tone, add a keyword.
- [ ] Every change is a revision that can be compared and restored.
- [ ] Saved style profiles: name, tone, examples.
- [ ] Claims that are not in the given sources are marked "check this".
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ's own data (vidiq-data 09, 2026-12-20)

vidIQ's web API answers youtubeIQ's server for this page: read it with `webRead` (`server/vidiq.ts`, 0 credits, kept 1 hour) and show vidIQ's content. Where a point above makes the content itself (own ideas, own formulas, "no contest"), vidIQ's version wins (DECISIONS #27); our own version is only for when vidIQ is not connected. Check the page live first.

- Read: `/pyapi/script_generator/scripts?limit=15&script_type=long`, `/pyapi/script_writer/models` (6 models, credits x1 to x3). Making a script is a POST that costs credits (about 1 per minute of script): not tried, ask the user before the first one.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Script Writer (web report)
