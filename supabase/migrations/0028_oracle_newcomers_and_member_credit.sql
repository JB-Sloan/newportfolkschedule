-- 0028_oracle_newcomers_and_member_credit.sql
-- Three changes the site owner asked for (2026-11-29/12-01), all checked
-- against the archive:
--
-- 1. Bands get HALF CREDIT for Newport editions in which a current member
--    played their own billed set and the band did not (F01). Memberships
--    come from artist_memberships (sourced rows, see 0029).
--
-- 2. FIRST-TIMERS get their own share of the projected lineup. Across 2014-
--    2026, 50-76% of each year's billed acts were Newport debuts (median
--    ~60%), yet a history-weighted score can never rank them. The board now
--    has two pools: returning artists and first-timers (no Newport history,
--    own or via members). The 60 "likely" slots split by the archive's
--    median first-timer share over the last ten editions, minus anyone
--    already confirmed in that pool. A first-timer needs real 2027 evidence
--    to be called likely: a tour date that puts them near Newport with a
--    festival day free (F02), a Newport programmer signal (F25), or two
--    positive signals including a current-cycle one.
--
-- 3. F26 "Retired from touring": a penalty, not a ruling. Retired legends
--    still turn up at Newport (Joan Baez retired in 2019 and played 2024).
--
-- Board order is now by tier, then score: lock, likely, longshot,
-- dark horse, unranked, ruled out. pool_rank is the rank within a pool.

-- ---------------------------------------------------------------------------
-- 1. Features
-- ---------------------------------------------------------------------------
insert into public.prediction_features (key, name, weight, direction, description, is_manual, data_source)
values ('F26_retired_from_touring', 'Retired From Touring', 5, 'negative',
        'Has announced retirement from touring but still makes special appearances. A penalty, not a ruling: Newport is where retired legends still turn up.',
        false, 'Researched evidence: the artist''s own announcement')
on conflict (key) do nothing;

update public.prediction_features
set description = 'Distinct prior editions with a confirmed appearance (any role), log-scaled, plus half credit for each edition where a current member played their own billed set and the band did not. Fades by half every 4 years once the artist has been away more than 5.'
where key = 'F01_prior_history';

update public.prediction_features
set description = 'Tour routing puts the artist near Newport around festival weekend with a day free: a show within ~200 miles and 3 days of Jul 23-25 with at least one festival day open (full), or within ~500 miles and 10 days (partial).'
where key = 'F02_tour_adjacency';

-- ---------------------------------------------------------------------------
-- 2. The archive's first-timer share: median, over the last ten held
--    editions before p_year, of (Newport debuts / billed main-stage acts).
-- ---------------------------------------------------------------------------
create or replace function public.oracle_newcomer_share(p_year int)
returns numeric
language sql stable set search_path = public, pg_temp as $$
  with first as (
    select artist_id, min(edition_year) as fy
    from v_artist_appearances where status = 'confirmed' group by artist_id
  ),
  billed as (
    select distinct edition_year as y, artist_id
    from v_artist_appearances
    where role = 'billed' and event_kind = 'main_stage_day' and status = 'confirmed'
  ),
  yrs as (
    select year from editions
    where year < p_year and not coalesce(is_cancelled, false)
      and exists (select 1 from billed b where b.y = editions.year)
    order by year desc limit 10
  ),
  per as (
    select b.y, avg((f.fy = b.y)::int)::numeric as share
    from billed b join first f using (artist_id)
    where b.y in (select year from yrs)
    group by b.y
  )
  select coalesce(round(percentile_cont(0.5) within group (order by share)::numeric, 3), 0.6) from per
$$;

