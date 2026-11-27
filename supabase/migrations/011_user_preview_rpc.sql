-- 011: cross-user profile previews + empty-feed suggestions (feed tab, T7).
-- profiles SELECT is owner-only under RLS (001), so the feed tab's profile
-- preview sheet and empty-feed suggestion list cannot read other users'
-- rows directly. These security definer functions expose only the
-- public-ish game stats (name, points, streak, last scan date) — never
-- email or profile internals. Same rationale as feed_for_me (010).

create or replace function public.user_preview(p_user_id uuid)
returns table (
  id             uuid,
  name           text,
  points         integer,
  current_streak integer,
  last_scan_date date
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.name, p.points, p.current_streak, p.last_scan_date
  from public.profiles p
  where p.id = p_user_id;
$$;

-- Recently active users (last scan desc), excluding the caller. For anon
-- callers auth.uid() is null, so the exclusion clause is skipped and the
-- list still renders in the signed-out empty state.
create or replace function public.suggest_users(p_limit int default 10)
returns table (
  id             uuid,
  name           text,
  points         integer,
  current_streak integer,
  last_scan_date date
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.name, p.points, p.current_streak, p.last_scan_date
  from public.profiles p
  where (auth.uid() is null or p.id <> auth.uid())
    and p.last_scan_date is not null
  order by p.last_scan_date desc
  limit least(greatest(coalesce(p_limit, 10), 1), 50);
$$;

revoke all on function public.user_preview(uuid) from public;
revoke all on function public.suggest_users(int) from public;
grant execute on function public.user_preview(uuid) to authenticated, anon;
grant execute on function public.suggest_users(int) to authenticated, anon;

-- 011 rollback:
-- drop function if exists public.suggest_users(int);
-- drop function if exists public.user_preview(uuid);
