-- 008 rollback: drop social tables (plain drops, cascade for dependents)
drop table if exists public.activity_comments cascade;
drop table if exists public.activity_likes cascade;
drop table if exists public.activities cascade;
drop table if exists public.follows cascade;
