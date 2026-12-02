import { Ionicons } from '@expo/vector-icons';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Activity, Category } from '../lib/types';

// Relative timestamp ("now", "5m", "2h", "3d", else a short date). Exported
// so CommentSheet formats times the same way.
export function timeAgo(iso: string): string {
  const seconds = Math.max(
    0,
    Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  );
  if (seconds < 60) return 'now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

const CATEGORY_COLORS: Record<Category, { bg: string; text: string }> = {
  plastic: { bg: '#dbeafe', text: '#1d4ed8' },
  paper: { bg: '#fef3c7', text: '#b45309' },
  glass: { bg: '#d1fae5', text: '#047857' },
  metal: { bg: '#e4e4e7', text: '#3f3f46' },
  organic: { bg: '#dcfce7', text: '#15803d' },
  ewaste: { bg: '#fce7f3', text: '#be185d' },
  hazardous: { bg: '#fee2e2', text: '#b91c1c' },
  other: { bg: '#f4f4f5', text: '#52525b' },
};

// Payload readers — activity payloads are written by the 009 triggers:
//   scan:   { entry_id, item, material, points }
//   badge:  { badge_id, badge_name }
//   streak: { streak_count }
// Read defensively so an older payload shape never crashes the feed.
function str(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function ActivityBody({ activity }: { activity: Activity }) {
  if (activity.type === 'scan') {
    const item = str(activity.payload.item, 'an item');
    const material = str(activity.payload.material, str(activity.payload.category, 'other'));
    const points = num(activity.payload.points);
    const colors = CATEGORY_COLORS[material as Category] ?? CATEGORY_COLORS.other;
    return (
      <View style={styles.body}>
        <Text style={styles.bodyText}>
          recycled <Text style={styles.bold}>{item}</Text>
        </Text>
        <View style={styles.metaRow}>
          <View style={[styles.chip, { backgroundColor: colors.bg }]}>
            <Text style={[styles.chipText, { color: colors.text }]}>{material}</Text>
          </View>
          {points !== null && <Text style={styles.points}>+{points} pts</Text>}
        </View>
      </View>
    );
  }

  if (activity.type === 'badge') {
    const badge = str(activity.payload.badge_name, str(activity.payload.badge, 'a badge'));
    return (
      <View style={styles.badgeRow}>
        <Ionicons name="ribbon-outline" size={18} color="#16a34a" />
        <Text style={styles.bodyText}>
          earned the <Text style={styles.bold}>{badge}</Text> badge
        </Text>
      </View>
    );
  }

  // streak
  const streak = num(activity.payload.streak_count) ?? num(activity.payload.count) ?? 0;
  return (
    <View style={styles.badgeRow}>
      <Ionicons name="flame" size={18} color="#f97316" />
      <Text style={styles.bodyText}>
        hit a <Text style={styles.bold}>{streak}-day</Text> recycling streak
      </Text>
    </View>
  );
}

export default function ActivityCard({
  activity,
  isOwnUser,
  onPressUser,
  onToggleLike,
  onOpenComments,
}: {
  activity: Activity;
  isOwnUser: boolean;
  onPressUser: (userId: string) => void;
  onToggleLike: (activity: Activity) => void;
  onOpenComments: (activity: Activity) => void;
}) {
  const initial = (activity.profile.username || '?').charAt(0).toUpperCase();

  return (
    <View style={[styles.card, Platform.OS === 'web' && styles.cardWeb]}>
      <View style={styles.headerRow}>
        <Pressable
          style={styles.userRow}
          onPress={() => onPressUser(activity.user_id)}
          hitSlop={8}
        >
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
          <Text style={styles.username} numberOfLines={1}>
            {activity.profile.username}
            {isOwnUser ? ' (you)' : ''}
          </Text>
        </Pressable>
        <Text style={styles.time}>{timeAgo(activity.created_at)}</Text>
      </View>

      <ActivityBody activity={activity} />

      <View style={styles.footerRow}>
        <Pressable
          style={styles.action}
          onPress={() => onToggleLike(activity)}
          hitSlop={8}
        >
          <Ionicons
            name={activity.liked_by_me ? 'heart' : 'heart-outline'}
            size={20}
            color={activity.liked_by_me ? '#dc2626' : '#71717a'}
          />
          <Text style={[styles.actionText, activity.liked_by_me && styles.actionTextActive]}>
            {activity.like_count}
          </Text>
        </Pressable>
        <Pressable style={styles.action} onPress={() => onOpenComments(activity)} hitSlop={8}>
          <Ionicons name="chatbubble-outline" size={20} color="#71717a" />
          <Text style={styles.actionText}>{activity.comment_count}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },
  cardWeb: {
    borderRadius: 16,
    boxShadow: '0 1px 2px rgba(11,18,13,.06), 0 8px 24px rgba(11,18,13,.08)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 1,
  },
  avatar: {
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
  username: {
    fontSize: 15,
    fontWeight: '600',
    color: '#18181b',
    flexShrink: 1,
  },
  time: {
    fontSize: 13,
    color: '#71717a',
  },
  body: {
    gap: 8,
  },
  bodyText: {
    fontSize: 15,
    color: '#3f3f46',
  },
  bold: {
    fontWeight: '700',
    color: '#18181b',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  points: {
    fontSize: 13,
    fontWeight: '700',
    color: '#16a34a',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 24,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionText: {
    fontSize: 14,
    color: '#71717a',
  },
  actionTextActive: {
    color: '#dc2626',
    fontWeight: '600',
  },
});
