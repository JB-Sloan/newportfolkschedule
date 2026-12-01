-- 0029_seed_memberships_newcomers.sql
-- Data for 0028, checked 2026-11-29 to 2026-12-01.
--
-- 1. Band memberships behind F01's half credit. Each row is a CURRENT member
--    on the band's English Wikipedia page; started_year is the band's
--    formation year, or the start of the member's current stint where the
--    page gives one (Alabama Shakes 2024, Bright Eyes 2020, The Breeders
--    2008). A citation links each row to that page.
-- 2. The 24 acts on the Green River Festival 2027 initial lineup who have
--    never played Newport, added as first-time candidates with F13 evidence.
--    artist_type for these is provisional (correctable, like the 2026 seed).
-- 3. F26 for Joan Baez: retired from touring in 2019.

-- ---------------------------------------------------------------------------
-- New artists (first-time candidates)
-- ---------------------------------------------------------------------------
insert into public.artists (name, slug, artist_type) values
  ('Death Cab for Cutie',   'death-cab-for-cutie',   'group'),
  ('Built to Spill',        'built-to-spill',        'group'),
  ('Slow Pulp',             'slow-pulp',             'group'),
  ('Caroline Rose',         'caroline-rose',         'person'),
  ('Racing Mount Pleasant', 'racing-mount-pleasant', 'group'),
  ('Nick Shoulders',        'nick-shoulders',        'person'),
  ('Jess Williamson',       'jess-williamson',       'person'),
  ('Son Rompe Pera',        'son-rompe-pera',        'group'),
  ('Ibibio Sound Machine',  'ibibio-sound-machine',  'group'),
  ('Twen',                  'twen',                  'group'),
  ('W.I.T.C.H.',            'witch',                 'group'),
  ('Wishy',                 'wishy',                 'group'),
  ('Annie & The Caldwells', 'annie-and-the-caldwells', 'group'),
  ('Charlotte Cornfield',   'charlotte-cornfield',   'person'),
  ('Brennan Wedl',          'brennan-wedl',          'person'),
  ('Sabine McCalla',        'sabine-mccalla',        'person'),
  ('Sam & Louise Sullivan', 'sam-and-louise-sullivan', 'group'),
  ('Star Moles',            'star-moles',            'group'),
  ('Saha Gnawa',            'saha-gnawa',            'group'),
  ('Afrosound',             'afrosound',             'group'),
  ('Dogo du Togo',          'dogo-du-togo',          'person'),
  ('Jess Woodland',         'jess-woodland',         'person'),
  ('Kotoko Brass',          'kotoko-brass',          'group'),
  ('Lions & Legends',       'lions-and-legends',     'group')
on conflict (slug) do nothing;