-- ---------------------------------------------------------------------------
-- 3. Snapshot writer: F01 with member credit. Otherwise as in 0024.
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
  -- Editions where a current member played their own billed set and the
  -- band itself did not appear: half credit each.
  member_ed as (
    select m.group_id as artist_id, a.edition_year,
           string_agg(distinct p.name, ', ') as names
    from artist_memberships m
    join artists p on p.id = m.person_id
    join app a on a.artist_id = m.person_id and a.role = 'billed' and a.event_kind = 'main_stage_day'
    where m.is_current and not m.is_touring_only
      and a.edition_year >= coalesce(m.started_year, 0)
      and (m.ended_year is null or a.edition_year <= m.ended_year)
      and not exists (select 1 from app o where o.artist_id = m.group_id and o.edition_year = a.edition_year)
    group by m.group_id, a.edition_year
  ),
  member_credit as (
    select artist_id, count(*) as n_member, max(edition_year) as last_member,
           string_agg(edition_year::text || ' (' || names || ')', ', ' order by edition_year) as detail
    from member_ed group by artist_id
  ),
  f01 as (
    select coalesce(h.artist_id, mc.artist_id) as artist_id,
           coalesce(h.n_prior, 0) as n_prior, h.last_year,
           coalesce(mc.n_member, 0) as n_member, mc.detail as member_detail,
           coalesce(h.n_prior, 0) + 0.5 * coalesce(mc.n_member, 0) as n_eff,
           greatest(h.last_year, mc.last_member) as last_any
    from hist h full join member_credit mc on mc.artist_id = h.artist_id
  ),
  f01n as (
    select f01.*,
           least(1.0, ln((1 + n_eff)::numeric) / ln(16::numeric)) as count_part,
           case when v_year - last_any <= 5 then 1.0
                else power(0.5, (v_year - last_any - 5) / 4.0) end as recency
    from f01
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
                              'member_editions', n_member, 'member_detail', member_detail,
                              'effective_appearances', n_eff, 'last_any', last_any,
                              'count_part', round(count_part, 4),
                              'recency', round(recency, 4)) as raw_value,
           round(count_part * recency, 4) as normalized,
           concat_ws(' + ',
             case when n_prior > 0 then n_prior::text || ' prior appearance'
                  || case when n_prior = 1 then '' else 's' end || ', last ' || last_year::text end,
             case when n_member > 0 then n_member::text || ' member edition'
                  || case when n_member = 1 then '' else 's' end || ' at half credit: ' || member_detail end)
             || case when recency < 1
                     then ' (faded to ' || round(recency * 100)::text || '% after '
                          || (v_year - last_any)::text || ' years away)'
                     else '' end as explanation
    from f01n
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
-- 4. Predictions: pools.
-- ---------------------------------------------------------------------------
alter table public.predictions
  add column if not exists is_newcomer boolean not null default false,
  add column if not exists pool_rank int;

-- ---------------------------------------------------------------------------
-- 5. Scoring with two pools.
--
--   pools      returning = has an F01 value (own or member history)
--              first-timer = no Newport history at all
--   slots      likely = 60 per edition; first-timer share = median of the
--              last ten editions; each pool's slots shrink by its locks
--   tier       lock       confirmed (announced or sourced statement)
--              ruled_out  on the register and not confirmed
--              returning:   pool rank <= returning slots -> likely;
--                           <= 60 -> longshot; <= 150 -> dark_horse
--              first-timer: needs F02 or F25, or 2+ positive signals with a
--                           current-cycle one, for likely (up to its slots);
--                           any current-cycle signal -> longshot;
--                           otherwise dark_horse
--   rank       board position: tier order, then score
-- ---------------------------------------------------------------------------
create or replace function public.score_oracle_predictions(
  p_as_of date default null,
  p_model_version text default 'oracle-0.2')
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_edition uuid := public.oracle_target_edition();
  v_year    int;
  v_as_of   date;
  v_share   numeric;
  v_new     int;
  v_ret     int;
  v_written int;
