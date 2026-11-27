-- 009: feed triggers — write activities rows for scans, badges, streaks.
-- Column names verified against the live schema (001_initial_schema.sql in
-- recycling-app, shared Supabase project cwruvcrjlnafgksssxpi):
--   recycling_entries: id, user_id, item, material, points, latitude,
--                      longitude, address, location_name, created_at
--   user_badges:       id, user_id, badge_id, created_at
--   profiles:          already has current_streak, longest_streak,
--                      last_scan_date, points from 001 — no new columns
--                      added here (the plan's `streak_count` guess does not
--                      exist; `current_streak` is the real column).
-- Activities have no client write policies (008); these functions are
-- security definer so trigger writes bypass RLS.

-- ---------------------------------------------------------------------------
-- Streak bookkeeping. Called from the entry trigger.
--   last_scan_date = today        -> no-op (idempotent, multiple scans/day)
--   last_scan_date = yesterday    -> current_streak + 1
--   anything older / null         -> reset to 1
-- longest_streak always tracks the high-water mark.
-- Milestone streaks (3, 7, 14, 30, 60, 100) emit an activities row.
-- ---------------------------------------------------------------------------
create or replace function public.touch_streak(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_last     date;
  v_streak   integer;
  v_longest  integer;
begin
  select last_scan_date, current_streak, longest_streak
    into v_last, v_streak, v_longest
  from public.profiles
  where id = p_user_id
  for update;

  if v_last = current_date then
    -- already counted today
    return v_streak;
  elsif v_last = current_date - 1 then
    v_streak := coalesce(v_streak, 0) + 1;
  else
    v_streak := 1;
  end if;

  v_longest := greatest(coalesce(v_longest, 0), v_streak);

  update public.profiles
     set current_streak = v_streak,
         longest_streak = v_longest,
         last_scan_date = current_date
   where id = p_user_id;

  -- milestone emission
  if v_streak in (3, 7, 14, 30, 60, 100) then
    insert into public.activities (user_id, type, payload)
    values (p_user_id, 'streak', jsonb_build_object(
      'streak_count', v_streak
    ));
  end if;

  return v_streak;
end;
$$;

-- ---------------------------------------------------------------------------
-- scan activity: fires on every new recycling_entries row
-- ---------------------------------------------------------------------------
create or replace function public.on_entry_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.activities (user_id, type, payload)
  values (new.user_id, 'scan', jsonb_build_object(
    'entry_id', new.id,
    'item',     new.item,
    'material', new.material,
    'points',   new.points
  ));
  perform public.touch_streak(new.user_id);
  return new;
end;
$$;

drop trigger if exists trg_entry_activity on public.recycling_entries;
create trigger trg_entry_activity
  after insert on public.recycling_entries
  for each row execute function public.on_entry_insert();

-- ---------------------------------------------------------------------------
-- badge activity: fires on every new user_badges row; payload carries the
-- badge name resolved at write time so the feed does not need a join
-- ---------------------------------------------------------------------------
create or replace function public.on_badge_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_badge_name text;
begin
  select b.name into v_badge_name
  from public.badges b
  where b.id = new.badge_id;

  insert into public.activities (user_id, type, payload)
  values (new.user_id, 'badge', jsonb_build_object(
    'badge_id',   new.badge_id,
    'badge_name', coalesce(v_badge_name, 'badge')
  ));
  return new;
end;
$$;

drop trigger if exists trg_badge_activity on public.user_badges;
create trigger trg_badge_activity
  after insert on public.user_badges
  for each row execute function public.on_badge_insert();

-- 009 rollback:
-- drop trigger if exists trg_badge_activity on public.user_badges;
-- drop function if exists public.on_badge_insert();
-- drop trigger if exists trg_entry_activity on public.recycling_entries;
-- drop function if exists public.on_entry_insert();
-- drop function if exists public.touch_streak(uuid);
