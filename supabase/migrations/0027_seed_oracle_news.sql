-- 0027_seed_oracle_news.sql
-- First items for the curated /news section: the stories verified during the
-- Oracle's research pass on 2026-11-29 (see 0025). Each one bears on the 2027
-- board and links its source. Titles and summaries are our own words.
-- From here on the daily scan adds items under docs/08-news-scan.md.

insert into public.sources (kind, url, title, published_at)
values
  ('press', 'https://liveforlivemusic.com/news/announce/jason-isbell-drive-by-truckers-summer-of-joy-tour/',
   'Jason Isbell & Drive-By Truckers Announce Joint "Summer of Joy" Tour — Live For Live Music', '2026-11-17'),
  ('press', 'https://www.ticketnews.com/2026/11/big-thief-death-cab-for-cutie-and-remi-wolf-lead-2027-green-river-festival-lineup/',
   'Big Thief, Death Cab for Cutie and Remi Wolf lead 2027 Green River Festival lineup — TicketNews', null),
  ('press', 'https://www.jambase.com/article/noah-kahan-tour-dates-2027-last-of-the-bugs-world-tour',
   'Noah Kahan Begins Rolling Out 2027 Tour Dates — JamBase', '2026-08-20'),
  ('press', 'https://www.wamc.org/2026-07-29/glen-hansard-irish-songwriter-and-once-star-dies-at-56',
   'Glen Hansard, Irish songwriter and Once star, dies at 56 — NPR', '2026-07-29'),
  ('press', 'https://savingcountrymusic.com/?p=238717',
   'Release Radar, Most Anticipated New Albums for Final Portion of 2026 — Saving Country Music', null)
on conflict (url) where url is not null do nothing;

do $$
declare n int;
begin
  insert into public.news_items
    (kind, artist_id, title, summary, url, source_id, published_at, is_featured, editor_note)
  select v.kind::public.news_kind, a.id, v.title, v.summary, v.url, s.id, v.published_at::timestamptz,
         v.featured, v.note
  from (values
    ('tour', 'jason-isbell-and-the-400-unit',
     'Isbell and Drive-By Truckers book every day of Newport weekend',
     'Their 39-date Summer of Joy co-headlining tour plays Atlanta on Jul 23, Richmond on Jul 24 and Charlotte on Jul 25, 2027. The Oracle has ruled out both acts for Newport 2027.',
     'https://liveforlivemusic.com/news/announce/jason-isbell-drive-by-truckers-summer-of-joy-tour/',
     '2026-11-17 12:00-05', true,
     'Seeded 2026-11-29. Moved the model: ruled out Jason Isbell, Jason Isbell & The 400 Unit, Drive-By Truckers.'),
    ('festival_booking', 'big-thief',
     'Green River Festival 2027 lineup includes nine Newport alumni',
     'Big Thief, Death Cab for Cutie and Remi Wolf headline Greenfield, MA on Jun 18-20, 2027. Sylvan Esso, Julia Jacklin, Mon Rovîa, Friko, This Is Lorelei, Hudson Freeman and Orchestra Gold are also booked.',
     'https://www.ticketnews.com/2026/11/big-thief-death-cab-for-cutie-and-remi-wolf-lead-2027-green-river-festival-lineup/',
     '2026-11-19 12:00-05', true,
     'Seeded 2026-11-29 (date from the page''s "10 days ago"). Moved the model: F13 for nine artists.'),
    ('tour', 'noah-kahan',
     'Noah Kahan plays Wembley on the Friday of Newport weekend',
     'His 2027 UK and Ireland stadium dates include Dublin on Jul 17 and London''s Wembley Stadium on Jul 23, 2027, the opening day of Newport Folk.',
     'https://www.jambase.com/article/noah-kahan-tour-dates-2027-last-of-the-bugs-world-tour',
     '2026-08-20 12:00-05', false,
     'Seeded 2026-11-29. Moved the model: ruled out for 2027.'),
    ('obituary', 'glen-hansard',
     'Glen Hansard dies at 56',
     'The Frames and Swell Season songwriter, who played Newport both solo and with The Swell Season, died after a motorcycle crash in Dublin.',
     'https://www.wamc.org/2026-07-29/glen-hansard-irish-songwriter-and-once-star-dies-at-56',
     '2026-07-29 12:00-05', false,
     'Seeded 2026-11-29. Moved the model: Glen Hansard and The Swell Season ruled out.'),
    ('release', 'willi-carlisle',
     'Willi Carlisle releases The Universal Bubba',
     'A 17-track double album produced by Tyler Childers, out Nov 6, 2026, which puts Carlisle squarely in a new-record cycle for next summer.',
     'https://savingcountrymusic.com/?p=238717',
     '2026-11-06 12:00-05', false,
     'Seeded 2026-11-29. Moved the model: F04 album cycle.')
  ) as v(kind, slug, title, summary, url, published_at, featured, note)
  join public.artists a on a.slug = v.slug
  join public.sources s on s.url = v.url
  on conflict do nothing;
  get diagnostics n = row_count;
  if n <> 5 then
    raise exception 'news seed: expected 5 rows, inserted %', n;
  end if;
end $$;
