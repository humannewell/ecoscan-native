// Shared client types mirroring the server contract.
// Server side: 001 (recycling_entries, profiles), 008 (social tables),
// 010 (feed_for_me RPC), identify edge function.

export type Category =
  | 'plastic'
  | 'paper'
  | 'glass'
  | 'metal'
  | 'organic'
  | 'ewaste'
  | 'hazardous'
  | 'other';

// Response of the `identify` edge function (POST /functions/v1/identify).
export interface IdentifyResult {
  item: string;
  category: Category;
  bin: string;
  tip: string;
  points: number;
  provider: string;
}

// Row of public.activities (008) enriched by the feed_for_me RPC (010).
export interface Activity {
  id: string;
  user_id: string;
  type: 'scan' | 'badge' | 'streak';
  payload: Record<string, unknown>;
  created_at: string;
  profile: { username: string; avatar_url: string | null };
  like_count: number;
  comment_count: number;
  liked_by_me: boolean;
}

// Row returned by the user_preview / suggest_users RPCs (011) — the
// public-ish slice of a profile the feed tab may show for other users.
// profiles.email is deliberately never exposed.
export interface UserPreview {
  id: string;
  name: string;
  points: number;
  current_streak: number;
  last_scan_date: string | null;
}

// Row of public.activity_comments (008).
export interface ActivityComment {
  id: string;
  activity_id: string;
  user_id: string;
  body: string;
  created_at: string;
}

// Row of public.recycling_entries (001). Note: the category lives in the
// `material` column on the server; the client maps Category -> material.
export interface Entry {
  id: string;
  user_id: string;
  item: string;
  material: string;
  points: number;
  latitude: number | null;
  longitude: number | null;
  address: string | null;
  location_name: string | null;
  created_at: string;
}
