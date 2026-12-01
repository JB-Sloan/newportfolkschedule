# Status

*Generated 2026-12-01 by `scripts/status.py`. Do not edit by hand — edit `BACKLOG.md`.*

## Overall

`█████████████░░░░░░░░░░░░░░░░░` **44%** (60/136 tasks)

| Status | Count |
|---|---|
| ✅ done | 60 |
| 🔨 wip | 10 |
| ⛔ blocked | 0 |
| ⬜ todo | 66 |
| 🚫 cut | 3 |

## By epic

| Epic | Phase | Progress | Done | Open | Blocked |
|---|---|---|---|---|---|
| **E0** Foundation | Phase 0 | `█████████░░░` 75% | 15 | 5 | 0 |
| **E1** Music Graph | Phase 0 | `████████░░░░` 62% | 5 | 3 | 0 |
| **E2** Set Pages & Core UGC | Phase 0 | `██████████░░` 82% | 14 | 3 | 0 |
| **E3** Media Embeds | Phase 0 | `██░░░░░░░░░░` 20% | 1 | 4 | 0 |
| **E4** Message Board | Phase 1 | `███░░░░░░░░░` 29% | 2 | 5 | 0 |
| **E5** The Wire | Phase 1 | `█░░░░░░░░░░░` 11% | 1 | 8 | 0 |
| **E6** The Oracle | Phase 2 | `█████████░░░` 73% | 11 | 4 | 0 |
| **E7** Bingo | Phase 2 | `███░░░░░░░░░` 25% | 2 | 6 | 0 |
| **E8** The Wishlist | Phase 2 | `██░░░░░░░░░░` 20% | 1 | 4 | 0 |
| **E9** Profiles, Attendance & Badges | Phase 1 | `███░░░░░░░░░` 29% | 2 | 5 | 0 |
| **E10** Announcement Tracker | Phase 3 | `███░░░░░░░░░` 25% | 1 | 3 | 0 |
| **E11** Schedule Builder | Phase 3 | `█░░░░░░░░░░░` 11% | 1 | 8 | 0 |
| **E12** Historical Backfill | Phase 1, ongoing | `████░░░░░░░░` 30% | 3 | 7 | 0 |
| **E13** Merch | Phase 4 | `███░░░░░░░░░` 25% | 1 | 3 | 0 |
| **E14** Logistics & Meetups | Phase 4 | `░░░░░░░░░░░░` 0% | 0 | 3 | 0 |
| **E15** Live Mode | Phase 4 | `░░░░░░░░░░░░` 0% | 0 | 5 | 0 |

## In progress

- 🔨 **E1-04** MusicBrainz lookup + import service
- 🔨 **E1-07** Artist search with trigram + alias matching
- 🔨 **E2-11** Sit-in submission with instrument + song tagging
- 🔨 **E5-06** Ingestion: RSS (No Depression, NPR, Aquarium Drunkard, Paste)
- 🔨 **E5-07** Editorial layer: feature / suppress / annotate
- 🔨 **E5-08** Feed UI + follow-an-artist
- 🔨 **E6-05** Feature computers F01–F25
- 🔨 **E7-02** Card builder UI with artist autocomplete
- 🔨 **E10-02** Wave entry tool for moderators
- 🔨 **E12-08** Moderator review queue for mined claims

## Critical path / warnings

- 🔨 **E1-04** MusicBrainz lookup + import service — Resolver pipeline built (`scripts/musicbrainz/`): rate-limited client + auto/review/none classifier + apply.ts migration generator. Full pass over 1,092 artists: **758 auto / 333 review / 1 none**. `0022_link_musicbrainz.sql` (758 auto-links) generated, not yet applied. Remaining: apply links, work `out/review.tsv` (333), build enrich.ts (memberships/releases + type fixes)
- ⬜ **E2-16** **Google Form fallback for submissions** — **Day 1. Insurance against build slip**
- ⬜ **E12-04** **Post in the Inforoo community explaining the project** — **Do this before any scraping.** Highest-leverage 5 min in the epic

## Next up

**E0 Foundation**
- ⬜ E0-10 Handle reservation + profanity/impersonation blocklist
- ⬜ E0-13 Sentry + basic analytics (Plausible/Umami self-host)
- ⬜ E0-14 Moderation queue UI

**E1 Music Graph**
- ⬜ E1-05 Artist merge/dedupe tool for moderators

**E2 Set Pages & Core UGC**
- ⬜ E2-15 Song fuzzy-match on setlist entry
- ⬜ E2-16 **Google Form fallback for submissions**

**E3 Media Embeds**
- ⬜ E3-02 oEmbed resolver (YouTube, Instagram, Bandcamp, Archive.org)
- ⬜ E3-03 Paste-a-URL embed UI, attach to set/song/performance
- ⬜ E3-04 Lite-embed rendering (no iframe API on page load)

**E4 Message Board**
- ⬜ E4-03 Threaded posting UI + markdown
- ⬜ E4-04 Auto-create set threads
- ⬜ E4-05 Subscriptions + notification digest

**E5 The Wire**
- ⬜ E5-02 Ingestion: MusicBrainz release groups
- ⬜ E5-03 Ingestion: Spotify new releases
- ⬜ E5-04 Ingestion: Bandsintown/Ticketmaster tour dates

**E6 The Oracle**
- ⬜ E6-03 Candidate universe builder
- ⬜ E6-09 Calibration + Brier tracking
- ⬜ E6-10 Post-mortem generator

**E7 Bingo**
- ⬜ E7-04 Public card gallery
- ⬜ E7-05 Wave-based incremental scoring
- ⬜ E7-06 Leaderboards: overall, boldest, most contrarian

**E8 The Wishlist**
- ⬜ E8-02 Wishlist UI with voting
- ⬜ E8-03 Annual "did it happen?" resolution pass
- ⬜ E8-04 Feed wishlist votes into F20

**E9 Profiles, Attendance & Badges**
- ⬜ E9-03 Public profile page
- ⬜ E9-04 **Retroactive set check-off across all editions**
- ⬜ E9-05 Nightly badge evaluator

**E10 Announcement Tracker**
- ⬜ E10-03 Trigger bingo scoring + Oracle resolution on wave
- ⬜ E10-04 Countdown / "next wave" UI + push

**E11 Schedule Builder**
- ⬜ E11-02 Grid view, all stages, mobile-first
- ⬜ E11-03 Three-tier priority (must/want/if-free)
- ⬜ E11-04 **Walking-time conflict detection via `stage_transits`**

**E12 Historical Backfill**
- ⬜ E12-02 Contribution leaderboard
- ⬜ E12-03 setlist.fm import for prior editions
- ⬜ E12-04 **Post in the Inforoo community explaining the project**

**E13 Merch**
- ⬜ E13-02 Merch archive by year with designer credits
- ⬜ E13-03 Classifieds UI — **links out, no payments**
- ⬜ E13-04 Scam reporting + seller history

**E14 Logistics & Meetups**
- ⬜ E14-01 Carpool matching board
- ⬜ E14-02 Newcomer guide as living wiki
- ⬜ E14-03 Meetup RSVP

**E15 Live Mode**
- ⬜ E15-01 Realtime set threads (Supabase Realtime)
- ⬜ E15-02 Live sit-in reporting, <30s stage-to-site
- ⬜ E15-03 Live bingo resolution

