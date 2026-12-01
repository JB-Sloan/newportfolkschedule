-- 0031_oracle_appearances.sql
-- Fix: the Oracle counted only appearances with a performance row, so 46
-- billed sets were invisible to it and several returning artists were
-- flagged as first-timers (reported 2026-12-01 by the landing-page
-- session: Kurt Vile 2014, Watkins Family Hour 2014, Alone & Together 2017,
-- Brad Cook 2025; also Nathaniel Rateliff 2015/16/21/22, The Lumineers 2013).
--
-- v_oracle_appearances is the model's single source of Newport history:
--   performance   confirmed performances (v_artist_appearances)
--   set billing   sets billed to an artist that have no billed performance
--   name match    unlinked sets (no billed_artist_id, no performance) whose
--                 billed name, or its lead act, equals an artist's name
--                 exactly after normalization: "Kurt Vile and the Violators"
--                 -> Kurt Vile; "Iron & Wine and Ben Bridwell" -> Iron & Wine;
--                 "Mister Romantic (John C. Reilly)" -> John C. Reilly.
--                 22 of 27 unlinked sets match; collaborations like
--                 "case/lang/veirs" stay unmatched. No fuzzy matching.
-- take_oracle_snapshot() and oracle_newcomer_share() now read it.

create or replace function public.oracle_norm_name(t text)
returns text language sql immutable set search_path = public, pg_temp as $$
  select trim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    lower(coalesce(t, '')), '&', ' and ', 'g'), '[^a-z0-9 ]', '', 'g'), '^the ', ''), '\s+', ' ', 'g'))
$$;

create view public.v_oracle_appearances with (security_invoker = true) as
with set_info as (
  select s.id as set_id, s.billed_name, s.billed_artist_id, ed.year as edition_year,
         e.kind::text as event_kind,
         exists (select 1 from public.performances p
                 where p.set_id = s.id and p.role = 'billed') as has_billed_perf
  from public.sets s
  join public.events e on e.id = s.event_id
  join public.editions ed on ed.id = e.edition_id
),
unlinked as (
  select * from set_info where billed_artist_id is null and not has_billed_perf
),
cand as (
  select u.set_id, u.edition_year, u.event_kind, c.ord, public.oracle_norm_name(c.txt) as n
  from unlinked u,
  lateral (values (1, u.billed_name),
                  (2, split_part(u.billed_name, ' and the ', 1)),
                  (3, split_part(u.billed_name, ' and ', 1)),
                  (4, split_part(u.billed_name, ' & ', 1)),
                  (5, substring(u.billed_name from '\(([^)]+)\)'))) c(ord, txt)
  where c.txt is not null and c.txt <> ''
),
name_match as (
  select distinct on (cand.set_id) cand.set_id, a.id as artist_id, cand.edition_year, cand.event_kind
  from cand join public.artists a on public.oracle_norm_name(a.name) = cand.n
  order by cand.set_id, cand.ord, a.id
)
select artist_id, edition_year, role::text as role, event_kind::text as event_kind, 'performance'::text as basis
from public.v_artist_appearances
where status = 'confirmed'
union
select billed_artist_id, edition_year, 'billed', event_kind, 'set billing'
from set_info
where billed_artist_id is not null and not has_billed_perf
union
select artist_id, edition_year, 'billed', event_kind, 'name match'
from name_match;

create or replace function public.oracle_newcomer_share(p_year int)
returns numeric
language sql stable set search_path = public, pg_temp as $$
  with first as (
    select artist_id, min(edition_year) as fy
    from v_oracle_appearances group by artist_id
  ),
  billed as (
    select distinct edition_year as y, artist_id
    from v_oracle_appearances
    where role = 'billed' and event_kind = 'main_stage_day'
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
    from v_oracle_appearances
    where edition_year < v_year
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

select public.run_oracle_weekly();
