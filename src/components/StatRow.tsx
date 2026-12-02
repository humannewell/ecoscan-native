import { Platform, StyleSheet, Text, View } from 'react-native';

// Stats shown on the Profile tab: total scans, lifetime points, current
// streak. Points come from profiles.points; the streak from
// profiles.current_streak (001 schema — the plan's "streak_count" name maps
// to this column); total scans is a count of recycling_entries.
export interface ProfileStats {
  totalScans: number;
  points: number;
  currentStreak: number;
}

export default function StatRow({ stats }: { stats: ProfileStats }) {
  return (
    <View style={styles.row}>
      <View style={[styles.tile, Platform.OS === 'web' && styles.tileWeb]}>
        <Text style={styles.value}>{stats.totalScans}</Text>
        <Text style={styles.label}>Scans</Text>
      </View>
      <View style={[styles.tile, Platform.OS === 'web' && styles.tileWeb]}>
        <Text style={styles.value}>{stats.points}</Text>
        <Text style={styles.label}>Points</Text>
      </View>
      <View style={[styles.tile, Platform.OS === 'web' && styles.tileWeb]}>
        <Text style={styles.value}>{stats.currentStreak}</Text>
        <Text style={styles.label}>Streak</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  tile: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: '#f4f4f5',
    borderRadius: 12,
    paddingVertical: 16,
  },
  tileWeb: {
    borderRadius: 16,
    boxShadow: '0 1px 2px rgba(11,18,13,.06), 0 8px 24px rgba(11,18,13,.08)',
  },
  value: {
    fontSize: 22,
    fontWeight: '700',
  },
  label: {
    marginTop: 4,
    fontSize: 12,
    color: '#71717a',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
});
