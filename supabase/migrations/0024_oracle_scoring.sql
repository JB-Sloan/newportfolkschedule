-- 0024_oracle_scoring.sql
-- E6-05 / E6-06 — The Oracle scores the 2027 edition.
--
-- What this adds:
--   1. oracle_ruled_out  — public register of artists who cannot play the
--      target edition (booked elsewhere that weekend, deceased, retired,
--      disbanded, on hiatus), each with a reason, a source link and the date
--      it was checked. Moderators write; anyone reads. Feeds F03.
--   2. oracle_evidence   — sourced, dated values for the features that need
--      outside research (tour routing, album cycle, programmer signals...).
--      Moderators write; anyone reads. Feeds every non-computed feature.
--   3. Two new features from the user's model notes: F24 unfinished business
--      (booked for Newport but never got to play it) and F25 programmer signal
--      (Newport's own programmers featured the artist).
--   4. Revised feature computers, backed by the archive itself
--      (2014-2026, billed sets):
--        F01 — appearances fade once an artist has been away 5+ years: the
--              return rate is flat for gaps of 1-5 editions, then drops to
--              ~40% at 6-10 years and ~10% beyond.
--        F21 — regulars (3+ appearances) billed the previous edition returned
--              back-to-back 5.5% of the time vs 9-11% after a 2-5 year gap,
--              so the old "suppress for regulars" rule had it backwards.
--              Full penalty for regulars, half for everyone else.
--        F20 — counts only *unmet* fan demand (requests made after the artist's
--              last Newport set, within 10 years) plus locked bingo picks.
--   5. score_oracle_predictions() — turns the latest snapshot into ranked,
--      tiered rows in predictions, each with a frozen per-feature breakdown.
--   6. Read views for the landing page: v_oracle_board, v_oracle_contributions,
--      v_oracle_ruled_out, v_oracle_features. See docs/07-oracle-data.md.
--
-- NORMALIZATION CONVENTION (unchanged from 0019): snapshot `normalized` is a
-- [0,1] magnitude; the feature's direction and weight apply sign and scale.

-- ---------------------------------------------------------------------------
-- 0. Weights are model inputs: only moderators may change features.
--    (0006 had left prediction_features writable by any signed-in member.)
-- ---------------------------------------------------------------------------
drop policy if exists prediction_features_insert on public.prediction_features;
drop policy if exists prediction_features_update on public.prediction_features;
create policy prediction_features_insert on public.prediction_features for insert
  with check ((select public.is_moderator()));
create policy prediction_features_update on public.prediction_features for update
  using ((select public.is_moderator())) with check ((select public.is_moderator()));

-- Where each feature's value comes from, shown next to its weight.
alter table public.prediction_features add column if not exists data_source text;

insert into public.prediction_features (key, name, weight, direction, description, is_manual) values
  ('F24_unfinished_business', 'Unfinished Business', 6, 'positive',
   'Was booked or announced for a Newport edition but never got to play it (cancelled year, illness, withdrawal).', false),
  ('F25_programmer_signal',   'Programmer Signal',   6, 'positive',
   'Newport''s programmers (Jay Sweet and team) featured or praised the artist on official channels: socials, newsletter, official playlists, interviews.', false)
on conflict (key) do nothing;

-- A null description below keeps the seeded one.
update public.prediction_features
set description = coalesce(v.description, prediction_features.description),
    data_source = v.data_source
from (values
  ('F01_prior_history',
   'Distinct prior editions with a confirmed appearance (any role), log-scaled; fades by half every 4 years once the artist has been away more than 5.',
   'Newport archive: confirmed appearances'),
  ('F02_tour_adjacency',      null, 'Researched evidence: announced tour dates'),
  ('F03_availability_conflict',
   'On the ruled-out register for this edition: booked elsewhere festival weekend, deceased, retired, disbanded or on hiatus. Eliminates the artist from the ranking.',
   'Ruled-out register (moderator-entered, sourced)'),
  ('F04_album_cycle',
   'Album or EP released 0-9 months before the festival (full), 9-12 months (half), or announced for release within 3 months after it.',
   'Researched evidence: release dates'),
  ('F05_booking_agent',       null, 'Researched evidence'),
  ('F06_orbit_centrality',
   'Distinct documented stage-mates in our own sit-in graph.',
   'Newport archive: confirmed sit-in graph'),
  ('F07_label',
   'Shares a label with acts Newport books often.',
   'Researched evidence'),
  ('F08_producer',            null, 'Researched evidence'),
  ('F09_management',          null, 'Researched evidence'),
  ('F10_opened_for',
   'Support slot on a tour by a Newport regular ("folk family").',
   'Researched evidence'),
  ('F11_collaborated_with',
   'New recorded or performed collaboration with a Newport regular.',
   'Researched evidence'),
  ('F12_tiny_desk',           null, 'Researched evidence'),
  ('F13_festival_circuit',    null, 'Researched evidence'),
  ('F14_foundation_ties',     null, 'Researched evidence'),
  ('F15_jazz_overlap',        null, 'Researched evidence'),
  ('F16_geography',
   'Home base in a Newport-heavy scene: Ireland, UK, Australia, Nashville, LA, Brooklyn/NY, North Carolina, Boston/Providence, Austin, Toronto/Montreal, Muscle Shoals/Athens.',
   'Researched evidence'),
  ('F17_style_fit',
   'Multi-label style fit. Only ever adds: folk, Americana, gospel, blues, indie-folk, political song, and the non-traditional acts Newport keeps booking (90s bands, hip hop, African music, Irish/UK/Australian folk, instrumentalists, folk-jazz crossover).',
   'Researched evidence'),
  ('F18_debut_breakout',      null, 'Researched evidence'),
  ('F19_nostalgia',
   'Once-major or pre-2000 act (including 90s bands) that is still touring.',
   'Researched evidence'),
  ('F20_crowd_pick_rate',
   'Unmet fan demand: forum requests made after the artist''s last Newport set (last 10 years), or pick rate on locked Newport Bingo cards (5+ cards), whichever is stronger.',
   'Fan requests + locked Newport Bingo cards'),
  ('F21_recency_cooldown',
   'Billed at the previous edition, so 2027 would be back to back. Full penalty for regulars (3+ appearances), half for others; sit-ins do not count.',
   'Newport archive: previous edition''s bill'),
  ('F22_themed_set_fit',      null, 'Researched evidence'),
  ('F23_white_whale',         null, 'Manual house pick'),
  ('F24_unfinished_business', null, 'Researched evidence: booked but did not play'),
  ('F25_programmer_signal',   null, 'Researched evidence: Newport''s official channels')
) as v(key, description, data_source)
where prediction_features.key = v.key::citext;

-- ---------------------------------------------------------------------------
-- 1. Ruled-out register
-- ---------------------------------------------------------------------------
create type public.oracle_ruled_out_reason as enum
  ('tour_conflict', 'deceased', 'retired', 'disbanded', 'hiatus', 'other');

create table public.oracle_ruled_out (
  id             uuid primary key default gen_random_uuid(),
  artist_id      uuid not null references public.artists(id) on delete cascade,
  -- null = permanent: applies to every future edition (deceased, disbanded).
  edition_id     uuid references public.editions(id) on delete cascade,
  reason         public.oracle_ruled_out_reason not null,
  detail         text not null check (char_length(detail) between 1 and 500),
  conflict_date  date,              -- tour_conflict: the competing booking's date
  conflict_place text check (char_length(conflict_place) <= 200),
  source_url     text not null check (source_url ~* '^https?://'),
  source_title   text check (char_length(source_title) <= 300),
  checked_on     date not null default current_date,
  -- Rulings are withdrawn, never deleted, so post-mortems can see them.
  withdrawn_at   timestamptz,
  withdrawn_note text check (char_length(withdrawn_note) <= 500),
  created_by     uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint tour_conflict_needs_edition_and_date
    check (reason <> 'tour_conflict' or (edition_id is not null and conflict_date is not null)),
  constraint deceased_is_permanent
    check (reason <> 'deceased' or edition_id is null)
);
create index on public.oracle_ruled_out (artist_id);
create index on public.oracle_ruled_out (edition_id);
create index on public.oracle_ruled_out (created_by);
create trigger trg_oracle_ruled_out_updated before update on public.oracle_ruled_out
  for each row execute function public.set_updated_at();

alter table public.oracle_ruled_out enable row level security;
create policy oracle_ruled_out_read on public.oracle_ruled_out for select using (true);
create policy oracle_ruled_out_insert on public.oracle_ruled_out for insert
  with check ((select public.is_moderator()));
create policy oracle_ruled_out_update on public.oracle_ruled_out for update
  using ((select public.is_moderator())) with check ((select public.is_moderator()));
create policy oracle_ruled_out_delete on public.oracle_ruled_out for delete
  using ((select public.is_moderator()));

create or replace function public.oracle_ruled_out_label(p_reason public.oracle_ruled_out_reason)
returns text language sql immutable set search_path = public, pg_temp as $$
  select case p_reason
    when 'tour_conflict' then 'Booked elsewhere festival weekend'
    when 'deceased'      then 'Deceased'
    when 'retired'       then 'Retired'
    when 'disbanded'     then 'Disbanded'
    when 'hiatus'        then 'On hiatus'
    else 'Unavailable'
  end
$$;

-- ---------------------------------------------------------------------------
-- 2. Sourced evidence for researched features
-- ---------------------------------------------------------------------------
create table public.oracle_evidence (
  id             uuid primary key default gen_random_uuid(),
  artist_id      uuid not null references public.artists(id) on delete cascade,
  edition_id     uuid not null default public.oracle_target_edition()
                 references public.editions(id) on delete cascade,
  feature_key    citext not null references public.prediction_features(key)
                 on update cascade on delete cascade,
  strength       numeric(5,4) not null check (strength > 0 and strength <= 1),
  explanation    text not null check (char_length(explanation) between 1 and 300),
  observed_on    date,              -- date of the fact itself (release, show, post)
  source_url     text not null check (source_url ~* '^https?://'),
  source_title   text check (char_length(source_title) <= 300),
  checked_on     date not null default current_date,  -- point-in-time as-of
  retracted_at   timestamptz,
  retracted_note text check (char_length(retracted_note) <= 500),
  created_by     uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  -- These are computed from the database; evidence would double-count them.
  constraint evidence_not_for_computed_features check (feature_key not in
    ('F01_prior_history', 'F03_availability_conflict', 'F06_orbit_centrality',
     'F20_crowd_pick_rate', 'F21_recency_cooldown'))
);
create index on public.oracle_evidence (artist_id);
create index on public.oracle_evidence (edition_id, feature_key);
create index on public.oracle_evidence (feature_key);
create index on public.oracle_evidence (created_by);
create trigger trg_oracle_evidence_updated before update on public.oracle_evidence
  for each row execute function public.set_updated_at();

alter table public.oracle_evidence enable row level security;
create policy oracle_evidence_read on public.oracle_evidence for select using (true);
create policy oracle_evidence_insert on public.oracle_evidence for insert
  with check ((select public.is_moderator()));
create policy oracle_evidence_update on public.oracle_evidence for update
  using ((select public.is_moderator())) with check ((select public.is_moderator()));
create policy oracle_evidence_delete on public.oracle_evidence for delete
  using ((select public.is_moderator()));

-- ---------------------------------------------------------------------------
-- 3. Predictions carry their own explanation, frozen at scoring time.
-- ---------------------------------------------------------------------------
alter table public.predictions
  add column if not exists breakdown jsonb not null default '[]'::jsonb,
  add column if not exists summary   text,
  add column if not exists scored_at timestamptz not null default now();
alter table public.predictions drop constraint if exists predictions_tier_check;
alter table public.predictions add constraint predictions_tier_check
  check (tier in ('lock', 'likely', 'longshot', 'dark_horse', 'ruled_out'));

-- ---------------------------------------------------------------------------
-- 4. Snapshot writer, revised. Same signature and contract as 0019/0020.
-- ---------------------------------------------------------------------------
create or replace function public.take_oracle_snapshot(p_as_of date default current_date)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_edition   uuid := public.oracle_target_edition();
  v_year      int;
  v_prev_year int;
  v_written   int;
begin
  if v_edition is null then
    raise notice 'take_oracle_snapshot: no upcoming edition to predict; nothing written';
    return 0;
  end if;
  select year into v_year from editions where id = v_edition;
  select max(year) into v_prev_year
  from editions where year < v_year and not coalesce(is_cancelled, false);

  -- A same-day re-run replaces that day's snapshot, so withdrawn rulings and
  -- retracted evidence disappear instead of lingering.
  delete from artist_feature_snapshots where edition_id = v_edition and as_of = p_as_of;

  insert into artist_feature_snapshots
    (artist_id, edition_id, as_of, feature_key, raw_value, normalized, explanation)
  with
  app as (
    select distinct artist_id, edition_year, role, event_kind
    from v_artist_appearances
    where status = 'confirmed' and edition_year < v_year
  ),
  hist as (
    select artist_id,
           count(distinct edition_year) as n_prior,
           max(edition_year)            as last_year,
           bool_or(edition_year = v_prev_year and role = 'billed'
                   and event_kind = 'main_stage_day') as billed_prev
    from app group by artist_id
  ),
  f01 as (
    select artist_id, n_prior, last_year,
           least(1.0, ln((1 + n_prior)::numeric) / ln(16::numeric)) as count_part,
           case when v_year - last_year <= 5 then 1.0
                else power(0.5, (v_year - last_year - 5) / 4.0) end as recency
    from hist
  ),
  f06 as (
    select artist_id, count(distinct partner) as degree
    from (
      select guest_artist_id as artist_id, host_artist_id as partner from v_sit_in_graph
      union
      select host_artist_id  as artist_id, guest_artist_id as partner from v_sit_in_graph
    ) e
    group by artist_id
  ),
  f20_forum as (
    select d.artist_id, sum(d.demand_count)::numeric as demand, max(d.festival_year) as latest
    from v_artist_demand d
    left join hist h on h.artist_id = d.artist_id
    where d.festival_year >= v_year - 10
      and d.festival_year > coalesce(h.last_year, 0)
    group by d.artist_id
    having sum(d.demand_count) > 0
  ),
  f20_bingo as (
    select artist_id, picks, total_cards, pick_rate
    from v_bingo_pick_rate
    where edition_id = v_edition and total_cards >= 5
  ),
  f20 as (
    select artist_id, fo.demand, fo.latest, b.picks, b.total_cards, b.pick_rate,
           greatest(coalesce(fo.demand / nullif(max(fo.demand) over (), 0), 0),
                    coalesce(b.pick_rate / nullif(max(b.pick_rate) over (), 0), 0)) as norm
    from f20_forum fo full join f20_bingo b using (artist_id)
  ),
  f03 as (
    select distinct on (r.artist_id)
           r.artist_id, r.id, r.reason, r.detail, r.source_url, r.source_title,
           r.checked_on, r.conflict_date, r.conflict_place, (r.edition_id is null) as permanent,
           count(*) over (partition by r.artist_id) as n
    from oracle_ruled_out r
    where (r.edition_id = v_edition or r.edition_id is null)
      and r.checked_on <= p_as_of
      and (r.withdrawn_at is null or r.withdrawn_at::date > p_as_of)
    order by r.artist_id, r.checked_on desc, r.created_at desc
  ),
  ev as (
    select e.*, row_number() over (partition by e.artist_id, e.feature_key
                                   order by e.strength desc, e.checked_on desc, e.id) as rn
    from oracle_evidence e
    join prediction_features f on f.key = e.feature_key and f.is_active
    where e.edition_id = v_edition
      and e.checked_on <= p_as_of
      and (e.retracted_at is null or e.retracted_at::date > p_as_of)
  ),
  -- Correlated evidence (same rule as lib/surprise.ts): the strongest item
  -- carries the feature, each further item closes 20% of its share of the gap.
  --   s = 1 - (1 - s_max) * PRODUCT over the rest of (1 - 0.2 * s_i)
  ev_agg as (
    select artist_id, feature_key, count(*) as n,
           1 - (1 - max(strength) filter (where rn = 1))
             * coalesce(exp(sum(ln(1 - 0.2 * strength)) filter (where rn > 1)), 1) as strength,
           max(explanation) filter (where rn = 1) as top_explanation,
           jsonb_agg(jsonb_build_object(
             'url', source_url, 'title', source_title, 'observed_on', observed_on,
             'checked_on', checked_on, 'strength', strength, 'explanation', explanation)
             order by rn) as sources
    from ev group by artist_id, feature_key
  )
  select artist_id, v_edition, p_as_of, feature_key, raw_value, normalized, explanation
  from (
    select artist_id,
           'F01_prior_history'::citext as feature_key,
           jsonb_build_object('appearances', n_prior, 'last_year', last_year,
                              'count_part', round(count_part, 4),
                              'recency', round(recency, 4)) as raw_value,
           round(count_part * recency, 4) as normalized,
           n_prior::text || ' prior appearance' || case when n_prior = 1 then '' else 's' end
             || ', last ' || last_year::text
             || case when recency < 1
                     then ' (faded to ' || round(recency * 100)::text || '% after '
                          || (v_year - last_year)::text || ' years away)'
                     else '' end as explanation
    from f01
    where round(count_part * recency, 4) > 0

    union all
    select artist_id, 'F21_recency_cooldown'::citext,
           jsonb_build_object('billed_previous_edition', v_prev_year, 'appearances', n_prior),
           case when n_prior >= 3 then 1.0000 else 0.5000 end,
           'Billed in ' || v_prev_year::text || ', so ' || v_year::text || ' would be back to back'
             || case when n_prior >= 3 then ' (full penalty for regulars)'
                     else ' (half penalty, 1-2 appearances)' end
    from hist
    where billed_prev

    union all
    select artist_id, 'F06_orbit_centrality'::citext,
           jsonb_build_object('degree', degree),
           round(least(1.0, ln((1 + degree)::numeric) / ln(26::numeric)), 4),
           'Shared a Newport stage with ' || degree::text || ' documented collaborator'
             || case when degree = 1 then '' else 's' end
    from f06
    where degree > 0

    union all
    select artist_id, 'F20_crowd_pick_rate'::citext,
           jsonb_build_object('unmet_requests', demand, 'latest_request_year', latest,
                              'bingo_picks', picks, 'bingo_cards', total_cards,
                              'bingo_pick_rate', round(pick_rate, 4)),
           round(least(1.0, norm), 4),
           concat_ws('; ',
             case when demand > 0 then demand::bigint::text || ' fan request'
                  || case when demand = 1 then '' else 's' end || ' since their last Newport set' end,
             case when picks > 0 then 'on ' || picks::text || ' of ' || total_cards::text
                  || ' locked bingo cards' end)
    from f20
    where norm > 0

    union all
    select artist_id, 'F03_availability_conflict'::citext,
           jsonb_build_object('ruling_id', id, 'reason', reason, 'permanent', permanent,
                              'conflict_date', conflict_date, 'conflict_place', conflict_place,
                              'rulings', n,
                              'sources', jsonb_build_array(jsonb_build_object(
                                 'url', source_url, 'title', source_title,
                                 'checked_on', checked_on))),
           1.0000,
           'Ruled out — ' || public.oracle_ruled_out_label(reason) || ': ' || detail
    from f03

    union all
    select artist_id, feature_key,
           jsonb_build_object('items', n, 'sources', sources),
           round(least(1.0, strength), 4),
           top_explanation || case when n > 1 then ' (+' || (n - 1)::text || ' more)' else '' end
    from ev_agg
  ) rows;

  get diagnostics v_written = row_count;
  return v_written;
end;
$$;

revoke all on function public.take_oracle_snapshot(date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Scoring: snapshot -> ranked, tiered, explained predictions.
--
--   score         = SUM(weight * normalized * sign)   (sign -1 for negatives)
--   rank          = competition rank by score; ruled-out artists rank last
--   tier          ruled_out  — on the register (F03): eliminated, whatever the score
--                 lock       — rank <= 15 AND 2+ Newport appearances AND a
--                              current-cycle signal (F02 routing, F04 album,
--                              F13 circuit, F25 programmer): history plus a
--                              reason this year, never one data point alone
--                 likely     — rank <= 60 (a typical bill is 45-75 acts)
--                 longshot   — rank <= 150
--                 dark_horse — rank <= 300
--                 null       — unranked tail, or score <= 0
--   probability   stays null until two cycles of outcomes allow calibration.
-- ---------------------------------------------------------------------------
create or replace function public.score_oracle_predictions(
  p_as_of date default null,
  p_model_version text default 'oracle-0.1')
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_edition uuid := public.oracle_target_edition();
  v_as_of   date;
  v_written int;
begin
  if v_edition is null then
    raise notice 'score_oracle_predictions: no upcoming edition; nothing scored';
    return 0;
  end if;
  select max(as_of) into v_as_of from artist_feature_snapshots
  where edition_id = v_edition and as_of <= coalesce(p_as_of, current_date);
  if v_as_of is null then
    raise notice 'score_oracle_predictions: no snapshot yet; run take_oracle_snapshot() first';
    return 0;
  end if;

  delete from predictions
  where edition_id = v_edition and as_of = v_as_of and model_version = p_model_version;

  insert into predictions
    (artist_id, edition_id, as_of, model_version, score, rank, probability, tier,
     breakdown, summary, scored_at)
  with c as (
    select s.artist_id, f.key::text as fkey, f.name, f.weight, f.direction, f.data_source,
           s.normalized, s.explanation, s.raw_value,
           round(f.weight * s.normalized
                 * case when f.direction = 'negative' then -1 else 1 end, 4) as contribution
    from artist_feature_snapshots s
    join prediction_features f on f.key = s.feature_key and f.is_active
    where s.edition_id = v_edition and s.as_of = v_as_of and s.normalized <> 0
  ),
  a as (
    select artist_id,
           sum(contribution) as score,
           bool_or(fkey = 'F03_availability_conflict' and normalized >= 1) as ruled_out,
           bool_or(fkey in ('F02_tour_adjacency', 'F04_album_cycle',
                            'F13_festival_circuit', 'F25_programmer_signal')
                   and contribution > 0) as cycle_signal,
           coalesce(max((raw_value ->> 'appearances')::int)
                    filter (where fkey = 'F01_prior_history'), 0) as appearances,
           jsonb_agg(jsonb_build_object(
             'feature', fkey, 'name', name, 'weight', weight, 'direction', direction,
             'value', normalized, 'contribution', contribution,
             'explanation', explanation, 'basis', data_source,
             'sources', raw_value -> 'sources', 'raw', raw_value)
             order by abs(contribution) desc, fkey) as breakdown,
           array_to_string(
             (array_agg(explanation order by abs(contribution) desc, fkey))[1:3], ' · ') as summary
    from c group by artist_id
  ),
  r as (
    select a.*, rank() over (order by ruled_out, score desc) as rnk from a
  )
  select artist_id, v_edition, v_as_of, p_model_version, round(score, 4), rnk, null,
         case when ruled_out then 'ruled_out'
              when score <= 0 then null
              when rnk <= 15 and cycle_signal and appearances >= 2 then 'lock'
              when rnk <= 60 then 'likely'
              when rnk <= 150 then 'longshot'
              when rnk <= 300 then 'dark_horse'
         end,
         breakdown, summary, now()
  from r;

  get diagnostics v_written = row_count;
  return v_written;
end;
$$;

revoke all on function public.score_oracle_predictions(date, text) from public, anon, authenticated;

-- Weekly job body: snapshot, then score it.
create or replace function public.run_oracle_weekly()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_snap int; v_pred int;
begin
  v_snap := public.take_oracle_snapshot();
  v_pred := public.score_oracle_predictions();
  return jsonb_build_object('snapshot_rows', v_snap, 'predictions', v_pred);
end;
$$;

revoke all on function public.run_oracle_weekly() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Read views for the site (security_invoker: the caller's RLS applies;
--    every underlying table is public-read).
-- ---------------------------------------------------------------------------

-- Active rulings that apply to the edition being predicted.
create view public.v_oracle_ruled_out with (security_invoker = true) as
select r.id,
       r.artist_id,
       a.name  as artist_name,
       a.slug  as artist_slug,
       ed.year as edition_year,           -- null = permanent
       (r.edition_id is null) as is_permanent,
       r.reason,
       public.oracle_ruled_out_label(r.reason) as reason_label,
       r.detail,
       r.conflict_date,
       r.conflict_place,
       r.source_url,
       r.source_title,
       r.checked_on,
       r.created_at
from public.oracle_ruled_out r
join public.artists a on a.id = r.artist_id
left join public.editions ed on ed.id = r.edition_id
where r.withdrawn_at is null
  and (r.edition_id is null or r.edition_id = public.oracle_target_edition());

-- The current board: newest scoring run for the edition being predicted.
create view public.v_oracle_board with (security_invoker = true) as
with latest as (
  select p.edition_id, p.as_of, p.model_version
  from public.predictions p
  where p.edition_id = public.oracle_target_edition()
  order by p.as_of desc, p.scored_at desc
  limit 1
)
select ed.year as edition_year,
       p.as_of,
       p.model_version,
       p.scored_at,
       p.rank,
       p.tier,
       p.score,
       p.probability,
       p.summary,
       p.breakdown,
       a.id    as artist_id,
       a.name  as artist_name,
       a.slug  as artist_slug,
       a.image_url,
       a.is_newport_alum,
       exists (select 1 from public.lineup_announcements la
               where la.edition_id = p.edition_id and la.artist_id = p.artist_id) as is_announced,
       -- Live: a ruling entered since the last scoring run shows immediately.
       ro.reason       as ruled_out_reason,
       ro.reason_label as ruled_out_label,
       ro.detail       as ruled_out_detail,
       (ro.id is not null or coalesce(p.tier = 'ruled_out', false)) as is_ruled_out
from public.predictions p
join latest l on l.edition_id = p.edition_id and l.as_of = p.as_of
             and l.model_version = p.model_version
join public.artists a  on a.id = p.artist_id
join public.editions ed on ed.id = p.edition_id
left join lateral (
  select v.id, v.reason, v.reason_label, v.detail
  from public.v_oracle_ruled_out v
  where v.artist_id = p.artist_id
  order by v.checked_on desc
  limit 1
) ro on true;

-- One row per (artist, feature) on the current board: the "why" table.
create view public.v_oracle_contributions with (security_invoker = true) as
select b.edition_year, b.as_of, b.model_version,
       b.artist_id, b.artist_name, b.artist_slug, b.rank, b.tier,
       x.feature      as feature_key,
       x.name         as feature_name,
       x.weight,
       x.direction,
       x.value,
       x.contribution,
       x.explanation,
       x.basis,
       x.sources
from public.v_oracle_board b
cross join lateral jsonb_to_recordset(b.breakdown) as x(
  feature text, name text, weight numeric, direction text, value numeric,
  contribution numeric, explanation text, basis text, sources jsonb);

-- The weights panel: every feature, its weight, and whether it is live yet.
create view public.v_oracle_features with (security_invoker = true) as
with latest as (
  select max(as_of) as as_of from public.artist_feature_snapshots
  where edition_id = public.oracle_target_edition()
),
counts as (
  select s.feature_key, count(*) as artists
  from public.artist_feature_snapshots s, latest
  where s.edition_id = public.oracle_target_edition() and s.as_of = latest.as_of
  group by s.feature_key
)
select f.key as feature_key,
       f.name,
       f.description,
       f.weight,
       f.direction,
       case when f.direction = 'negative' then -f.weight else f.weight end as signed_weight,
       f.is_manual,
       f.is_active,
       f.data_source,
       coalesce(c.artists, 0) as artists_with_signal,
       (coalesce(c.artists, 0) > 0) as is_live,
       (select as_of from latest) as as_of
from public.prediction_features f
left join counts c on c.feature_key = f.key
order by f.key;

-- ---------------------------------------------------------------------------
-- 7. Weekly cron now snapshots AND scores. Same job name, so pg_cron updates
--    the existing job in place. Skipped where pg_cron is unavailable.
-- ---------------------------------------------------------------------------
do $$
begin
  perform cron.schedule('oracle-weekly-snapshot', '7 9 * * 1',
                        $cmd$select public.run_oracle_weekly();$cmd$);
exception when others then
  raise warning 'pg_cron not updated (%). Schedule public.run_oracle_weekly() weekly instead.', sqlerrm;
end $$;

-- 8. Score now, so the board is not a week away.
select public.run_oracle_weekly();
