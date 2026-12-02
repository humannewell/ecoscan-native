-- 012_rls_hardening.sql — RLS fixes from the 2026-12-02 public-repo audit.
-- Findings fixed here: F2 (touch_streak callable by anyone), F1 (points
-- client-forgeable).
-- Audit findings F3/F4 (open programs/program_members write policies) do NOT
-- apply: migrations 005/006 were never applied to the live DB (verified
-- 2026-12-02 — relation public.programs does not exist). If those features
-- ever ship, their migrations must include coordinator-scoped policies from
-- the start.
-- Parked as product calls (NOT fixed here): F5 self-award badges, F6 anon
-- stats scraping (intended for signed-out empty state), F7 litter_report
-- claimed_by attribution (litter_reports also not confirmed live).
--
-- Point bounds come from supabase/functions/_shared/points.ts pointsFor():
-- every legit entry is 1..30 (base 5..30, scaled by confidence, min 1).

-- F2: touch_streak is SECURITY DEFINER and Postgres grants EXECUTE to PUBLIC
-- by default — PostgREST exposed it at /rest/v1/rpc/touch_streak, letting
-- anyone reset/inflate any user's streak (verified live: anon POST returned
-- 200 before this migration). The real callers are the
-- on_entry_insert/on_badge_insert triggers, which run as the function owner
-- and are unaffected by revokes.
revoke execute on function public.touch_streak(uuid) from public, anon, authenticated;

-- F1a: clamp entry points to the legitimate provider range [0, 30]. The
-- client inserts recycling_entries itself (identify fn computes the value),
-- so the INSERT policy's ownership check alone let any user forge points.
create or replace function public.clamp_entry_points()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.points := least(greatest(coalesce(new.points, 0), 0), 30);
  return new;
end;
$$;

drop trigger if exists trg_entry_points_clamp on public.recycling_entries;
create trigger trg_entry_points_clamp
  before insert on public.recycling_entries
  for each row execute function public.clamp_entry_points();

-- F1b: profiles.points is client-updated after each scan. Allow generous
-- batch headroom (offline queue flush) but block the one-shot +999999.
create or replace function public.clamp_profile_points()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.points < 0 then
    new.points := 0;
  elsif new.points > old.points + 300 then
    new.points := old.points + 300;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profile_points_clamp on public.profiles;
create trigger trg_profile_points_clamp
  before update on public.profiles
  for each row execute function public.clamp_profile_points();