begin
  if v_edition is null then
    raise notice 'score_oracle_predictions: no upcoming edition; nothing scored';
    return 0;
  end if;
  select year into v_year from editions where id = v_edition;
  select max(as_of) into v_as_of from artist_feature_snapshots
  where edition_id = v_edition and as_of <= coalesce(p_as_of, current_date);
  if v_as_of is null then
    raise notice 'score_oracle_predictions: no snapshot yet; run take_oracle_snapshot() first';
    return 0;
  end if;

  v_share := public.oracle_newcomer_share(v_year);
  v_new   := round(60 * v_share);
  v_ret   := 60 - v_new;

  delete from predictions
  where edition_id = v_edition and as_of = v_as_of and model_version = p_model_version;

  insert into predictions
    (artist_id, edition_id, as_of, model_version, score, rank, probability, tier,
     breakdown, summary, scored_at, is_confirmed, confirmation, is_newcomer, pool_rank)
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
           bool_or(fkey = 'F01_prior_history') as has_history,
           bool_or(fkey in ('F02_tour_adjacency', 'F04_album_cycle',
                            'F13_festival_circuit', 'F25_programmer_signal')
                   and contribution > 0) as cycle_signal,
           bool_or((fkey = 'F02_tour_adjacency' and normalized >= 0.6)
                   or (fkey = 'F25_programmer_signal' and contribution > 0)) as strong_signal,
           count(*) filter (where contribution > 0) as n_positive,
           jsonb_agg(jsonb_build_object(
             'feature', fkey, 'name', name, 'weight', weight, 'direction', direction,
             'value', normalized, 'contribution', contribution,
             'explanation', explanation, 'basis', data_source,
             'sources', raw_value -> 'sources', 'raw', raw_value)
             order by abs(contribution) desc, fkey) as breakdown,
           array_agg(explanation order by abs(contribution) desc, fkey) as reasons
    from c group by artist_id
  ),
  conf as (
    select * from public.oracle_confirmed_as_of(v_edition, v_as_of)
  ),
  u as (
    select coalesce(a.artist_id, conf.artist_id) as artist_id,
           coalesce(a.score, 0) as score,
           coalesce(a.ruled_out, false) and conf.artist_id is null as ruled_out,
           conf.artist_id is not null as confirmed,
           not coalesce(a.has_history, false) as newcomer,
           coalesce(a.cycle_signal, false) as cycle_signal,
           coalesce(a.strong_signal, false) as strong_signal,
           coalesce(a.n_positive, 0) as n_positive,
           conf.kind, conf.detail, conf.source_url, conf.source_title, conf.confirmed_on,
           coalesce(a.breakdown, '[]'::jsonb) as breakdown,
           coalesce(a.reasons, '{}'::text[]) as reasons
    from a full join conf on conf.artist_id = a.artist_id
  ),
  slots as (
    select greatest(0, v_ret - count(*) filter (where confirmed and not newcomer)) as ret_open,
           greatest(0, v_new - count(*) filter (where confirmed and newcomer))     as new_open
    from u
  ),
  -- Live candidates: not confirmed, not ruled out, with a positive score.
  live as (
    select u.*,
           (u.newcomer and (u.strong_signal or (u.n_positive >= 2 and u.cycle_signal))) as new_eligible
    from u where not confirmed and not ruled_out and score > 0
  ),
  pr as (
    select live.artist_id,
           case when newcomer
                then rank() over (partition by newcomer order by new_eligible desc, score desc)
                else rank() over (partition by newcomer order by score desc) end as pool_rank,
           new_eligible
    from live
  ),
  t as (
    select u.*, pr.pool_rank,
           case when u.confirmed then 'lock'
                when u.ruled_out then 'ruled_out'
                when u.score <= 0 then null
                when not u.newcomer then
                  case when pr.pool_rank <= s.ret_open then 'likely'
                       when pr.pool_rank <= 60 then 'longshot'
                       when pr.pool_rank <= 150 then 'dark_horse' end
                else
                  case when pr.new_eligible and pr.pool_rank <= s.new_open then 'likely'
                       when u.cycle_signal then 'longshot'
                       else 'dark_horse' end
           end as tier
    from u cross join slots s
    left join pr on pr.artist_id = u.artist_id
  ),
  r as (
    select t.*,
           rank() over (order by case tier when 'lock' then 0 when 'likely' then 1
                                           when 'longshot' then 2 when 'dark_horse' then 3
                                           when 'ruled_out' then 5 else 4 end,
                                 score desc) as rnk
    from t
  )
  select artist_id, v_edition, v_as_of, p_model_version, round(score, 4), rnk, null, tier,
         breakdown,
         array_to_string(
           case when confirmed
                then array_prepend(case kind when 'announced' then detail
                                             else 'Confirmed: ' || detail end,
                                   reasons[1:2])
                else reasons[1:3] end, ' · '),
         now(),
         confirmed,
         case when confirmed then jsonb_build_object(
           'kind', kind, 'detail', detail, 'source_url', source_url,
           'source_title', source_title, 'confirmed_on', confirmed_on) end,
         newcomer,
         pool_rank
  from r;

  get diagnostics v_written = row_count;
  return v_written;
end;
$$;

revoke all on function public.score_oracle_predictions(date, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Views: the board gains is_newcomer + pool_rank (appended); v_oracle_meta
--    gives the page its slot counts.
-- ---------------------------------------------------------------------------
create or replace view public.v_oracle_board with (security_invoker = true) as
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
       ro.reason       as ruled_out_reason,
       ro.reason_label as ruled_out_label,
       ro.detail       as ruled_out_detail,
       ((ro.id is not null or coalesce(p.tier = 'ruled_out', false))
        and not (cf.artist_id is not null or p.is_confirmed)) as is_ruled_out,
       (cf.artist_id is not null or p.is_confirmed) as is_confirmed,
       coalesce(cf.detail, p.confirmation ->> 'detail')         as confirmation_detail,
       coalesce(cf.source_url, p.confirmation ->> 'source_url') as confirmation_source_url,
       p.is_newcomer,
       p.pool_rank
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
) ro on true
left join public.v_oracle_confirmed cf on cf.artist_id = p.artist_id;

create view public.v_oracle_meta with (security_invoker = true) as
with b as (select * from public.v_oracle_board),
s as (select public.oracle_newcomer_share((select max(edition_year) from b)) as share)
select (select max(edition_year) from b) as edition_year,
       (select max(as_of) from b)        as as_of,
       s.share                           as newcomer_share,
       60                                as likely_slots,
       round(60 * s.share)::int          as newcomer_slots,
       60 - round(60 * s.share)::int     as returning_slots,
       (select count(*) from b where tier = 'likely' and is_newcomer)     as newcomers_likely,
       (select count(*) from b where tier = 'likely' and not is_newcomer) as returning_likely,
       (select count(*) from b where is_confirmed and is_newcomer)        as newcomers_confirmed,
       (select count(*) from b where is_confirmed and not is_newcomer)    as returning_confirmed,
       (select count(*) from b where is_newcomer and not is_ruled_out)    as newcomers_tracked
from s;
