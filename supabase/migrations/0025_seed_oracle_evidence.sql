-- 0025_seed_oracle_evidence.sql
-- First researched data for The Oracle's 2027 board (checked 2026-11-29).
--
-- Every row carries a source link and the date it was checked. Nothing here is
-- inferred beyond what the source says; features with no citable data stay
-- uncalculated. Moderators maintain both tables from here on.
--
-- Judgment calls, documented:
--  * A tour conflict is entered only when the artist is booked on Newport
--    weekend (Jul 23-25, 2027) somewhere that makes the weekend impractical:
--    all three days elsewhere, or a transatlantic stadium date. A single
--    domestic date (e.g. a Saturday opening slot) is NOT a ruling.
--  * F04 strength: album/double album 0-9 months before the festival = 1.0,
--    9-12 months before = 0.5; a live album counts half; an EP 0.6 of that.
--  * F13 strength: booked for a correlated festival the same summer = 1.0.

-- ---------------------------------------------------------------------------
-- 1. Artists the register needs that the archive does not have yet.
-- ---------------------------------------------------------------------------
insert into public.artists (name, slug, artist_type) values
  ('Tedeschi Trucks Band', 'tedeschi-trucks-band', 'group'),
  ('Noah Kahan',           'noah-kahan',           'person')
on conflict (slug) do nothing;