do $$
declare n int;
begin
  -- -------------------------------------------------------------------------
  -- Memberships + citations
  -- -------------------------------------------------------------------------
  create temporary table _m (grp text, person text, started int, url text) on commit drop;
  insert into _m values
    ('alabama-shakes', 'brittany-howard', 2024, 'https://en.wikipedia.org/wiki/Alabama_Shakes'),
    ('big-thief', 'adrianne-lenker', 2015, 'https://en.wikipedia.org/wiki/Big_Thief'),
    ('big-thief', 'buck-meek', 2015, 'https://en.wikipedia.org/wiki/Big_Thief'),
    ('bleachers', 'jack-antonoff', 2014, 'https://en.wikipedia.org/wiki/Bleachers_(band)'),
    ('bonny-light-horseman', 'anais-mitchell', 2019, 'https://en.wikipedia.org/wiki/Bonny_Light_Horseman_(band)'),
    ('bright-eyes', 'conor-oberst', 2020, 'https://en.wikipedia.org/wiki/Bright_Eyes_(band)'),
    ('dawes', 'taylor-goldsmith', 2009, 'https://en.wikipedia.org/wiki/Dawes_(band)'),
    ('deer-tick', 'john-mccauley', 2004, 'https://en.wikipedia.org/wiki/Deer_Tick_(band)'),
    ('delta-spirit', 'matthew-logan-vasquez', 2005, 'https://en.wikipedia.org/wiki/Delta_Spirit'),
    ('dinosaur-jr', 'j-mascis', 1984, 'https://en.wikipedia.org/wiki/Dinosaur_Jr.'),
    ('fleet-foxes', 'robin-pecknold', 2006, 'https://en.wikipedia.org/wiki/Fleet_Foxes'),
    ('im-with-her', 'sara-watkins', 2014, 'https://en.wikipedia.org/wiki/I%27m_with_Her_(band)'),
    ('im-with-her', 'aoife-odonovan', 2014, 'https://en.wikipedia.org/wiki/I%27m_with_Her_(band)'),
    ('im-with-her', 'sarah-jarosz', 2014, 'https://en.wikipedia.org/wiki/I%27m_with_Her_(band)'),
    ('middle-brother', 'taylor-goldsmith', 2010, 'https://en.wikipedia.org/wiki/Middle_Brother_(band)'),
    ('middle-brother', 'john-mccauley', 2010, 'https://en.wikipedia.org/wiki/Middle_Brother_(band)'),
    ('middle-brother', 'matthew-logan-vasquez', 2010, 'https://en.wikipedia.org/wiki/Middle_Brother_(band)'),
    ('mt-joy', 'matt-quinn', 2016, 'https://en.wikipedia.org/wiki/Mt._Joy_(band)'),
    ('mumford-and-sons', 'marcus-mumford', 2007, 'https://en.wikipedia.org/wiki/Mumford_%26_Sons'),
    ('my-morning-jacket', 'jim-james', 1998, 'https://en.wikipedia.org/wiki/My_Morning_Jacket'),
    ('nickel-creek', 'chris-thile', 1989, 'https://en.wikipedia.org/wiki/Nickel_Creek'),
    ('nickel-creek', 'sara-watkins', 1989, 'https://en.wikipedia.org/wiki/Nickel_Creek'),
    ('our-native-daughters', 'rhiannon-giddens', 2019, 'https://en.wikipedia.org/wiki/Songs_of_Our_Native_Daughters'),
    ('our-native-daughters', 'allison-russell', 2019, 'https://en.wikipedia.org/wiki/Songs_of_Our_Native_Daughters'),
    ('our-native-daughters', 'amythyst-kiah', 2019, 'https://en.wikipedia.org/wiki/Songs_of_Our_Native_Daughters'),
    ('punch-brothers', 'chris-thile', 2006, 'https://en.wikipedia.org/wiki/Punch_Brothers'),
    ('she-and-him', 'm-ward', 2008, 'https://en.wikipedia.org/wiki/She_%26_Him'),
    ('breeders', 'kim-deal', 2008, 'https://en.wikipedia.org/wiki/The_Breeders'),
    ('decemberists', 'colin-meloy', 2000, 'https://en.wikipedia.org/wiki/The_Decemberists'),
    ('highwomen', 'brandi-carlile', 2019, 'https://en.wikipedia.org/wiki/The_Highwomen'),
    ('highwomen', 'amanda-shires', 2019, 'https://en.wikipedia.org/wiki/The_Highwomen'),
    ('highwomen', 'maren-morris', 2019, 'https://en.wikipedia.org/wiki/The_Highwomen'),
    ('highwomen', 'natalie-hemby', 2019, 'https://en.wikipedia.org/wiki/The_Highwomen'),
    ('the-lumineers', 'wesley-schultz', 2005, 'https://en.wikipedia.org/wiki/The_Lumineers'),
    ('national', 'matt-berninger', 1999, 'https://en.wikipedia.org/wiki/The_National_(band)'),
    ('wilco', 'jeff-tweedy', 1994, 'https://en.wikipedia.org/wiki/Wilco'),
    ('wilco', 'nels-cline', 2004, 'https://en.wikipedia.org/wiki/Wilco'),
    ('death-cab-for-cutie', 'ben-gibbard', 1997, 'https://en.wikipedia.org/wiki/Death_Cab_for_Cutie');

  insert into public.sources (kind, url, title)
  select distinct 'wikipedia'::public.source_kind, url, 'Wikipedia: band members (checked 2026-11-29)'
  from _m
  on conflict (url) where url is not null do nothing;

  with ins as (
    insert into public.artist_memberships (person_id, group_id, started_year, is_current, notes)
    select p.id, g.id, m.started, true, 'Current member per Wikipedia, checked 2026-11-29'
    from _m m
    join public.artists g on g.slug = m.grp
    join public.artists p on p.slug = m.person
    on conflict (person_id, group_id, started_year) do nothing
    returning id, person_id, group_id
  )
  insert into public.citations (source_id, entity_table, entity_id, note, confidence)
  select s.id, 'artist_memberships', ins.id, 'Listed as a current member', 'high'
  from ins
  join public.artists g on g.id = ins.group_id
  join public.artists p on p.id = ins.person_id
  join _m m on m.grp = g.slug and m.person = p.slug
  join public.sources s on s.url = m.url;
  get diagnostics n = row_count;
  if n <> 38 then
    raise exception 'membership seed: expected 38 cited memberships, got % (missing slug?)', n;
  end if;

  -- -------------------------------------------------------------------------
  -- F13 for the first-time Green River 2027 acts
  -- -------------------------------------------------------------------------
  insert into public.oracle_evidence
    (artist_id, edition_id, feature_key, strength, explanation, observed_on,
     source_url, source_title, checked_on)
  select a.id, e.id, 'F13_festival_circuit', 1.0,
         case when a.slug = 'death-cab-for-cutie'
              then 'Headlining Green River Festival 2027 (Greenfield, MA, Jun 18-20)'
              else 'Booked for Green River Festival 2027 (Greenfield, MA, Jun 18-20)' end,
         date '2027-06-18',
         'https://www.ticketnews.com/2026/11/big-thief-death-cab-for-cutie-and-remi-wolf-lead-2027-green-river-festival-lineup/',
         'Big Thief, Death Cab for Cutie and Remi Wolf lead 2027 Green River Festival lineup — TicketNews',
         date '2026-11-29'
  from public.artists a
  join public.editions e on e.year = 2027
  where a.slug in ('death-cab-for-cutie','built-to-spill','slow-pulp','caroline-rose',
    'racing-mount-pleasant','nick-shoulders','jess-williamson','son-rompe-pera',
    'ibibio-sound-machine','twen','witch','wishy','annie-and-the-caldwells',
    'charlotte-cornfield','brennan-wedl','sabine-mccalla','sam-and-louise-sullivan',
    'star-moles','saha-gnawa','afrosound','dogo-du-togo','jess-woodland',
    'kotoko-brass','lions-and-legends');
  get diagnostics n = row_count;
  if n <> 24 then
    raise exception 'newcomer F13 seed: expected 24 rows, got %', n;
  end if;

  -- -------------------------------------------------------------------------
  -- F26 Joan Baez
  -- -------------------------------------------------------------------------
  insert into public.oracle_evidence
    (artist_id, edition_id, feature_key, strength, explanation, observed_on,
     source_url, source_title, checked_on)
  select a.id, e.id, 'F26_retired_from_touring', 1.0,
         'Retired from touring when her Fare Thee Well tour ended in Madrid on Jul 28, 2019 (she still played Newport in 2024)',
         date '2019-07-28',
         'https://www.rollingstone.com/music/music-news/joan-baez-final-show-farewell-tour-spain-864747/',
         'Watch Joan Baez Close Out Farewell Tour in Spain — Rolling Stone',
         date '2026-12-01'
  from public.artists a join public.editions e on e.year = 2027
  where a.slug = 'joan-baez';
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'F26 seed: expected 1 row, got %', n;
  end if;
end $$;

-- Rescore with member credit, the two pools and the new evidence.
select public.run_oracle_weekly();
