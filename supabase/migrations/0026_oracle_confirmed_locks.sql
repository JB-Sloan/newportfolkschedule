-- 0026_oracle_confirmed_locks.sql
-- "Lock" now means confirmed, not predicted.
--
-- The site owner reserved the word: an artist is a lock only once they are
-- announced for the edition (an official wave, recorded at /moderate/waves in
-- lineup_announcements) or have publicly stated they will be there (a sourced
-- row in the new oracle_confirmations register). The model's own ranking
-- never produces a lock; its strongest predictions top out at "likely".
--
-- Board order: confirmed artists first, then live candidates by score, then
-- ruled-out artists. A confirmation outranks a ruling (an announcement is the
-- stronger fact); moderators should then withdraw the stale ruling.

-- ---------------------------------------------------------------------------
-- 1. Confirmations register: sourced statements that an artist will play.
--    Official announcements need no row here; they come from
--    lineup_announcements automatically.
-- ---------------------------------------------------------------------------
create table public.oracle_confirmations (
  id             uuid primary key default gen_random_uuid(),
  artist_id      uuid not null references public.artists(id) on delete cascade,
  edition_id     uuid not null default public.oracle_target_edition()
                 references public.editions(id) on delete cascade,
  detail         text not null check (char_length(detail) between 1 and 500),
  statement_date date,              -- when the artist (or Newport) said it
  source_url     text not null check (source_url ~* '^https?://'),
  source_title   text check (char_length(source_title) <= 300),
  checked_on     date not null default current_date,
  withdrawn_at   timestamptz,       -- withdrawn, never deleted
  withdrawn_note text check (char_length(withdrawn_note) <= 500),
  created_by     uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index on public.oracle_confirmations (artist_id);
create index on public.oracle_confirmations (edition_id);
create index on public.oracle_confirmations (created_by);
create trigger trg_oracle_confirmations_updated before update on public.oracle_confirmations
  for each row execute function public.set_updated_at();

alter table public.oracle_confirmations enable row level security;
create policy oracle_confirmations_read on public.oracle_confirmations for select using (true);
create policy oracle_confirmations_insert on public.oracle_confirmations for insert
  with check ((select public.is_moderator()));
create policy oracle_confirmations_update on public.oracle_confirmations for update
  using ((select public.is_moderator())) with check ((select public.is_moderator()));
create policy oracle_confirmations_delete on public.oracle_confirmations for delete
  using ((select public.is_moderator()));

-- ---------------------------------------------------------------------------
-- 2. Predictions record whether the artist was confirmed at scoring time.
-- ---------------------------------------------------------------------------
alter table public.predictions
  add column if not exists is_confirmed boolean not null default false,
  add column if not exists confirmation jsonb;

-- ---------------------------------------------------------------------------
-- 3. Active confirmations for the target edition, as of a date: official
--    announcements first, then sourced statements. One row per artist.
-- ---------------------------------------------------------------------------
create or replace function public.oracle_confirmed_as_of(p_edition uuid, p_as_of date)
returns table (artist_id uuid, kind text, detail text, source_url text,
               source_title text, confirmed_on date)
language sql stable set search_path = public, pg_temp as $$
  select distinct on (c.artist_id)
         c.artist_id, c.kind, c.detail, c.source_url, c.source_title, c.confirmed_on
  from (
    select la.artist_id, 'announced'::text as kind,
           'Announced for ' || ed.year::text
             || coalesce(' in wave ' || w.wave_number::text, '')
             || ' (' || to_char(coalesce(w.announced_at, la.announced_at), 'Mon FMDD, YYYY') || ')' as detail,
           w.source_url, null::text as source_title,
           coalesce(w.announced_at, la.announced_at)::date as confirmed_on, 0 as pri
    from lineup_announcements la
    join editions ed on ed.id = la.edition_id
    left join announcement_waves w on w.id = la.wave_id
    where la.edition_id = p_edition
      and coalesce(w.announced_at, la.announced_at)::date <= p_as_of
    union all
    select oc.artist_id, 'statement', oc.detail, oc.source_url, oc.source_title,
           coalesce(oc.statement_date, oc.checked_on), 1
    from oracle_confirmations oc
    where oc.edition_id = p_edition
      and oc.checked_on <= p_as_of
      and (oc.withdrawn_at is null or oc.withdrawn_at::date > p_as_of)
  ) c
  order by c.artist_id, c.pri, c.confirmed_on desc
$$;

-- ---------------------------------------------------------------------------
-- 4. Scoring, revised: lock = confirmed. Same signature as 0024.
--
--   tier   lock       — announced, or a sourced statement they will play
--          ruled_out  — on the ruled-out register (and not confirmed)
--          likely     — board position <= 60 (a typical bill is 45-75 acts,
--                       so this band shrinks as announcements fill slots)
--          longshot   — position <= 150
--          dark_horse — position <= 300
--          null       — the unranked tail, or score <= 0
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
     breakdown, summary, scored_at, is_confirmed, confirmation)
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
  -- Confirmed artists with no feature row yet (e.g. a debut) still belong on
  -- the board.
  u as (
    select coalesce(a.artist_id, conf.artist_id) as artist_id,
           coalesce(a.score, 0) as score,
           coalesce(a.ruled_out, false) and conf.artist_id is null as ruled_out,
           conf.artist_id is not null as confirmed,
           conf.kind, conf.detail, conf.source_url, conf.source_title, conf.confirmed_on,
           coalesce(a.breakdown, '[]'::jsonb) as breakdown,
           coalesce(a.reasons, '{}'::text[]) as reasons
    from a full join conf on conf.artist_id = a.artist_id
  ),
  r as (
    select u.*,
           rank() over (order by confirmed desc, ruled_out, score desc) as rnk
    from u
  )
  select artist_id, v_edition, v_as_of, p_model_version, round(score, 4), rnk, null,
         case when confirmed then 'lock'
              when ruled_out then 'ruled_out'
              when score <= 0 then null
              when rnk <= 60 then 'likely'
              when rnk <= 150 then 'longshot'
              when rnk <= 300 then 'dark_horse'
         end,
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
           'source_title', source_title, 'confirmed_on', confirmed_on) end
  from r;

  get diagnostics v_written = row_count;
  return v_written;
end;
$$;

revoke all on function public.score_oracle_predictions(date, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Views. v_oracle_confirmed lists the locks with their source; the board
--    gains live confirmation columns (appended, so dependants keep working).
-- ---------------------------------------------------------------------------
create view public.v_oracle_confirmed with (security_invoker = true) as
select c.artist_id,
       a.name as artist_name,
       a.slug as artist_slug,
       c.kind,                         -- 'announced' | 'statement'
       c.detail,
       c.source_url,
       c.source_title,
       c.confirmed_on
from public.oracle_confirmed_as_of(public.oracle_target_edition(), current_date) c
join public.artists a on a.id = c.artist_id;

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
       -- A confirmation beats a ruling; ruled_out_* still show the stale
       -- ruling so moderators can withdraw it.
       ((ro.id is not null or coalesce(p.tier = 'ruled_out', false))
        and not (cf.artist_id is not null or p.is_confirmed)) as is_ruled_out,
       -- Live, like is_ruled_out: a confirmation since the last run shows now.
       (cf.artist_id is not null or p.is_confirmed) as is_confirmed,
       coalesce(cf.detail, p.confirmation ->> 'detail')         as confirmation_detail,
       coalesce(cf.source_url, p.confirmation ->> 'source_url') as confirmation_source_url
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

-- 6. Rescore today under the new rule.
select public.run_oracle_weekly();
