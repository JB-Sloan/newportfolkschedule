-- 0032_artist_merge.sql
-- E1-05: merge a duplicate artist into the one to keep.
--
-- merge_artists(from, into) moves every reference to `from` onto `into`,
-- keeps `from`'s name as an alias of `into`, fills `into`'s empty fields from
-- `from`, logs the merge (so old /artist/<slug> links can redirect), and
-- deletes `from`. Moderator-only, all or nothing.

create table if not exists public.artist_merges (
  id         uuid primary key default gen_random_uuid(),
  from_id    uuid not null,
  from_name  text not null,
  from_slug  citext not null,
  into_id    uuid not null references public.artists(id) on delete cascade,
  alias_type text not null,
  note       text check (char_length(note) <= 500),
  merged_by  uuid references public.profiles(id) on delete set null,
  merged_at  timestamptz not null default now()
);
create index if not exists artist_merges_from_slug_idx on public.artist_merges (from_slug);
alter table public.artist_merges enable row level security;
drop policy if exists artist_merges_read on public.artist_merges;
create policy artist_merges_read on public.artist_merges for select using (true);
revoke insert, update, delete, truncate on public.artist_merges from anon, authenticated;

-- A locked card's picks stay immutable, except when a merge renames an artist
-- in place. merge_artists() sets app.artist_merge for its own transaction only;
-- clients have no write access to bingo_squares at all.
create or replace function public.enforce_bingo_lock() returns trigger
language plpgsql set search_path = public as $$
declare locked timestamptz;
begin
  select locked_at into locked from bingo_cards
   where id = case when tg_op = 'INSERT' then new.card_id else old.card_id end;
  if locked is not null then
    if tg_op = 'UPDATE'
       and (new.card_id, new.position, new.is_free) is not distinct from (old.card_id, old.position, old.is_free)
       and (new.artist_id is not distinct from old.artist_id
            or current_setting('app.artist_merge', true) = 'on') then
      return new;
    end if;
    raise exception 'Card is locked; squares are immutable.';
  end if;
  return coalesce(new, old);
end $$;

