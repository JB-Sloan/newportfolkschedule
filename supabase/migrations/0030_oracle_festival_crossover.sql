-- 0030_oracle_festival_crossover.sql
-- The owner asked (2026-12-01): does playing Green River (or another
-- festival) make a Newport booking more or less likely the same year?
--
-- Method. For each festival, take its full past lineups and match the acts
-- to the Newport archive. Among acts that played Newport at least once in
-- 2014-2026, compare their Newport rate in the festival's year (and the next
-- year) with their Newport rate in a typical year (Newport billed years /
-- 12 held editions). lift = festival-year rate / typical-year rate.
-- Small samples are shrunk toward "no effect":
--   shrunk = 1 + (lift - 1) * n / (n + 30)
--   strength = least(1, ln(shrunk) / ln(2.5))      -- 0 = no signal
--
-- Findings (2026-12-01): every festival measured is positive, and more so the
-- closer it sits to Newport weekend. FloydFest, often the SAME weekend,
-- overlaps most (it runs Wed-Sun; acts route through both), so a nearby
-- same-weekend festival is a routing opportunity, not a conflict.
--
-- Lineup sources: greenriverfestival.com/history, hinterlandiowa.com/past-
-- lineups, floydfest.com/past-lineups, jambase.com/festival/pickathon-YYYY.

create table public.oracle_festival_crossover (
  festival        text primary key,          -- slug, e.g. 'green-river'
  name            text not null,
  timing          text not null,             -- relative to Newport weekend
  years           text not null,             -- lineup years measured
  sample_n        int  not null,             -- act-years with Newport history
  base_rate       numeric(5,3) not null,     -- typical-year Newport rate
  p_same          numeric(5,3) not null,     -- Newport rate in festival year
  p_next          numeric(5,3),              -- ... in the following year
  lift_same       numeric(6,3) generated always as (p_same / nullif(base_rate, 0)) stored,
  lift_next       numeric(6,3) generated always as (p_next / nullif(base_rate, 0)) stored,
  strength_same   numeric(5,4) not null,
  strength_next   numeric(5,4),
  examples        text,
  source_urls     text[] not null,
  computed_on     date not null,
  method          text not null
);

alter table public.oracle_festival_crossover enable row level security;
create policy oracle_festival_crossover_read on public.oracle_festival_crossover for select using (true);
create policy oracle_festival_crossover_write on public.oracle_festival_crossover for all
  using ((select public.is_moderator())) with check ((select public.is_moderator()));

create or replace function public.oracle_crossover_strength(p_lift numeric, p_n int)
returns numeric language sql immutable set search_path = public, pg_temp as $$
  select case when p_lift is null or p_lift <= 1 then 0
              else round(least(1, ln(1 + (p_lift - 1) * p_n / (p_n + 30.0)) / ln(2.5))::numeric, 4) end
$$;

insert into public.oracle_festival_crossover
  (festival, name, timing, years, sample_n, base_rate, p_same, p_next,
   strength_same, strength_next, examples, source_urls, computed_on, method)
select v.festival, v.name, v.timing, v.years, v.n, v.base, v.p_same, v.p_next,
       public.oracle_crossover_strength(v.p_same / v.base, v.n),
       case when v.p_next is null then null
            else public.oracle_crossover_strength(v.p_next / v.base, v.n) end,
       v.examples, v.urls, date '2026-12-01',
       'Among acts with Newport history 2014-2026: Newport rate in the festival year vs a typical year; strength = ln(1 + (lift-1)*n/(n+30)) / ln(2.5), capped at 1.'
from (values
  ('green-river', 'Green River Festival', 'about a month before, Greenfield MA', '2014-2026', 105, 0.147, 0.229, 0.194,
   'Margo Price 2016, Mandolin Orange 2017, Deer Tick 2021, Thee Sacred Souls 2023, MJ Lenderman 2025, Wednesday 2026',
   array['https://greenriverfestival.com/history']),
  ('pickathon', 'Pickathon', 'the weekend after, Happy Valley OR', '2016-2026', 91, 0.151, 0.297, 0.216,
   'Big Thief 2017, Shakey Graves 2018, Bonny Light Horseman 2019, Valerie June 2022, Madison Cunningham 2023, Hudson Freeman 2026',
   array['https://www.jambase.com/festival/pickathon-2026']),
  ('hinterland', 'Hinterland', 'the weekend after, St. Charles IA', '2015-2026', 80, 0.146, 0.313, 0.158,
   'Brandi Carlile 2015, Margo Price 2018, Hozier 2019 and 2024, Sierra Ferrell 2022, Remi Wolf 2025, CMAT 2026',
   array['https://www.hinterlandiowa.com/past-lineups']),
  ('floydfest', 'FloydFest', 'the same weekend (Wed-Sun), Floyd VA', '2024-2026', 23, 0.101, 0.391, null,
   'Sierra Ferrell and Black Pumas 2024, Mt. Joy and Geese 2025, Brother Wallace and Amble 2026',
   array['https://floydfest.com/past-lineups/'])
) as v(festival, name, timing, years, n, base, p_same, p_next, examples, urls);

