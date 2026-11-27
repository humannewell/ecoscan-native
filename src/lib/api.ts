// API layer over the identify edge function and the Supabase social tables.
// No Supabase/AI credentials are used here beyond the anon key + user JWT.
import * as Crypto from 'expo-crypto';

import { SUPABASE_URL, supabase } from './supabase';
import { enqueue, flushQueue, QueuedEntry } from './offlineQueue';
import type {
  Activity,
  ActivityComment,
  Category,
  Entry,
  IdentifyResult,
  UserPreview,
} from './types';

// Typed error carrying the HTTP status (401 unauth, 400 bad request,
// 502 providers failed, 0 = network/offline) so UI can branch on it.
export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const MAX_COMMENT_LENGTH = 500; // mirrors the DB check on activity_comments
const FEED_PAGE_SIZE = 20;

async function requireUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) {
    throw new ApiError(401, 'Not signed in');
  }
  return data.session.user.id;
}

async function requireAccessToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) {
    throw new ApiError(401, 'Not signed in');
  }
  return data.session.access_token;
}

// True when the error is a transport failure (offline, DNS, timeout) rather
// than an HTTP status from the server — those are the cases worth queueing.
export function isNetworkError(err: unknown): boolean {
  if (err instanceof ApiError) return err.status === 0;
  return err instanceof TypeError || // fetch throws TypeError on network fail
    (err instanceof Error && /network|fetch failed/i.test(err.message));
}

// ---------------------------------------------------------------------------
// Identify (edge function)
// ---------------------------------------------------------------------------