do $$
declare n int;
begin
  -- -------------------------------------------------------------------------
  -- 2. Ruled-out register
  -- -------------------------------------------------------------------------
  insert into public.oracle_ruled_out
    (artist_id, edition_id, reason, detail, conflict_date, conflict_place,
     source_url, source_title, checked_on)
  select a.id, e.id, v.reason::public.oracle_ruled_out_reason, v.detail,
         v.conflict_date::date, v.conflict_place, v.source_url, v.source_title,
         date '2026-11-29'
  from (values
    ('john-prine', null::int, 'deceased',
     'Died April 7, 2020, of complications from COVID-19, aged 73.',
     null, null,
     'https://www.pbs.org/newshour/arts/singer-john-prine-dies-at-73',
     'Singer John Prine dies at 73 — PBS NewsHour'),
    ('bob-weir', null, 'deceased',
     'Died January 10, 2026, aged 78.',
     null, null,
     'https://www.pbs.org/newshour/arts/bob-weir-founding-member-of-the-grateful-dead-dies-at-78',
     'Bob Weir, founding member of the Grateful Dead, dies at 78 — PBS NewsHour'),
    ('glen-hansard', null, 'deceased',
     'Died July 29, 2026, after a motorcycle crash in Dublin, aged 56.',
     null, null,
     'https://www.wamc.org/2026-07-29/glen-hansard-irish-songwriter-and-once-star-dies-at-56',
     'Glen Hansard, Irish songwriter and Once star, dies at 56 — NPR'),
    ('swell-season', null, 'other',
     'Co-founder Glen Hansard died July 29, 2026, so the duo cannot return as The Swell Season.',
     null, null,
     'https://www.wamc.org/2026-07-29/glen-hansard-irish-songwriter-and-once-star-dies-at-56',
     'Glen Hansard, Irish songwriter and Once star, dies at 56 — NPR'),
    ('jason-isbell-and-the-400-unit', 2027, 'tour_conflict',
     'Co-headlining the Summer of Joy Tour with Drive-By Truckers all three days of Newport weekend: Atlanta Jul 23, Richmond Jul 24, Charlotte Jul 25, 2027.',
     '2027-07-24', 'Atlanta, GA / Richmond, VA / Charlotte, NC',
     'https://liveforlivemusic.com/news/announce/jason-isbell-drive-by-truckers-summer-of-joy-tour/',
     'Jason Isbell & Drive-By Truckers Announce Joint "Summer of Joy" Tour — Live For Live Music, Nov 17, 2026'),
    ('jason-isbell', 2027, 'tour_conflict',
     'On the Summer of Joy Tour with the 400 Unit and Drive-By Truckers all three days of Newport weekend: Atlanta Jul 23, Richmond Jul 24, Charlotte Jul 25, 2027.',
     '2027-07-24', 'Atlanta, GA / Richmond, VA / Charlotte, NC',
     'https://liveforlivemusic.com/news/announce/jason-isbell-drive-by-truckers-summer-of-joy-tour/',
     'Jason Isbell & Drive-By Truckers Announce Joint "Summer of Joy" Tour — Live For Live Music, Nov 17, 2026'),
    ('drive-by-truckers', 2027, 'tour_conflict',
     'Co-headlining the Summer of Joy Tour with Jason Isbell all three days of Newport weekend: Atlanta Jul 23, Richmond Jul 24, Charlotte Jul 25, 2027.',
     '2027-07-24', 'Atlanta, GA / Richmond, VA / Charlotte, NC',
     'https://liveforlivemusic.com/news/announce/jason-isbell-drive-by-truckers-summer-of-joy-tour/',
     'Jason Isbell & Drive-By Truckers Announce Joint "Summer of Joy" Tour — Live For Live Music, Nov 17, 2026'),
    ('noah-kahan', 2027, 'tour_conflict',
     'Headlines Wembley Stadium in London on Friday, Jul 23, 2027 — opening day of Newport weekend, mid-run of his UK/Ireland stadium dates (Dublin Jul 17).',
     '2027-07-23', 'Wembley Stadium, London, UK',
     'https://www.jambase.com/article/noah-kahan-tour-dates-2027-last-of-the-bugs-world-tour',
     'Noah Kahan Begins Rolling Out 2027 Tour Dates — JamBase, Aug 20, 2026')
  ) as v(slug, edition_year, reason, detail, conflict_date, conflict_place, source_url, source_title)
  join public.artists a on a.slug = v.slug
  left join public.editions e on e.year = v.edition_year;
  get diagnostics n = row_count;
  if n <> 8 then
    raise exception 'oracle_ruled_out seed: expected 8 rows, inserted % (missing artist slug?)', n;
  end if;

  -- -------------------------------------------------------------------------
  -- 3. Researched evidence
  -- -------------------------------------------------------------------------
  insert into public.oracle_evidence
    (artist_id, edition_id, feature_key, strength, explanation, observed_on,
     source_url, source_title, checked_on)
  select a.id, e.id, v.feature_key::citext, v.strength, v.explanation,
         v.observed_on::date, v.source_url, v.source_title, date '2026-11-29'
  from (values
    -- F04 album cycle — Saving Country Music release radar (updated through fall 2026)
    ('willi-carlisle', 'F04_album_cycle', 1.0,
     'New double album "The Universal Bubba" (produced by Tyler Childers) out Nov 6, 2026',
     '2026-11-06', 'https://savingcountrymusic.com/?p=238717',
     'Release Radar, Most Anticipated New Albums for Final Portion of 2026 — Saving Country Music'),
    ('stephen-wilson-jr', 'F04_album_cycle', 1.0,
     'Double album "Impressiøn of a Human // Children of the Cørnerman" due Feb 26, 2027',
     '2027-02-26', 'https://savingcountrymusic.com/?p=238717',
     'Release Radar, Most Anticipated New Albums for Final Portion of 2026 — Saving Country Music'),
    ('hayes-carll', 'F04_album_cycle', 0.5,
     'Live album "Live From The Old Quarter" due Jan 15, 2027 (a live record counts half)',
     '2027-01-15', 'https://savingcountrymusic.com/?p=238717',
     'Release Radar, Most Anticipated New Albums for Final Portion of 2026 — Saving Country Music'),
    ('rhiannon-giddens', 'F04_album_cycle', 0.5,
     'Album "Hope is the Thing with Feathers" out Sep 18, 2026 (10 months before the festival: half)',
     '2026-09-18', 'https://savingcountrymusic.com/?p=238717',
     'Release Radar, Most Anticipated New Albums for Final Portion of 2026 — Saving Country Music'),
    ('orville-peck', 'F04_album_cycle', 0.5,
     'Album "Mule" out Sep 18, 2026 (10 months before the festival: half)',
     '2026-09-18', 'https://savingcountrymusic.com/?p=238717',
     'Release Radar, Most Anticipated New Albums for Final Portion of 2026 — Saving Country Music'),
    ('beck', 'F04_album_cycle', 0.5,
     'Album "Ride Lonesome" out Sep 18, 2026 (10 months before the festival: half)',
     '2026-09-18', 'https://savingcountrymusic.com/?p=238717',
     'Release Radar, Most Anticipated New Albums for Final Portion of 2026 — Saving Country Music'),
    ('joy-oladokun', 'F04_album_cycle', 0.5,
     'Album "Hope Is a Heavy Thing" out Sep 25, 2026 (10 months before the festival: half)',
     '2026-09-25', 'https://savingcountrymusic.com/?p=238717',
     'Release Radar, Most Anticipated New Albums for Final Portion of 2026 — Saving Country Music'),
    ('valerie-june', 'F04_album_cycle', 0.3,
     'EP "Brighter Blue" out Sep 11, 2026 (an EP, 10 months before the festival)',
     '2026-09-11', 'https://savingcountrymusic.com/?p=238717',
     'Release Radar, Most Anticipated New Albums for Final Portion of 2026 — Saving Country Music'),

    -- F13 correlated festival circuit — Green River Festival 2027 initial lineup
    ('big-thief', 'F13_festival_circuit', 1.0,
     'Headlining Green River Festival 2027 (Greenfield, MA, Jun 18-20)',
     '2027-06-18', 'https://www.ticketnews.com/2026/11/big-thief-death-cab-for-cutie-and-remi-wolf-lead-2027-green-river-festival-lineup/',
     'Big Thief, Death Cab for Cutie and Remi Wolf lead 2027 Green River Festival lineup — TicketNews'),
    ('remi-wolf', 'F13_festival_circuit', 1.0,
     'Headlining Green River Festival 2027 (Greenfield, MA, Jun 18-20)',
     '2027-06-18', 'https://www.ticketnews.com/2026/11/big-thief-death-cab-for-cutie-and-remi-wolf-lead-2027-green-river-festival-lineup/',
     'Big Thief, Death Cab for Cutie and Remi Wolf lead 2027 Green River Festival lineup — TicketNews'),
    ('sylvan-esso', 'F13_festival_circuit', 1.0,
     'Booked for Green River Festival 2027 (Greenfield, MA, Jun 18-20)',
     '2027-06-18', 'https://www.ticketnews.com/2026/11/big-thief-death-cab-for-cutie-and-remi-wolf-lead-2027-green-river-festival-lineup/',
     'Big Thief, Death Cab for Cutie and Remi Wolf lead 2027 Green River Festival lineup — TicketNews'),
    ('julia-jacklin', 'F13_festival_circuit', 1.0,
     'Booked for Green River Festival 2027 (Greenfield, MA, Jun 18-20)',
     '2027-06-18', 'https://www.ticketnews.com/2026/11/big-thief-death-cab-for-cutie-and-remi-wolf-lead-2027-green-river-festival-lineup/',
     'Big Thief, Death Cab for Cutie and Remi Wolf lead 2027 Green River Festival lineup — TicketNews'),
    ('mon-rovia', 'F13_festival_circuit', 1.0,
     'Booked for Green River Festival 2027 (Greenfield, MA, Jun 18-20)',
     '2027-06-18', 'https://www.ticketnews.com/2026/11/big-thief-death-cab-for-cutie-and-remi-wolf-lead-2027-green-river-festival-lineup/',
     'Big Thief, Death Cab for Cutie and Remi Wolf lead 2027 Green River Festival lineup — TicketNews'),
    ('this-is-lorelei', 'F13_festival_circuit', 1.0,
     'Booked for Green River Festival 2027 (Greenfield, MA, Jun 18-20)',
     '2027-06-18', 'https://www.ticketnews.com/2026/11/big-thief-death-cab-for-cutie-and-remi-wolf-lead-2027-green-river-festival-lineup/',
     'Big Thief, Death Cab for Cutie and Remi Wolf lead 2027 Green River Festival lineup — TicketNews'),
    ('friko', 'F13_festival_circuit', 1.0,
     'Booked for Green River Festival 2027 (Greenfield, MA, Jun 18-20)',
     '2027-06-18', 'https://www.ticketnews.com/2026/11/big-thief-death-cab-for-cutie-and-remi-wolf-lead-2027-green-river-festival-lineup/',
     'Big Thief, Death Cab for Cutie and Remi Wolf lead 2027 Green River Festival lineup — TicketNews'),
    ('hudson-freeman', 'F13_festival_circuit', 1.0,
     'Booked for Green River Festival 2027 (Greenfield, MA, Jun 18-20)',
     '2027-06-18', 'https://www.ticketnews.com/2026/11/big-thief-death-cab-for-cutie-and-remi-wolf-lead-2027-green-river-festival-lineup/',
     'Big Thief, Death Cab for Cutie and Remi Wolf lead 2027 Green River Festival lineup — TicketNews'),
    ('orchestra-gold', 'F13_festival_circuit', 1.0,
     'Booked for Green River Festival 2027 (Greenfield, MA, Jun 18-20)',
     '2027-06-18', 'https://www.ticketnews.com/2026/11/big-thief-death-cab-for-cutie-and-remi-wolf-lead-2027-green-river-festival-lineup/',
     'Big Thief, Death Cab for Cutie and Remi Wolf lead 2027 Green River Festival lineup — TicketNews'),

    -- F24 unfinished business
    ('tedeschi-trucks-band', 'F24_unfinished_business', 1.0,
     'Booked to headline Sunday, Jul 26, 2026; cancelled Jul 20 when Susan Tedeschi needed appendix surgery',
     '2026-07-20', 'https://www.rollingstone.com/music/music-country/tedeschi-trucks-band-cancel-newport-susan-tedeschi-surgery-1235596006/',
     'Tedeschi Trucks Band Cancel Newport Appearance After Susan Tedeschi Needs Surgery — Rolling Stone')
  ) as v(slug, feature_key, strength, explanation, observed_on, source_url, source_title)
  join public.artists a on a.slug = v.slug
  join public.editions e on e.year = 2027;
  get diagnostics n = row_count;
  if n <> 18 then
    raise exception 'oracle_evidence seed: expected 18 rows, inserted % (missing artist slug?)', n;
  end if;
end $$;

-- 4. Re-snapshot and re-score today with the new data.
select public.run_oracle_weekly();
