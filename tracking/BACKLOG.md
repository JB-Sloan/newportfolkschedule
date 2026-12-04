# Backlog

**Single source of truth for status.** Edit the `Status` column here; then run
`python3 scripts/status.py` to regenerate `tracking/STATUS.md`.

Valid statuses: `todo` · `wip` · `blocked` · `done` · `cut`

---

## E0 — Foundation · Phase 0

| ID | Task | Status | Notes |
|---|---|---|---|
| E0-01 | Migration: extensions, enums, `set_updated_at` | done | `0001_foundation.sql` |
| E0-02 | Migration: `profiles`, auto-create trigger, role helpers | done | `0001_foundation.sql` |
| E0-03 | Decide auth provider | done | Supabase Auth. Auth0 dropped — see docs/01 |
| E0-04 | Configure custom SMTP (Resend) for magic links | done | Resend SMTP configured in Supabase Auth (2026-08-04) |
| E0-05 | Enable Google + Apple OAuth providers | cut | Email-only by decision — magic link is the sole method; OAuth buttons removed from `/login` |
| E0-05a | App-side auth plumbing (login, callback, middleware, AuthStatus) | done | `middleware.ts`, `/login`, `/auth/*`; works once E0-04/05 configured |
| E0-06 | Migration: `revisions` + `record_revision()` trigger | done | `0001_foundation.sql` |
| E0-07 | Migration: `reports`, `moderation_actions` | done | `0001_foundation.sql` |
| E0-08 | Migration: `sources`, `citations` | done | `0001_foundation.sql` |
| E0-09 | Migration: RLS policies across all tables | done | `0006` + `0009` hardening. Applied & verified |
| E0-10 | Handle reservation + profanity/impersonation blocklist | todo | |
| E0-11 | GitHub Actions keepalive cron | done | `.github/workflows/keepalive.yml` pings force-dynamic /archive every 3 days (hits Supabase); no secrets |
| E0-12 | Next.js scaffold on Vercel Hobby + Supabase client | done | `@supabase/ssr` clients in `lib/supabase/{client,server}.ts`, generated `database.types.ts`, `/archive` proof page reads seeded data. Set `NEXT_PUBLIC_SUPABASE_*` in Vercel |
| E0-13 | Sentry + basic analytics (Plausible/Umami self-host) | todo | |
| E0-14 | Moderation queue UI | todo | Ships Phase 0, not later |
| E0-15 | Rate limiting on write endpoints | done | Per-user recent-row count in the submission actions (songs 30/min, sit-ins 15/min); votes are PK-limited |
| E0-21 | Admin email on new submission | done | `lib/notify.ts` (Resend API, best-effort) fires on song + sit-in submit; needs RESEND_API_KEY / NOTIFY_FROM / NOTIFY_TO env vars in Vercel |
| E0-16 | Recruit 3 volunteer moderators | todo | Do this before you need them |
| E0-17 | Apply all migrations to production | done | 0001–0009 live on `uczitvfcazcujzbhjetj` |
| E0-18 | End-to-end smoke test of verification pipeline | done | Wilco/Nels scenario passing |
| E0-19 | Resolve security advisor findings | done | `0009`. 2 accepted with rationale in HANDOFF |
| E0-20 | Automated migration test suite in CI | todo | Parser missed a real enum-cast bug; execute, don't parse |

## E1 — Music Graph · Phase 0

