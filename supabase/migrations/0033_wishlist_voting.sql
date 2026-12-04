-- 0033_wishlist_voting.sql
-- E8-02: fan wishes with upvotes, on the existing topics/votes tables.
-- A wish is a topic of kind 'wishlist' in the wishlist category.

alter table public.topics
  add column if not exists wish_type text
    check (wish_type in ('come_back', 'first_timer', 'sit_in', 'tribute'));

create index if not exists topics_wishlist_idx
  on public.topics (vote_score desc, created_at desc) where kind = 'wishlist';

-- Keep topics.vote_score equal to the sum of its votes.
create or replace function public.sync_topic_vote_score() returns trigger
language plpgsql security definer set search_path = public as $$
declare t uuid := coalesce(new.entity_id, old.entity_id);
begin
  if coalesce(new.entity_table, old.entity_table) = 'topics' then
    -- Lets guard_topic_fields() tell this sync apart from a hand edit.
    perform set_config('app.vote_sync', 'on', true);
    update topics set vote_score = coalesce((select sum(value) from votes
      where entity_table = 'topics' and entity_id = t), 0)
     where id = t;
    perform set_config('app.vote_sync', 'off', true);
  end if;
  return null;
end $$;
revoke execute on function public.sync_topic_vote_score() from public, anon, authenticated;

drop trigger if exists trg_votes_topic_score on public.votes;
create trigger trg_votes_topic_score after insert or update or delete on public.votes
  for each row execute function public.sync_topic_vote_score();

-- Wishes are upvote-only, and a vote must point at a topic that exists.
create or replace function public.check_wish_vote() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.entity_table = 'topics' then
    if not exists (select 1 from topics where id = new.entity_id) then
      raise exception 'That wish no longer exists.';
    end if;
    if exists (select 1 from topics where id = new.entity_id and kind = 'wishlist') and new.value <> 1 then
      raise exception 'Wishes can only be upvoted.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_votes_check_wish on public.votes;
create trigger trg_votes_check_wish before insert or update on public.votes
  for each row execute function public.check_wish_vote();

-- Authors can edit their wish's text, but not its score or moderator status.
create or replace function public.guard_topic_fields() returns trigger
language plpgsql set search_path = public as $$
begin
  if not is_moderator() and auth.uid() is not null then
    if (new.vote_score is distinct from old.vote_score
        and coalesce(current_setting('app.vote_sync', true), 'off') <> 'on')
       or new.wishlist_status is distinct from old.wishlist_status
       or new.status is distinct from old.status
       or new.is_pinned is distinct from old.is_pinned
       or new.is_locked is distinct from old.is_locked then
      raise exception 'Only moderators can change that.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_topics_guard on public.topics;
create trigger trg_topics_guard before update on public.topics
  for each row execute function public.guard_topic_fields();

-- New wishes: right category, a type, a sane length, at most 10 a day per fan,
-- and members can't seed their own score or status.
create or replace function public.check_new_wish() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.kind = 'wishlist' then
    if not exists (select 1 from forum_categories where id = new.category_id and slug = 'wishlist') then
      raise exception 'Wishes go in the wishlist.';
    end if;
    if new.wish_type is null then raise exception 'Pick a kind of wish.'; end if;
    if char_length(btrim(new.title)) not between 2 and 120 then
      raise exception 'Keep the wish between 2 and 120 characters.';
    end if;
    if not is_moderator() and (select count(*) from topics
        where kind = 'wishlist' and author_id = new.author_id and created_at > now() - interval '1 day') >= 10 then
      raise exception 'That''s 10 wishes today. Try again tomorrow.';
    end if;
    new.wishlist_status := coalesce(new.wishlist_status, 'still_dreaming');
    if not is_moderator() then
      new.wishlist_status := 'still_dreaming';
      new.vote_score := 0;
      new.is_pinned := false;
      new.status := 'visible';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_topics_new_wish on public.topics;
create trigger trg_topics_new_wish before insert on public.topics
  for each row execute function public.check_new_wish();
