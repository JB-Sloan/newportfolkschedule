# Daily news scan — curation policy

A scheduled Claude task (`newport-oracle-news-scan`, daily at 7:30 local, runs
while the Claude desktop app is open) looks for news that bears on who plays
Newport Folk 2027. It writes to production Supabase (`uczitvfcazcujzbhjetj`)
and its output appears on `/news` and, where it moves the model, on `/oracle`.

The owner's brief: news can be noisy, messy, duplicative and irrelevant, so the
section must be curated and careful. **Zero items is a normal, good outcome.**

## What counts

Publish an item only if **all** of these hold.

1. **Who.** It is about an artist on the watchlist, or about Newport Folk 2027
   itself (dates, tickets, announcement waves, official Newport or Jay Sweet
   statements). Watchlist = every artist on the current board in tiers lock,
   likely and longshot, plus everyone on the ruled-out register:

   ```sql
   select artist_name, artist_slug, rank, tier, is_newcomer from v_oracle_board
   where tier in ('lock','likely','longshot') or is_ruled_out or is_newcomer order by rank;
   ```

   **First-timers matter as much as alumni.** About 60% of every Newport bill
   is acts that have never played it (`v_oracle_meta.newcomer_share`), and the
   owner wants up-and-coming artists spotlighted, especially ones whose tour
   puts them near Newport with a free night. An artist who is NOT in the
   database may be added as a first-time candidate (an `artists` row with
   `name`, `slug` (lowercase, `&` → `and`, punctuation dropped, spaces →
   hyphens) and `artist_type`) only when a verified source gives them a 2027
   signal below: tour routing near Newport, a related-festival booking, or a
   Newport mention. First check that no existing artist matches the name
   case-insensitively, or with or without a leading "The".

2. **What.** It is one of:
   - 2027 tour dates between Jun 1 and Aug 31, or any 2027 date in New
     England or New York;
   - a new album or EP announced or released, with a release date of Oct 1,
     2026 or later;
   - a 2027 booking at a related festival: Green River, Pickathon, Telluride
     Bluegrass, Railbird, Cambridge Folk, Green Man, End of the Road, Hardly
     Strictly, Philadelphia Folk, FloydFest, Winnipeg Folk, Vancouver Folk,
     Mariposa, Hinterland, Newport Jazz;
   - a death, retirement, breakup or announced hiatus;
   - a cancelled or withdrawn Newport set;
   - Newport's own channels featuring the artist, or the artist saying they
     will (or won't) play Newport 2027.

3. **Source.** The artist, label, festival or venue's own site or verified
   account, or an established outlet: Rolling Stone, Billboard, Pitchfork,
   Stereogum, NPR (and member stations), Consequence, JamBase, Relix,
   Pollstar, Paste, BrooklynVegan, No Depression, Saving Country Music,
   American Songwriter, Live For Live Music, Jambands, The Boston Globe,
   Providence Journal, What'sUpNewp, Rhode Island Monthly. **Never** ticket
   resellers or SEO pages (Stereoboard, Concerts50, Eventworld, SeatPick,
   Catch Movement, Basket-mag, Carnifest, Frontstage, setlist aggregators),
   forums, rumor posts, or AI-written pages.

4. **Verified.** Open the page itself (not just a search snippet) and confirm
   that it states the fact and the date. If two sources disagree on a date,
   hold the item for review.

5. **New.** It's not already in `news_items`: no row with the same URL, and no
   row for the same artist and kind about the same event in the last 60 days.

   ```sql
   select kind, title, url, published_at from news_items
   where artist_id = '<id>' and published_at > now() - interval '60 days';
   ```

6. **Written well.** Title ≤ 110 characters and summary ≤ 280, in our own
   words. No quotes over 10 words, no lyrics, no hype. Say plainly what
   happened, as a news wire would. Don't add a sentence explaining why it
   matters for Newport or the model (no "puts them squarely in an album
   cycle", "right in the window", "fresh record to tour"): readers can see
   that, and `editor_note` is the place for model notes.

Anything that is relevant but fails 3 or 4 (single weak source, unclear
date, rumor) is inserted with `is_suppressed = true` and an `editor_note`
starting `REVIEW:`. Suppressed items never show on the site.

At most **8** items per run.

## Writing an item

1. `insert into sources (kind, url, title, published_at) … on conflict (url)
   where url is not null do nothing` (`kind` = `press`, or `official` for a
   first-party page).
2. `insert into news_items (kind, artist_id, title, summary, url, source_id,
   published_at, is_featured, is_suppressed, editor_note)`. `kind` is one of
   `release`, `release_announcement`, `tour`, `festival_booking`, `press`,
   `award`, `obituary` or `other`; `published_at` is the source's date. Set
   `is_featured` only for stories that move the board. `editor_note` starts
   with `daily-scan <YYYY-MM-DD>` and names any model change.

## Moving the model

Only for items that pass all six checks. Write to `oracle_evidence`
(`checked_on` = today, `source_url` = the item's URL; `edition_id` defaults
to 2027):

| Fact | Feature | Strength |
|---|---|---|
| Album or double album out 0–9 months before Jul 23, 2027, or due by Oct 23, 2027 | `F04_album_cycle` | 1.0 |
| Album released 9–12 months before | `F04_album_cycle` | 0.5 |
| Live album: half of the above. EP: 0.6 of the above | `F04_album_cycle` | — |
| Booked at a related festival in summer 2027 | `F13_festival_circuit` | that festival's `strength_same` in `v_oracle_festivals` (measured crossover); 0.5 for a related festival not yet measured |
| **Free night nearby:** a show within ±3 days of Jul 23–25, 2027 and ≤ 200 miles of Newport, with at least one of Jul 23/24/25 open on the published tour | `F02_tour_adjacency` | 1.0 |
| Within ±10 days and ≤ 500 miles, with a festival day open | `F02_tour_adjacency` | 0.6 |
| Nearby but every festival day already booked elsewhere | none: flag `REVIEW: proposed ruling` | — |
| Booked for Newport and then cancelled or withdrew | `F24_unfinished_business` | 1.0 |
| Newport's official channels featured the artist (not just a lineup repost) | `F25_programmer_signal` | 0.5–1.0 |

A booking at a festival the SAME weekend is not a conflict by itself:
FloydFest (Wed–Sun, Virginia) shares more acts with Newport than any
festival measured, because acts route through both. Flag a ruling only when
every Newport day is booked elsewhere.

**Never** write to `oracle_ruled_out` or `oracle_confirmations`, and never
record announcement waves. Those are moderator decisions. When a story implies
one, publish the news item if it passes the checks, and start its
`editor_note` with `REVIEW: proposed ruling — …` or `REVIEW: proposed
confirmation — …` so a moderator can record it at `/moderate/oracle`. The
ruling policy is in `docs/07-oracle-data.md`.

If the run wrote any evidence, finish with `select public.run_oracle_weekly();`
so the board updates the same day.

Never edit or delete rows that the scan didn't write in the same run.

## Budget and report

Spend about 25 web searches per run. Use a few broad searches (Newport Folk
2027; 2027 tour announcements for folk, Americana and indie; new album
announcements; 2027 festival lineups; Northeast July 2027 tour dates for
rising and emerging acts in Boston, Providence, Portland ME, New York and
Connecticut). Then rotate targeted searches through
the watchlist: 15 artists a day in rank order, starting at position
`(day_of_year × 15) mod N` (N = watchlist size) and wrapping around. Over
about ten days every candidate gets a look.

End with a short report: searches run, items published (with titles), items
held for review, evidence rows written, and what was skipped and why.