export async function identify(imageBase64: string): Promise<IdentifyResult> {
  const token = await requireAccessToken();

  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/identify`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ imageBase64 }),
    });
  } catch {
    throw new ApiError(0, 'Network error calling identify');
  }

  if (res.status === 401) throw new ApiError(401, 'Session expired');
  if (res.status === 400) throw new ApiError(400, 'No image provided');
  if (res.status === 502) {
    throw new ApiError(502, 'Identification providers unavailable');
  }
  if (!res.ok) throw new ApiError(res.status, `Identify failed (${res.status})`);

  const json = (await res.json()) as IdentifyResult;
  return json;
}

// ---------------------------------------------------------------------------
// commitScan (client inserts recycling_entries; the 009 trigger writes the
// feed activity row). Falls back to the offline queue on transport failure.
// ---------------------------------------------------------------------------

export interface CommitScanArgs {
  result: Pick<IdentifyResult, 'item' | 'category' | 'points'>;
  imageUri: string;
}

export async function commitScan(
  result: IdentifyResult,
  imageUri: string
): Promise<Entry> {
  // Drain any pending offline scans first so history stays ordered.
  await flushOfflineQueue();

  const userId = await requireUserId();
  const entryId = Crypto.randomUUID();
  const row = {
    id: entryId,
    user_id: userId,
    item: result.item,
    material: result.category as string,
    points: result.points,
  };

  try {
    const { data, error } = await supabase
      .from('recycling_entries')
      .insert(row)
      .select('*')
      .single();
    if (error) throw new ApiError(400, error.message);
    return data as Entry;
  } catch (err) {
    if (err instanceof ApiError) throw err; // server rejection: don't queue
    // Transport failure — queue for replay when back online.
    await enqueue({
      id: entryId,
      userId,
      item: result.item,
      material: result.category as string,
      points: result.points,
      imageUri,
      queuedAt: Date.now(),
    });
    throw new ApiError(0, 'Scan queued — will sync when back online');
  }
}

// Replays queued scans oldest-first. Call on app start and on reconnect.
// Returns the number of entries synced.
export async function flushOfflineQueue(): Promise<number> {
  const replay = async (entry: QueuedEntry): Promise<boolean> => {
    try {
      const { error } = await supabase.from('recycling_entries').insert({
        id: entry.id,
        user_id: entry.userId,
        item: entry.item,
        material: entry.material,
        points: entry.points,
      });
      // Row already exists (partial flush before) counts as synced.
      if (error && error.code === '23505') return true;
      return !error;
    } catch {
      return false;
    }
  };
  return flushQueue(replay);
}

// ---------------------------------------------------------------------------
// Feed (security definer RPC from 010_feed_rpc.sql)
// ---------------------------------------------------------------------------

// The feed_for_me RPC (010) returns username/avatar_url as flat columns;
// normalize to the nested Activity.profile shape the UI consumes.
interface FeedRow {
  id: string;
  user_id: string;
  type: Activity['type'];
  payload: Record<string, unknown>;
  created_at: string;
  username: string | null;
  avatar_url: string | null;
  like_count: number | string | null;
  comment_count: number | string | null;
  liked_by_me: boolean | null;
}

function toActivity(row: FeedRow): Activity {
  return {
    id: row.id,
    user_id: row.user_id,
    type: row.type,
    payload: row.payload ?? {},
    created_at: row.created_at,
    profile: {
      username: row.username ?? 'recycler',
      avatar_url: row.avatar_url ?? null,
    },
    // bigint columns can arrive as strings depending on serialization.
    like_count: Number(row.like_count ?? 0),
    comment_count: Number(row.comment_count ?? 0),
    liked_by_me: row.liked_by_me ?? false,
  };
}

export async function feedForMe(page = 0): Promise<Activity[]> {
  const { data, error } = await supabase.rpc('feed_for_me', {
    p_limit: FEED_PAGE_SIZE,
    p_offset: page * FEED_PAGE_SIZE,
  });
  if (error) throw new ApiError(500, error.message);
  return ((data ?? []) as FeedRow[]).map(toActivity);
}

// ---------------------------------------------------------------------------
// Profile preview + suggestions (security definer RPCs from 011; profiles
// SELECT is owner-only under RLS so these go through RPCs like the feed)
// ---------------------------------------------------------------------------

export async function userPreview(userId: string): Promise<UserPreview | null> {
  const { data, error } = await supabase.rpc('user_preview', {
    p_user_id: userId,
  });
  if (error) throw new ApiError(500, error.message);
  const row = (data ?? [])[0] as UserPreview | undefined;
  return row ?? null;
}

export async function suggestedUsers(limit = 10): Promise<UserPreview[]> {
  const { data, error } = await supabase.rpc('suggest_users', {
    p_limit: limit,
  });
  if (error) throw new ApiError(500, error.message);
  return (data ?? []) as UserPreview[];
}

// ---------------------------------------------------------------------------
// Likes / comments
// ---------------------------------------------------------------------------

export async function toggleLike(activityId: string): Promise<boolean> {
  const userId = await requireUserId();

  const { data: existing, error: selErr } = await supabase
    .from('activity_likes')
    .select('user_id')
    .eq('activity_id', activityId)
    .eq('user_id', userId)
    .maybeSingle();
  if (selErr) throw new ApiError(500, selErr.message);

  if (existing) {
    const { error } = await supabase
      .from('activity_likes')
      .delete()
      .eq('activity_id', activityId)
      .eq('user_id', userId);
    if (error) throw new ApiError(500, error.message);
    return false; // now unliked
  }

  const { error } = await supabase
    .from('activity_likes')
    .insert({ activity_id: activityId, user_id: userId });
  if (error) throw new ApiError(500, error.message);
  return true; // now liked
}

export async function addComment(
  activityId: string,
  body: string
): Promise<ActivityComment> {
  const trimmed = body.trim();
  if (trimmed.length < 1 || trimmed.length > MAX_COMMENT_LENGTH) {
    throw new ApiError(
      400,
      `Comment must be 1-${MAX_COMMENT_LENGTH} characters`
    );
  }
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('activity_comments')
    .insert({ activity_id: activityId, user_id: userId, body: trimmed })
    .select('*')
    .single();
  if (error) throw new ApiError(500, error.message);
  return data as ActivityComment;
}

export async function commentsFor(activityId: string): Promise<ActivityComment[]> {
  const { data, error } = await supabase
    .from('activity_comments')
    .select('*')
    .eq('activity_id', activityId)
    .order('created_at', { ascending: true });
  if (error) throw new ApiError(500, error.message);
  return (data ?? []) as ActivityComment[];
}

// ---------------------------------------------------------------------------
// Follows
// ---------------------------------------------------------------------------

export async function follow(userId: string): Promise<void> {
  const me = await requireUserId();
  if (me === userId) throw new ApiError(400, 'Cannot follow yourself');
  const { error } = await supabase
    .from('follows')
    .insert({ follower_id: me, following_id: userId });
  if (error) throw new ApiError(500, error.message);
}

export async function unfollow(userId: string): Promise<void> {
  const me = await requireUserId();
  const { error } = await supabase
    .from('follows')
    .delete()
    .eq('follower_id', me)
    .eq('following_id', userId);
  if (error) throw new ApiError(500, error.message);
}

export async function isFollowing(userId: string): Promise<boolean> {
  const me = await requireUserId();
  const { count, error } = await supabase
    .from('follows')
    .select('*', { count: 'exact', head: true })
    .eq('follower_id', me)
    .eq('following_id', userId);
  if (error) throw new ApiError(500, error.message);
  return (count ?? 0) > 0;
}

export type { Category };
