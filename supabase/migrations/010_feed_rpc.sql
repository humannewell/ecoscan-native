-- 010: feed_for_me — security definer RPC backing feedForMe().
-- Union of own + followed users' activities, newest first, joined with
-- profiles and like/comment counts. security definer is required because
-- follows rows are only readable by their owner under RLS (008) and
-- profiles rows only by their owner (001); the RPC exposes only the
-- derived feed columns, never raw follows/profile rows.

create or replace function public.feed_for_me(
  p_limit  int default 20,
  p_offset int default 0
)
returns table (
  id            uuid,
  user_id       uuid,
  type          text,
  payload       jsonb,
  created_at    timestamptz,
  username      text,
  avatar_url    text,
  like_count    bigint,
  comment_count bigint,
  liked_by_me   boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    a.id,
    a.user_id,
    a.type,
    a.payload,
    a.created_at,
    coalesce(p.name, 'recycler')  as username,
    -- profiles has no avatar_url column yet; null until one is added.
    null::text                    as avatar_url,
    (select count(*) from public.activity_likes l
      where l.activity_id = a.id)              as like_count,
    (select count(*) from public.activity_comments c
      where c.activity_id = a.id)              as comment_count,
    exists (
      select 1 from public.activity_likes lm
      where lm.activity_id = a.id
        and lm.user_id = auth.uid()
    )                                          as liked_by_me
  from public.activities a
  left join public.profiles p on p.id = a.user_id
  where a.user_id = auth.uid()
     or a.user_id in (
       select f.following_id
       from public.follows f
       where f.follower_id = auth.uid()
     )
  order by a.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke all on function public.feed_for_me(int, int) from public;
grant execute on function public.feed_for_me(int, int) to authenticated, anon;

-- 010 rollback:
-- drop function if exists public.feed_for_me(int, int);