-- Row counts that a merge would move, for the moderator's confirm screen.
create or replace function public.merge_artists_preview(p_from uuid, p_into uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not is_moderator() then null else jsonb_build_object(
    'sets_billed',      (select count(*) from sets where billed_artist_id = p_from),
    'performances',     (select count(*) from performances where artist_id = p_from),
    'performance_clashes', (select count(*) from performances f join performances i
                              on i.set_id = f.set_id and i.role = f.role and i.artist_id = p_into
                            where f.artist_id = p_from),
    'aliases',          (select count(*) from artist_aliases where artist_id = p_from),
    'memberships',      (select count(*) from artist_memberships where p_from in (person_id, group_id)),
    'songs',            (select count(*) from songs where canonical_artist_id = p_from),
    'covers',           (select count(*) from setlist_entries where cover_of_artist_id = p_from),
    'fan_requests',     (select count(*) from artist_requests where artist_id = p_from),
    'news',             (select count(*) from news_items where artist_id = p_from),
    'oracle_rows',      (select count(*) from oracle_evidence where artist_id = p_from)
                        + (select count(*) from oracle_ruled_out where artist_id = p_from)
                        + (select count(*) from oracle_confirmations where artist_id = p_from),
    'announcements',    (select count(*) from lineup_announcements where artist_id = p_from),
    'bingo_squares',    (select count(*) from bingo_squares where artist_id = p_from),
    'bingo_clashes',    (select count(*) from bingo_squares f join bingo_squares i
                              on i.card_id = f.card_id and i.artist_id = p_into
                            where f.artist_id = p_from)
  ) end;
$$;

create or replace function public.merge_artists(
  p_from uuid, p_into uuid, p_alias_type text default 'former_name', p_note text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  f artists%rowtype;
  i artists%rowtype;
begin
  if not is_moderator() then raise exception 'Only moderators can merge artists.'; end if;
  if p_from is null or p_into is null or p_from = p_into then raise exception 'Pick two different artists.'; end if;
  if p_alias_type not in ('aka','former_name','misspelling','legal_name','stage_name') then
    raise exception 'Unknown alias type.';
  end if;
  select * into f from artists where id = p_from for update;
  select * into i from artists where id = p_into for update;
  if f.id is null or i.id is null then raise exception 'One of those artists no longer exists.'; end if;

  -- A card holding both would end up with the same artist twice.
  if exists (select 1 from bingo_squares a join bingo_squares b on a.card_id = b.card_id
             where a.artist_id = p_from and b.artist_id = p_into) then
    raise exception 'A bingo card has both artists. Resolve that card before merging.';
  end if;

  perform set_config('app.artist_merge', 'on', true);

  -- Plain references.
  update sets              set billed_artist_id   = p_into where billed_artist_id   = p_from;
  update releases          set primary_artist_id  = p_into where primary_artist_id  = p_from;
  update setlist_entries   set cover_of_artist_id = p_into where cover_of_artist_id = p_from;
  update topics            set artist_id = p_into where artist_id = p_from;
  update artist_requests   set artist_id = p_into where artist_id = p_from;
  update oracle_ruled_out  set artist_id = p_into where artist_id = p_from;
  update oracle_evidence   set artist_id = p_into where artist_id = p_from;
  update oracle_confirmations set artist_id = p_into where artist_id = p_from;
  update bingo_squares     set artist_id = p_into where artist_id = p_from;

  -- References with a uniqueness rule: drop `from`'s row where `into` already has one.
  delete from performances f2 using performances i2
   where f2.artist_id = p_from and i2.artist_id = p_into and i2.set_id = f2.set_id and i2.role = f2.role;
  update performances set artist_id = p_into where artist_id = p_from;

  delete from artist_aliases f2 using artist_aliases i2
   where f2.artist_id = p_from and i2.artist_id = p_into and i2.alias = f2.alias;
  update artist_aliases set artist_id = p_into where artist_id = p_from;

  delete from artist_memberships f2 using artist_memberships i2
   where f2.person_id = p_from and i2.person_id = p_into and i2.group_id = f2.group_id
     and i2.started_year is not distinct from f2.started_year;
  update artist_memberships set person_id = p_into where person_id = p_from;
  delete from artist_memberships f2 using artist_memberships i2
   where f2.group_id = p_from and i2.group_id = p_into and i2.person_id = f2.person_id
     and i2.started_year is not distinct from f2.started_year;
  update artist_memberships set group_id = p_into where group_id = p_from;
  delete from artist_memberships where person_id = group_id;

  delete from artist_org_links f2 using artist_org_links i2
   where f2.artist_id = p_from and i2.artist_id = p_into and i2.org_id = f2.org_id
     and i2.relationship = f2.relationship and i2.started_year is not distinct from f2.started_year;
  update artist_org_links set artist_id = p_into where artist_id = p_from;

  delete from release_credits f2 using release_credits i2
   where f2.artist_id = p_from and i2.artist_id = p_into and i2.release_id = f2.release_id
     and i2.credit_role = f2.credit_role;
  update release_credits set artist_id = p_into where artist_id = p_from;

  -- The same song under both artists: keep `into`'s and repoint its setlist uses.
  update setlist_entries se set song_id = s_i.id
    from songs s_f join songs s_i on s_i.slug = s_f.slug and s_i.canonical_artist_id = p_into
   where s_f.canonical_artist_id = p_from and se.song_id = s_f.id;
  update song_aliases sa set song_id = s_i.id
    from songs s_f join songs s_i on s_i.slug = s_f.slug and s_i.canonical_artist_id = p_into
   where s_f.canonical_artist_id = p_from and sa.song_id = s_f.id
     and not exists (select 1 from song_aliases x where x.song_id = s_i.id and x.alias = sa.alias);
  delete from songs s_f using songs s_i
   where s_f.canonical_artist_id = p_from and s_i.canonical_artist_id = p_into and s_i.slug = s_f.slug;
  update songs set canonical_artist_id = p_into where canonical_artist_id = p_from;

  delete from news_items f2 using news_items i2
   where f2.artist_id = p_from and i2.artist_id = p_into and i2.kind = f2.kind and i2.url = f2.url;
  update news_items set artist_id = p_into where artist_id = p_from;

  delete from user_follows f2 using user_follows i2
   where f2.artist_id = p_from and i2.artist_id = p_into and i2.user_id = f2.user_id;
  update user_follows set artist_id = p_into where artist_id = p_from;

  delete from lineup_announcements f2 using lineup_announcements i2
   where f2.artist_id = p_from and i2.artist_id = p_into and i2.edition_id = f2.edition_id;
  update lineup_announcements set artist_id = p_into where artist_id = p_from;

  delete from prediction_outcomes f2 using prediction_outcomes i2
   where f2.artist_id = p_from and i2.artist_id = p_into and i2.edition_id = f2.edition_id;
  update prediction_outcomes set artist_id = p_into where artist_id = p_from;

  -- Derived model data is rebuilt by the weekly run; `from`'s copy is dropped.
  delete from artist_feature_snapshots where artist_id = p_from;
  delete from predictions where artist_id = p_from;

  -- Keep the old name findable, and fill in anything `into` was missing.
  insert into artist_aliases (artist_id, alias, alias_type)
  values (p_into, f.name, p_alias_type) on conflict (artist_id, alias) do nothing;

  update artists set musicbrainz_id = null, spotify_id = null where id = p_from;
  update artists set
    musicbrainz_id  = coalesce(i.musicbrainz_id, f.musicbrainz_id),
    spotify_id      = coalesce(i.spotify_id, f.spotify_id),
    setlistfm_mbid  = coalesce(i.setlistfm_mbid, f.setlistfm_mbid),
    country         = coalesce(i.country, f.country),
    home_base       = coalesce(i.home_base, f.home_base),
    formed_year     = coalesce(i.formed_year, f.formed_year),
    disbanded_year  = coalesce(i.disbanded_year, f.disbanded_year),
    born_year       = coalesce(i.born_year, f.born_year),
    died_year       = coalesce(i.died_year, f.died_year),
    bio             = coalesce(i.bio, f.bio),
    image_url       = coalesce(i.image_url, f.image_url),
    official_url    = coalesce(i.official_url, f.official_url),
    genres          = (select coalesce(array_agg(distinct g), '{}') from unnest(i.genres || f.genres) g),
    is_newport_alum = i.is_newport_alum or f.is_newport_alum
  where id = p_into;

  insert into artist_merges (from_id, from_name, from_slug, into_id, alias_type, note, merged_by)
  values (f.id, f.name, f.slug, p_into, p_alias_type, nullif(left(btrim(coalesce(p_note, '')), 500), ''), auth.uid());

  -- Earlier merges into `from` now point at `into`, so their old slugs still redirect.
  update artist_merges set into_id = p_into where into_id = p_from;

  delete from artists where id = p_from;
  return p_into;
end $$;

revoke execute on function public.merge_artists(uuid, uuid, text, text) from public, anon;
revoke execute on function public.merge_artists_preview(uuid, uuid) from public, anon;
grant execute on function public.merge_artists(uuid, uuid, text, text) to authenticated;
grant execute on function public.merge_artists_preview(uuid, uuid) to authenticated;