| ID | Task | Status | Notes |
|---|---|---|---|
| E1-01 | Migration: `artists`, aliases, memberships, instruments | done | `0002_music_graph.sql` |
| E1-02 | Migration: `organizations`, `artist_org_links` | done | `0002_music_graph.sql` |
| E1-03 | Migration: `releases`, `release_credits` | done | `0002_music_graph.sql` |
| E1-04 | MusicBrainz lookup + import service | wip | Resolver pipeline built (`scripts/musicbrainz/`). Full pass over 1,092 artists: 758 auto / 333 review / 1 none. **757 links applied 2026-12-04** (`0022`; Jonny Corndawg skipped, he shares Jonny Fritz's MBID and gets merged instead). Remaining: work `out/review.tsv` (333), build enrich.ts (memberships/releases + type fixes) |
| E1-05 | Artist merge/dedupe tool for moderators | wip | Built: `merge_artists()` + preview RPC (`0032`, applied 2026-12-04; moves every reference, keeps the old name as an alias, logs to `artist_merges`), `/moderate/artists` (search, counts, likely duplicates), old slugs redirect on `/artist` and `/oracle`. Rehearsed in a rolled-back transaction. Not deployed yet |
| E1-06 | Artist page: appearances, memberships, releases | done | `/artist/[slug]` ships appearance history from `v_artist_appearances`. Memberships/releases await that data |
| E1-07 | Artist search with trigram + alias matching | wip | `/search` + SearchBox on archive; substring ILIKE with JS relevance re-rank. Trigram/alias matching still todo |
| E1-08 | Seed instruments + reference data | done | Applied. 22 instruments, 5 stages, 20 transits |

## E2 — Set Pages & Core UGC · Phase 0

| ID | Task | Status | Notes |
|---|---|---|---|
| E2-01 | Migration: venues, editions, events, stages, transits | done | `0003_...sql` |
| E2-02 | Migration: `sets` | done | `0003_...sql` |
| E2-03 | Migration: `performances` + role defaults | done | `0003_...sql` |
| E2-04 | Migration: `performance_votes` + status recompute trigger | done | `0003_...sql` |
| E2-05 | Migration: `songs`, `setlist_entries`, entry performers | done | `0004_...sql` |
| E2-06 | Migration: `set_reviews` | done | `0004_...sql` |
| E2-07 | Views: appearances, sit-in graph, heard songs | done | `0004_...sql` |
| E2-08 | **Seed 2026 edition: events, stages, sets** | done | `0010_seed_2026_edition.sql`. 1 edition, 5 events (3 days + 2 aftershows), 79 sets. Added Bike stage + Jane Pickens venue |
| E2-09 | Set page UI | done | `/archive/[year]/[slug]` shows performers by role + stage/time; edition pages link to it. Setlist/media/reviews attach next |
| E2-10 | Setlist editor with revision history + revert | done | Add-song contribution shipped; revision-history/revert UI descoped per decision (2026-08-05) as excessive |
| E2-11 | Sit-in submission with instrument + song tagging | wip | Guest+role+instruments submission shipped (`/archive/[year]/[slug]`, pending until confirmed); per-song tagging still todo |
| E2-12 | Confirm/dispute UI with "confirmed by N" | done | Vote controls on set page; recompute_performance_status trigger auto-promotes (trusted/mod confirm, high citation, or net +3) |
| E2-13 | Review + rating UI | cut | Tabled indefinitely per decision (2026-08-05) |
| E2-14 | Citation attachment UI | done | Optional source URL on song/sit-in submissions → sources + medium-confidence citation; shows in set page Sources |
| E2-15 | Moderation dashboard (pending queue) | done | `/moderate`, moderator-gated; confirm (mod vote)/reject; migration 0017 locks perf updates to moderators |
| E2-15 | Song fuzzy-match on setlist entry | todo | |
| E2-16 | **Google Form fallback for submissions** | todo | **Day 1. Insurance against build slip** |
| E2-17 | Report content + reports in moderation queue | done | ReportButton on guest perfs → `reports` (open); `/moderate` Reports section with actioned/dismiss + admin email |

## E3 — Media Embeds · Phase 0

| ID | Task | Status | Notes |
|---|---|---|---|
| E3-01 | Migration: `media_embeds` | done | `0004_...sql` |
| E3-02 | oEmbed resolver (YouTube, Instagram, Bandcamp, Archive.org) | todo | |
| E3-03 | Paste-a-URL embed UI, attach to set/song/performance | todo | |
| E3-04 | Lite-embed rendering (no iframe API on page load) | todo | |
| E3-05 | Auto-promote performance to `confirmed` on high-confidence video | todo | |

## E4 — Message Board · Phase 1

| ID | Task | Status | Notes |
|---|---|---|---|
| E4-01 | Migration: categories, topics, posts, votes | done | `0005_...sql` |
| E4-02 | Seed Newport-specific categories | done | Applied. 11 categories live |
| E4-03 | Threaded posting UI + markdown | todo | |
| E4-04 | Auto-create set threads | todo | |
| E4-05 | Subscriptions + notification digest | todo | |
| E4-06 | Ticket exchange rules, pinned, verified-user gate | todo | Highest fraud surface on the site |
| E4-07 | Report/flag integration | todo | |

## E5 — The Wire · Phase 1

| ID | Task | Status | Notes |
|---|---|---|---|
| E5-01 | Migration: `news_items`, `user_follows` | done | `0005_...sql` |
| E5-02 | Ingestion: MusicBrainz release groups | todo | |
| E5-03 | Ingestion: Spotify new releases | todo | |
| E5-04 | Ingestion: Bandsintown/Ticketmaster tour dates | todo | Also writes F02/F03 features |
| E5-05 | Ingestion: setlist.fm non-Newport performances | todo | Feeds F06 orbit centrality |
| E5-06 | Ingestion: RSS (No Depression, NPR, Aquarium Drunkard, Paste) | wip | Replaced for now by the curated daily scan (scheduled Claude task `newport-oracle-news-scan`, 7:41 local, runs while the desktop app is open): web search + page verification under `docs/08-news-scan.md`, writes `news_items`/`sources` and F02/F04/F13/F24/F25 evidence, never rulings or confirmations. `0027` seeds the first 5 verified items |
| E5-07 | Editorial layer: feature / suppress / annotate | wip | Scan holds weak items as `is_suppressed` with `editor_note` `REVIEW:`; proposed rulings/confirmations flagged the same way. No moderator UI for the review queue yet |
| E5-08 | Feed UI + follow-an-artist | wip | `/news` (curated feed, kind tags, artist links to `/oracle/[slug]`, source host) done; follow-an-artist todo |
| E5-09 | Weekly digest email | todo | |

## E6 — The Oracle · Phase 2

| ID | Task | Status | Notes |
|---|---|---|---|
| E6-01 | Migration: features, snapshots, predictions, outcomes | done | `0005_...sql` |
| E6-02 | Seed feature weights | done | Applied. 23 seeded; F24 + F25 added in `0024` |
| E6-03 | Candidate universe builder | todo | Provisional universe (alums ∪ fan-demand artists) is implicit in `take_oracle_snapshot()`; a real builder adding non-alum candidates from E5 ingestion still needed |
| E6-04 | **Weekly snapshot job** | done | `0019`/`0020`: `take_oracle_snapshot()` (SECURITY DEFINER) + pg_cron `oracle-weekly-snapshot` Mondays 09:07 UTC → `artist_feature_snapshots` for the 2027 target edition. Baseline captured (1,368 rows). Target = nearest non-cancelled edition with no sets (`oracle_target_edition()`) |
| E6-05 | Feature computers F01–F25 | wip | `0024`: 8 of 25 live. Computed: F01 prior history (fades after 5 years away), F06 orbit, F20 unmet demand + locked bingo, F21 back-to-back (full for regulars; flipped after the archive showed regulars rarely return the next year). Sourced: F03 via `oracle_ruled_out`; F04/F13/F24 via `oracle_evidence` (`0025`). F24 unfinished business + F25 programmer signal added from the owner's notes. Rest need research or E5 ingestion |
| E6-06 | Scoring + tier assignment | done | `0024`: `score_oracle_predictions()` → `predictions` with frozen per-feature `breakdown` + `summary`; tiers lock/likely/longshot/dark_horse/ruled_out by rank (rules in docs/05); weekly cron now runs `run_oracle_weekly()` (snapshot + score). Probability stays null until calibrated |
| E6-07 | Public odds board with visible weights | done | `/oracle` (first nav item): locks, projected lineup (likely) with per-feature "Why" bars, longshots, dark horses, ruled out with sources, How it works + signals and weights. Landing page `OracleTeaser` + Oracle cover |
| E6-08 | Per-artist explanation view | done | `/oracle/[slug]`: tier, rank, score, confirmation/ruling flag, `OracleWhy` breakdown with sources (data: `v_oracle_board`, `v_oracle_contributions`, docs/07) |
| E6-09 | Calibration + Brier tracking | todo | |
| E6-10 | Post-mortem generator | todo | |
| E6-11 | Ruled-out register + sourced evidence tables | done | `0024`: `oracle_ruled_out` (reason, detail, source, checked_on, withdraw-not-delete) and `oracle_evidence` (feature, strength, source, observed/checked dates); public read, moderator write. `v_oracle_ruled_out`. `0025` seeds 8 rulings + 18 evidence rows (checked 2026-11-29) |
| E6-12 | Moderator UI for confirmations, rulings + evidence | done | `/moderate/oracle` (linked from `/moderate`), one artist picker (`lib/lineup` exact/near match) for all three: add a confirmation (sourced statement the artist will play; `0026`, wave announcements lock automatically) and withdraw it; add a ruling (reason, 2027-only or permanent, conflict date+place within festival weekend for tour conflicts) and withdraw it; add evidence (non-computed feature, strength 0–1 with the 0025 conventions) and retract it. Every row needs a source + checked date; withdraw/retract need a note; no delete. Flags a ruling left stale by a confirmation. All writes verified on prod as the admin role in rolled-back transactions (2026-11-29); goes live with the next push to main |
| E6-13 | "Lock" = confirmed only | done | Owner decision 2026-11-29. `0026`: lock = announced in a wave (`lineup_announcements`) or a sourced statement in `oracle_confirmations` (public read, moderator write); confirmed artists rank first, a confirmation beats a ruling; `v_oracle_confirmed`; board gains `is_confirmed`, `confirmation_*`. The model alone tops out at "likely" |
| E6-14 | First-timer pool + member credit + F26 | done | `0028`/`0029` (oracle-0.2): 60 projected slots split by the archive's median first-timer share (~61% → 36 first-timer / 24 returning); first-timers need F02 free-night routing, F25, or two signals incl. a cycle signal to be "likely"; `/oracle` shows both pools + "First-timers to watch". Bands get half F01 credit for current members' billed sets (38 cited memberships). F26 retired-from-touring (−5; Joan Baez). 24 Green River 2027 first-timers seeded with F13 |
| E6-15 | Festival crossover analysis | done | `0030`: past lineups (Green River 2014-26, Pickathon 2016-26, Hinterland 2015-26, FloydFest 2024-26) matched to the archive. Among acts with Newport history, Newport rate in the festival year vs a typical year: FloydFest ×3.9 (same weekend: routing, not conflict), Hinterland ×2.1, Pickathon ×2.0, Green River ×1.6; next-summer Pickathon ×1.4, Green River ×1.3. F13 strength now = shrunk lift per festival (`oracle_festival_crossover`, `v_oracle_festivals`, panel on /oracle); 2026 GR/Pickathon acts get next-summer F13. More festivals (Philly Folk, Cambridge, Mariposa, Telluride) not yet measured |
| E6-16 | Count every Newport billing in the model | done | `0031` `v_oracle_appearances`: performances + 19 sets billed without a performance row + 22 unlinked billings matched exactly by lead-act name (e.g. Nathaniel Rateliff 2015-22, Kurt Vile 2014, The Lumineers 2013). Fixed returning acts mislabeled first-timers (reported by the landing-page session). 5 collaboration billings stay unmatched |

## E7 — Bingo · Phase 2

| ID | Task | Status | Notes |
|---|---|---|---|
| E7-01 | Migration: cards, squares, lock trigger, pick-rate view | done | `0005_...sql` |
| E7-02 | Card builder UI with artist autocomplete | done | `/bingo` builder + `/bingo/card/[id]` locked card. Verified with a real sign-in (card built and locked) |
| E7-03 | Lock enforcement + deadline before wave 1 | done | `0023_bingo_card_builder.sql`: all writes via `save_bingo_draft()` / `lock_bingo_card()`; closes at the first `announcement_waves` row (moderator-only). Closed the 0005 hole where owners could unlock or self-score. Applied to production 2026-11-25 |
| E7-04 | Public card gallery | todo | |
| E7-05 | Wave-based incremental scoring | todo | Score only cards with `locked_at` before the first wave's `announced_at`; a wave may be recorded after it was announced |
| E7-06 | Leaderboards: overall, boldest, most contrarian | todo | |
| E7-07 | Wire `crowd_pick_rate` into F20 | todo | The game feeds the model |
| E7-08 | Confirm free-entry/no-prize framing in rules copy | todo | Line is on `/bingo` (free, one card, no prizes); confirm wording. Keeps it out of sweepstakes regulation |

## E8 — The Wishlist · Phase 2

| ID | Task | Status | Notes |
|---|---|---|---|
| E8-01 | Wishlist topic kind + status labels | done | `0005_...sql` |
| E8-02 | Wishlist UI with voting | wip | Built: wishes on `/wishlists` (come back / first time / sit-in / tribute), upvote-only votes, moderator status + hide, authors can remove until others vote. `0033` applied 2026-12-04 (score sync, field guard, 10-a-day limit). Not deployed yet |
| E8-03 | Annual "did it happen?" resolution pass | todo | |
| E8-04 | Feed wishlist votes into F20 | todo | |
| E8-05 | Unaffiliated-site disclaimer, prominent | done | Footer on every page and `/about`; a boxed notice at the top of `/wishlists` |

## E9 — Profiles, Attendance & Badges · Phase 1

| ID | Task | Status | Notes |
|---|---|---|---|
| E9-01 | Migration: attendance, badges, user_badges | done | `0004_...sql` |
| E9-02 | Seed badge definitions | done | Applied. 13 badges live |
| E9-03 | Public profile page | todo | |
| E9-04 | **Retroactive set check-off across all editions** | todo | The feature that wins 15-year veterans |
| E9-05 | Nightly badge evaluator | todo | |
| E9-06 | **Attendance playlist + Spotify export** | todo | Best share artifact in the product |
| E9-07 | "Your Newport" annual recap | todo | Phase 5 |

## E10 — Announcement Tracker · Phase 3

| ID | Task | Status | Notes |
|---|---|---|---|
| E10-01 | Migration: waves, lineup_announcements | done | `0005_...sql` |
| E10-02 | Wave entry tool for moderators | wip | Built: `/moderate/waves` records waves (wave 1 closes bingo), matches pasted artists to the archive, edit/delete, counts cards locked after the announcement. Deployed 2026-11-25; needs a real moderator sign-in check |
| E10-03 | Trigger bingo scoring + Oracle resolution on wave | todo | |
| E10-04 | Countdown / "next wave" UI + push | todo | |

## E11 — Schedule Builder · Phase 3

| ID | Task | Status | Notes |
|---|---|---|---|
| E11-01 | Migration: user_schedules, items | done | `0005_...sql` |
| E11-02 | Grid view, all stages, mobile-first | todo | Clashfinder parity |
| E11-03 | Three-tier priority (must/want/if-free) | todo | |
| E11-04 | **Walking-time conflict detection via `stage_transits`** | todo | The differentiator |
| E11-05 | Measure and populate real Fort Adams transit times | todo | Manual, once |
| E11-06 | Auto-suggest from attendance history + follows | todo | |
| E11-07 | Crew mode: compare schedules with friends | todo | |
| E11-08 | Shareable image export | todo | |
| E11-09 | Historical actual set times overlay | todo | |

## E12 — Historical Backfill · Phase 1, ongoing

| ID | Task | Status | Notes |
|---|---|---|---|
| E12-01 | Per-edition completeness meters | done | `v_edition_completeness` (0018); % bar per edition on archive index + edition-page banner with contribute nudge |
| E12-02 | Contribution leaderboard | todo | |
| E12-03 | setlist.fm import for prior editions | todo | Check licensing |
| E12-04 | **Post in the Inforoo community explaining the project** | todo | **Do this before any scraping.** Highest-leverage 5 min in the epic |
| E12-05 | Check Inforoo robots.txt + ToS | todo | If restricted → manual-assist import only |
| E12-06 | Candidate-detection pass over forum threads | done | Research agent: 30,483 posts / 1,024 pages across 15 threads → candidate queues |
| E12-07 | LLM structured-extraction pass | done | Research agent: 282 requests, 274 sit-ins, 138 songs extracted with per-row citations |
| E12-08 | Moderator review queue for mined claims | wip | Verified imported: requests (0014), sit-ins (0015), songs (0016). Gated: unnamed-host + collaboration-set rows |
| E12-09 | Opt-out request handling + contact address | todo | |
| E12-10 | "Adopt an edition" program | todo | |

## E13 — Merch · Phase 4

| ID | Task | Status | Notes |
|---|---|---|---|
| E13-01 | Migration: merch_items, merch_listings | done | `0005_...sql` |
| E13-02 | Merch archive by year with designer credits | todo | Good content on its own |
| E13-03 | Classifieds UI — **links out, no payments** | todo | Keeps Vercel Hobby ToS intact |
| E13-04 | Scam reporting + seller history | todo | |
| E13-05 | First-party merch | cut | Needs legal entity, budget, trademark review |

## E14 — Logistics & Meetups · Phase 4

| ID | Task | Status | Notes |
|---|---|---|---|
| E14-01 | Carpool matching board | todo | |
| E14-02 | Newcomer guide as living wiki | todo | |
| E14-03 | Meetup RSVP | todo | |

## E15 — Live Mode · Phase 4

| ID | Task | Status | Notes |
|---|---|---|---|
| E15-01 | Realtime set threads (Supabase Realtime) | todo | |
| E15-02 | Live sit-in reporting, <30s stage-to-site | todo | |
| E15-03 | Live bingo resolution | todo | |
| E15-04 | Sit-in bingo (predict who joins whom) | todo | Most Newport-specific feature in the plan |
| E15-05 | Load test + moderation staffing plan | todo | Freeze features 6 weeks out |