-- ---------------------------------------------------------------------------
-- Re-weight existing F13 evidence by festival (it was a flat 1.0).
-- ---------------------------------------------------------------------------
update public.oracle_evidence e
set strength = c.strength_same,
    explanation = e.explanation || ' — acts on that bill play Newport the same summer '
                  || to_char(c.lift_same, 'FM9.0') || 'x as often'
from public.oracle_festival_crossover c
where e.feature_key = 'F13_festival_circuit'
  and e.retracted_at is null
  and ((c.festival = 'green-river' and e.explanation ilike '%Green River Festival 2027%')
    or (c.festival = 'hinterland'  and e.explanation ilike '%Hinterland 2027%')
    or (c.festival = 'pickathon'   and e.explanation ilike '%Pickathon 2027%')
    or (c.festival = 'floydfest'   and e.explanation ilike '%FloydFest 2027%'));

-- ---------------------------------------------------------------------------
-- Next-summer signal: archive artists on the 2026 Green River and Pickathon
-- bills (their acts play Newport the following year more often).
-- ---------------------------------------------------------------------------
with lineup(festival, nm) as (
  select 'green-river', unnest(array['Charley Crockett','Spoon','Geese','The Beths','Kurt Vile & the Violators',
    'Wednesday','Lucius','The War And Treaty','J Mascis','Big Freedia','Hurray for the Riff Raff','Kashus Culpepper',
    'Tunde Adebimpe','PawPaw Rod','Folk Bitch Trio','Ratboys','Lila Iké','THAO','Los Mirlos','Sonido Gallo Negro',
    'Southern Avenue','Esther Rose','Swamp Dogg','Fust','Greg Freeman','Ken Pomeroy','Sunny War','Ruby Ibarra',
    'Angela Autumn','Tré Burt','Tyler Ballgame','Brother Wallace','Alex Amen','Luke Tyler Shelton','Kam Franklin',
    'She Returns From War','Lily Seabird','Deloyd Elze','The Animeros','Nour Harkati','The Baxbys','June Millington',
    'Mal Devisa','Misty Blues','LuxDeluxe','Mica Far','Eavesdrop','Splendid Torch'])
  union all
  select 'pickathon', unnest(array['Boy Golden','Hudson Freeman','The Brothers Comatose','Briscoe','Meatbodies',
    'Alela Diane','Ken Pomeroy','Shakey Graves','Hogslop String Band','Ora Cogan','Clinton Fearon','Caitlin Canty',
    'Folk Bitch Trio','Quasi','Lyrics Born','Steve Earle','Meridian Brothers','Esther Rose','Hannah Frances','Prewn',
    'Ben Chapman','Built to Spill','Widowspeak','Nathan Bowles','Thee Sinseers','The Altons','Marcos Valle',
    'Mary Halvorson','The Womack Sisters'])
),
nrm as (
  select festival, nm,
    trim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(lower(nm), '&', ' and ', 'g'),
      '[^a-z0-9 ]', '', 'g'), '^the ', ''), '\s+', ' ', 'g')) as full_n,
    trim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(lower(split_part(nm, ' & ', 1)), '&', ' and ', 'g'),
      '[^a-z0-9 ]', '', 'g'), '^the ', ''), '\s+', ' ', 'g')) as head_n
  from lineup
),
arts as (
  select id, trim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(lower(name), '&', ' and ', 'g'),
    '[^a-z0-9 ]', '', 'g'), '^the ', ''), '\s+', ' ', 'g')) as n
  from public.artists
),
hit as (
  select distinct on (nrm.festival, a.id) nrm.festival, a.id as artist_id
  from nrm join arts a on a.n = nrm.full_n or a.n = nrm.head_n
  order by nrm.festival, a.id, (a.n = nrm.full_n) desc
)
insert into public.oracle_evidence
  (artist_id, edition_id, feature_key, strength, explanation, observed_on,
   source_url, source_title, checked_on)
select h.artist_id, e.id, 'F13_festival_circuit', c.strength_next,
       'Played ' || c.name || ' 2026; its acts play Newport the following summer '
         || to_char(c.lift_next, 'FM9.0') || 'x as often',
       case h.festival when 'green-river' then date '2026-06-19' else date '2026-07-30' end,
       c.source_urls[1], c.name || ' 2026 lineup', date '2026-12-01'
from hit h
join public.oracle_festival_crossover c on c.festival = h.festival
join public.editions e on e.year = 2027
where c.strength_next > 0;

-- ---------------------------------------------------------------------------
-- Read view and rescore.
-- ---------------------------------------------------------------------------
create view public.v_oracle_festivals with (security_invoker = true) as
select festival, name, timing, years, sample_n, base_rate, p_same, p_next,
       lift_same, lift_next, strength_same, strength_next, examples, source_urls, computed_on, method
from public.oracle_festival_crossover
order by lift_same desc;

update public.prediction_features
set description = 'Booked at a related festival. Strength is measured, not assumed: how much more often that festival''s acts play Newport the same (or next) summer, from past lineups (see v_oracle_festivals).'
where key = 'F13_festival_circuit';

select public.run_oracle_weekly();
