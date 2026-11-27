-- 008: social tables — follows, activities, activity_likes, activity_comments
-- Activities are feed events written ONLY by triggers (migration 009);
-- no client INSERT/UPDATE/DELETE policies exist on activities by design.

-- follows: self-referencing social graph
create table public.follows (
  follower_id  uuid not null references auth.users(id) on delete cascade,
  following_id uuid not null references auth.users(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

-- activities: feed events (scan | badge | streak), trigger-written
create table public.activities (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  type       text not null check (type in ('scan','badge','streak')),
  payload    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activities_feed_idx on public.activities (user_id, created_at desc);

-- likes / comments on activities
create table public.activity_likes (
  activity_id uuid not null references public.activities(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (activity_id, user_id)
);
create table public.activity_comments (
  id          uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 500),
  created_at  timestamptz not null default now()
);
create index activity_comments_activity_idx on public.activity_comments (activity_id, created_at);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.follows            enable row level security;
alter table public.activities         enable row level security;
alter table public.activity_likes     enable row level security;
alter table public.activity_comments  enable row level security;

-- activities: public feed read; writes happen only via security definer
-- trigger functions (009), so no client INSERT/UPDATE/DELETE policies here.
create policy "activities_select_public"
  on public.activities for select
  using (true);

-- activity_likes: public read; only the owner inserts/deletes their own like
create policy "activity_likes_select_public"
  on public.activity_likes for select
  using (true);
create policy "activity_likes_insert_own"
  on public.activity_likes for insert
  to authenticated
  with check (user_id = auth.uid());
create policy "activity_likes_delete_own"
  on public.activity_likes for delete
  to authenticated
  using (user_id = auth.uid());

-- activity_comments: public read; only the owner inserts/deletes their own
create policy "activity_comments_select_public"
  on public.activity_comments for select
  using (true);
create policy "activity_comments_insert_own"
  on public.activity_comments for insert
  to authenticated
  with check (user_id = auth.uid());
create policy "activity_comments_delete_own"
  on public.activity_comments for delete
  to authenticated
  using (user_id = auth.uid());

-- follows: read only your own edges (feed query runs via a security definer
-- RPC in 010); insert/delete only edges where you are the follower
create policy "follows_select_own_edges"
  on public.follows for select
  to authenticated
  using (follower_id = auth.uid() or following_id = auth.uid());
create policy "follows_insert_own"
  on public.follows for insert
  to authenticated
  with check (follower_id = auth.uid());
create policy "follows_delete_own"
  on public.follows for delete
  to authenticated
  using (follower_id = auth.uid());
