import { Image, StyleSheet, Text, View } from 'react-native';

// One earned badge: the user_badges row joined with its badges row.
export interface UserBadge {
  badge_id: string;
  created_at: string;
  badge: {
    name: string;
    description: string;
    image_url: string | null;
  };
}

// Grid of earned badges (user_badges join badges). Badges without artwork
// render their initial in a tile; empty state explains how to earn badges.
export default function BadgeGrid({ badges }: { badges: UserBadge[] }) {
  if (badges.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyTitle}>No badges yet</Text>
        <Text style={styles.emptyBody}>
          Scan items and keep your streak going to earn badges.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.grid}>
      {badges.map((b) => (
        <View key={b.badge_id} style={styles.cell}>
          <View style={styles.art}>
            {b.badge.image_url ? (
              <Image source={{ uri: b.badge.image_url }} style={styles.image} />
            ) : (
              <Text style={styles.initial}>{b.badge.name.charAt(0)}</Text>
            )}
          </View>
          <Text style={styles.name} numberOfLines={1}>
            {b.badge.name}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  cell: {
    width: '30%',
    flexGrow: 1,
    alignItems: 'center',
  },
  art: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#f4f4f5',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: {
    width: 64,
    height: 64,
  },
  initial: {
    fontSize: 24,
    fontWeight: '700',
    color: '#71717a',
  },
  name: {
    marginTop: 6,
    fontSize: 12,
    textAlign: 'center',
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  emptyBody: {
    marginTop: 4,
    fontSize: 13,
    color: '#71717a',
    textAlign: 'center',
  },
});
