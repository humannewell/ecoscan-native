import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  Platform,
} from 'react-native';
import { Head } from 'expo-router/head';
import { SafeAreaView } from 'react-native-safe-area-context';

import ActivityCard, { timeAgo } from '../../components/ActivityCard';
import CommentSheet from '../../components/CommentSheet';
import FollowButton from '../../components/FollowButton';
import SignInSheet from '../../components/SignInSheet';
import {
  ApiError,
  feedForMe,
  suggestedUsers,
  toggleLike,
  userPreview,
} from '../../lib/api';
import { useSession } from '../../lib/auth';
import type { Activity, UserPreview } from '../../lib/types';

const PAGE_SIZE = 20; // must match the rpc page size in feedForMe

interface PreviewState {
  userId: string;
  data: UserPreview | null;
  loading: boolean;
}

// Profile preview sheet body: stats (from the 011 user_preview rpc) +
// Follow/Unfollow. Shown when a username/avatar is tapped in the feed.
function PreviewSheet({
  preview,
  onClose,
  onAnonFollow,
}: {
  preview: PreviewState;
  onClose: () => void;
  onAnonFollow: () => void;
}) {
  const initial = (preview.data?.name || '?').charAt(0).toUpperCase();
  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.previewHeader}>
            <View style={styles.previewAvatar}>
              <Text style={styles.previewAvatarText}>{initial}</Text>
            </View>
            <View style={styles.previewHeaderMeta}>
              <Text style={styles.previewName} numberOfLines={1}>
                {preview.data?.name ?? 'Recycler'}
              </Text>
              {preview.data?.last_scan_date && (
                <Text style={styles.previewSub}>
                  last scan {timeAgo(`${preview.data.last_scan_date}T12:00:00Z`)}
                </Text>
              )}
            </View>
            <Pressable onPress={onClose} hitSlop={12}>
              <Ionicons name="close" size={22} color="#71717a" />
            </Pressable>
          </View>

          {preview.loading ? (
            <ActivityIndicator style={styles.previewSpinner} />
          ) : preview.data ? (
            <>
              <View style={styles.statsRow}>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>{preview.data.points ?? 0}</Text>
                  <Text style={styles.statLabel}>points</Text>
                </View>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>{preview.data.current_streak ?? 0}</Text>
                  <Text style={styles.statLabel}>day streak</Text>
                </View>
              </View>
              <FollowButton userId={preview.userId} onAnonTap={onAnonFollow} />
            </>
          ) : (
            <Text style={styles.previewError}>Could not load this profile.</Text>
          )}
        </View>
      </View>
    </Modal>
  );
}

// Feed tab: followed + own activities (feed_for_me rpc, 010), paged 20 at a
// time with pull-to-refresh. Likes toggle optimistically; comments open a
// bottom sheet; usernames open a profile preview with Follow/Unfollow.
// Reads work signed-out (anon SELECT via RLS); writes open the sign-in sheet.
export default function FeedScreen() {
  const { user, loading: sessionLoading } = useSession();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [exhausted, setExhausted] = useState(false);
  const [suggestions, setSuggestions] = useState<UserPreview[]>([]);
  const [signInVisible, setSignInVisible] = useState(false);
  const [commentActivity, setCommentActivity] = useState<Activity | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const pageRef = useRef(0);

  const loadSuggestions = useCallback(async () => {
    try {
      setSuggestions(await suggestedUsers(10));
    } catch {
      setSuggestions([]); // non-critical: empty state just shows the CTA
    }
  }, []);

  const fetchPage = useCallback(async (page: number, mode: 'replace' | 'append') => {
    const rows = await feedForMe(page);
    if (rows.length < PAGE_SIZE) setExhausted(true);
    setActivities((prev) => {
      if (mode === 'replace') return rows;
      // Dedupe on id — a slow append after a refresh would otherwise double rows.
      const seen = new Set(prev.map((a) => a.id));
      return [...prev, ...rows.filter((r) => !seen.has(r.id))];
    });
    return rows.length;
  }, []);

  useEffect(() => {
    fetchPage(0, 'replace')
      .then((count) => {
        pageRef.current = 0;
        setStatus('ready');
        if (count === 0) void loadSuggestions();
      })
      .catch(() => setStatus('error'));
  }, [fetchPage, loadSuggestions]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setExhausted(false);
    try {
      const count = await fetchPage(0, 'replace');
      pageRef.current = 0;
      if (count === 0) await loadSuggestions();
    } catch {
      // keep the current list on a failed refresh
    } finally {
      setRefreshing(false);
    }
  }, [fetchPage, loadSuggestions]);

  const onLoadMore = useCallback(async () => {
    if (loadingMore || refreshing || exhausted) return;
    setLoadingMore(true);
    try {
      const next = pageRef.current + 1;
      const count = await fetchPage(next, 'append');
      pageRef.current = next;
      if (count === 0) setExhausted(true);
    } catch {
      setExhausted(true); // stop hammering a failing endpoint
    } finally {
      setLoadingMore(false);
    }
  }, [fetchPage, loadingMore, refreshing, exhausted]);

  const handleToggleLike = useCallback(
    async (activity: Activity) => {
      if (!user) {
        setSignInVisible(true);
        return;
      }
      const liked = !activity.liked_by_me;
      const optimistic = (a: Activity): Activity => ({
        ...a,
        liked_by_me: liked,
        like_count: a.like_count + (liked ? 1 : -1),
      });
      const rollback = (a: Activity): Activity => ({
        ...a,
        liked_by_me: activity.liked_by_me,
        like_count: activity.like_count,
      });
      setActivities((prev) => prev.map((a) => (a.id === activity.id ? optimistic(a) : a)));
      try {
        await toggleLike(activity.id);
      } catch (err) {
        // Roll back on any failure; a 401 (session expired) additionally
        // re-prompts via the sign-in sheet on the next tap.
        setActivities((prev) => prev.map((a) => (a.id === activity.id ? rollback(a) : a)));
        if (err instanceof ApiError && err.status !== 401) {
          // Server-side failures are transient; state is restored, no toast needed.
        }
      }
    },
    [user]
  );

  const handleCommentAdded = useCallback(() => {
    setCommentActivity((current) => {
      if (!current) return current;
      setActivities((prev) =>
        prev.map((a) => (a.id === current.id ? { ...a, comment_count: a.comment_count + 1 } : a))
      );
      return current;
    });
  }, []);

  const openPreview = useCallback(async (userId: string) => {
    setPreview({ userId, data: null, loading: true });
    try {
      const data = await userPreview(userId);
      setPreview({ userId, data, loading: false });
    } catch {
      setPreview({ userId, data: null, loading: false });
    }
  }, []);

  if (status === 'error') {
    return (
      <SafeAreaView style={styles.center}>
        <Head>
          <title>Feed · EcoScan</title>
          <meta
            name="description"
            content="Live recycling activity from people you follow."
          />
        </Head>
        <Text style={styles.errorTitle}>Could not load your feed</Text>
        <Pressable
          style={styles.retryButton}
          onPress={() => {
            setStatus('loading');
            fetchPage(0, 'replace')
              .then((count) => {
                pageRef.current = 0;
                setStatus('ready');
                if (count === 0) void loadSuggestions();
              })
              .catch(() => setStatus('error'));
          }}
        >
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (status === 'loading' || sessionLoading) {
    return (
      <SafeAreaView style={styles.center}>
        <Head>
          <title>Feed · EcoScan</title>
          <meta
            name="description"
            content="Live recycling activity from people you follow."
          />
        </Head>
        <ActivityIndicator />
      </SafeAreaView>
    );
  }

  const isEmpty = activities.length === 0;

  return (
    <SafeAreaView style={styles.screen}>
      <Head>
        <title>Feed · EcoScan</title>
        <meta
          name="description"
          content="Live recycling activity from people you follow."
        />
      </Head>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Feed</Text>
      </View>

      {isEmpty ? (
        <FlatList
          data={suggestions}
          keyExtractor={(u) => u.id}
          contentContainerStyle={styles.emptyContainer}
          ListHeaderComponent={
            <View style={styles.emptyHeader}>
              <Ionicons name="people-outline" size={40} color="#71717a" />
              <Text style={styles.emptyTitle}>Your feed is empty</Text>
              <Text style={styles.emptySubtitle}>
                Follow people to fill your feed — their scans, badges and streaks show up here.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={[styles.suggestionRow, Platform.OS === 'web' && styles.suggestionRowWeb]}>
              <Pressable
                style={styles.suggestionMeta}
                onPress={() => void openPreview(item.id)}
                hitSlop={8}
              >
                <View style={styles.suggestionAvatar}>
                  <Text style={styles.avatarText}>{(item.name || '?').charAt(0).toUpperCase()}</Text>
                </View>
                <View style={styles.suggestionText}>
                  <Text style={styles.suggestionName} numberOfLines={1}>
                    {item.name || 'Recycler'}
                  </Text>
                  <Text style={styles.suggestionStats}>
                    {item.points ?? 0} pts · {item.current_streak ?? 0} day streak
                  </Text>
                </View>
              </Pressable>
              <FollowButton userId={item.id} onAnonTap={() => setSignInVisible(true)} />
            </View>
          )}
          ListEmptyComponent={
            <Text style={styles.emptyNoSuggestions}>
              No suggestions right now — start scanning to get the ball rolling.
            </Text>
          }
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />
          }
        />
      ) : (
        <FlatList
          data={activities}
          keyExtractor={(a) => a.id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <ActivityCard
              activity={item}
              isOwnUser={item.user_id === user?.id}
              onPressUser={(userId) => void openPreview(userId)}
              onToggleLike={(a) => void handleToggleLike(a)}
              onOpenComments={setCommentActivity}
            />
          )}
          onEndReachedThreshold={0.3}
          onEndReached={() => void onLoadMore()}
          ListFooterComponent={loadingMore ? <ActivityIndicator style={styles.more} /> : undefined}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />
          }
        />
      )}

      {commentActivity && (
        <CommentSheet
          activityId={commentActivity.id}
          visible
          currentUserId={user?.id ?? null}
          onClose={() => setCommentActivity(null)}
          onCommentAdded={handleCommentAdded}
        />
      )}

      {preview && (
        <PreviewSheet
          preview={preview}
          onClose={() => setPreview(null)}
          onAnonFollow={() => setSignInVisible(true)}
        />
      )}

      <SignInSheet
        visible={signInVisible}
        onClose={() => setSignInVisible(false)}
        onSignedIn={() => setSignInVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#fafafa',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    backgroundColor: '#fafafa',
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#18181b',
  },
  listContent: {
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  more: {
    marginVertical: 16,
  },
  emptyContainer: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  emptyHeader: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 48,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#18181b',
  },
  emptySubtitle: {
    fontSize: 14,
    color: '#71717a',
    textAlign: 'center',
  },
  emptyNoSuggestions: {
    color: '#71717a',
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 16,
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  suggestionRowWeb: {
    borderRadius: 16,
    boxShadow: '0 1px 2px rgba(11,18,13,.06), 0 8px 24px rgba(11,18,13,.08)',
  },
  suggestionMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 1,
  },
  suggestionAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#16a34a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  suggestionText: {
    flexShrink: 1,
  },
  suggestionName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#18181b',
  },
  suggestionStats: {
    fontSize: 13,
    color: '#71717a',
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#3f3f46',
  },
  retryButton: {
    backgroundColor: '#16a34a',
    borderRadius: 8,
    paddingHorizontal: 24,
    paddingVertical: 10,
  },
  retryText: {
    color: '#ffffff',
    fontWeight: '600',
  },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  sheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 24,
    paddingBottom: 32,
    gap: 16,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  previewHeaderMeta: {
    flex: 1,
  },
  previewAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#16a34a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewAvatarText: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '700',
  },
  previewName: {
    fontSize: 17,
    fontWeight: '700',
    color: '#18181b',
  },
  previewSub: {
    fontSize: 13,
    color: '#71717a',
  },
  previewSpinner: {
    marginVertical: 16,
  },
  previewError: {
    color: '#71717a',
    fontSize: 14,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  stat: {
    flex: 1,
    backgroundColor: '#f4f4f5',
    borderRadius: 12,
    alignItems: 'center',
    paddingVertical: 14,
    gap: 2,
  },
  statValue: {
    fontSize: 20,
    fontWeight: '800',
    color: '#18181b',
  },
  statLabel: {
    fontSize: 12,
    color: '#71717a',
  },
});
