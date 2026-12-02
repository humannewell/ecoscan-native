import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Head } from 'expo-router/head';

import SignInSheet from '../../components/SignInSheet';
import { useSession } from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import type { Category, Entry } from '../../lib/types';

// v1 caps the history fetch at 500 rows; filtering happens locally.
const HISTORY_CAP = 500;

const CATEGORIES: Array<Category | 'all'> = [
  'all',
  'plastic',
  'paper',
  'glass',
  'metal',
  'organic',
  'ewaste',
  'hazardous',
  'other',
];

// Quick date-range presets; "date range" filtering is local over the fetched
// rows (no server-side pagination in v1).
const RANGES: Array<{ label: string; days: number | null }> = [
  { label: 'All time', days: null },
  { label: '30 days', days: 30 },
  { label: '7 days', days: 7 },
];

const CATEGORY_COLORS: Record<Category, string> = {
  plastic: '#0ea5e9',
  paper: '#d97706',
  glass: '#16a34a',
  metal: '#64748b',
  organic: '#84cc16',
  ewaste: '#8b5cf6',
  hazardous: '#dc2626',
  other: '#14b8a6',
};

interface Section {
  title: string;
  data: Entry[];
}

function dayLabel(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

// Group entries (already sorted desc) into day sections.
function groupByDay(entries: Entry[]): Section[] {
  const sections: Section[] = [];
  for (const entry of entries) {
    const title = dayLabel(entry.created_at);
    const last = sections[sections.length - 1];
    if (last && last.title === title) {
      last.data.push(entry);
    } else {
      sections.push({ title, data: [entry] });
    }
  }
  return sections;
}

export default function HistoryScreen() {
  const { session, user, loading } = useSession();
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [category, setCategory] = useState<Category | 'all'>('all');
  const [rangeIdx, setRangeIdx] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);

  const loadHistory = useCallback(async (uid: string) => {
    setFetching(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from('recycling_entries')
        .select(
          'id, user_id, item, material, points, latitude, longitude, address, location_name, created_at'
        )
        .eq('user_id', uid)
        .order('created_at', { ascending: false })
        .limit(HISTORY_CAP);
      if (err) throw new Error(err.message);
      setEntries((data ?? []) as Entry[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load history');
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    if (user) void loadHistory(user.id);
  }, [user, loadHistory]);

  useEffect(() => {
    if (!loading && !session) setSheetOpen(true);
  }, [loading, session]);

  const filtered = useMemo(() => {
    if (!entries) return [];
    const days = RANGES[rangeIdx].days;
    const cutoff = days ? Date.now() - days * 24 * 60 * 60 * 1000 : null;
    return entries.filter(
      (e) =>
        (category === 'all' || e.material === category) &&
        (cutoff === null || new Date(e.created_at).getTime() >= cutoff)
    );
  }, [entries, category, rangeIdx]);

  const sections = useMemo(() => groupByDay(filtered), [filtered]);

  if (loading || (session && fetching && entries === null)) {
    return (
      <View style={styles.center}>
        <Head>
          <title>History · EcoScan</title>
          <meta
            name="description"
            content="Everything you've scanned and sorted."
          />
        </Head>
        <ActivityIndicator />
      </View>
    );
  }

  if (!session) {
    return (
      <View style={styles.center}>
        <Head>
          <title>History · EcoScan</title>
          <meta
            name="description"
            content="Everything you've scanned and sorted."
          />
        </Head>
        <Text style={styles.signedOutTitle}>Your scan history lives here</Text>
        <Text style={styles.signedOutBody}>
          Sign in to see everything you've recycled.
        </Text>
        <Pressable style={styles.primaryButton} onPress={() => setSheetOpen(true)}>
          <Text style={styles.primaryButtonText}>Sign in</Text>
        </Pressable>
        <SignInSheet
          visible={sheetOpen}
          onClose={() => setSheetOpen(false)}
          onSignedIn={() => setSheetOpen(false)}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Head>
        <title>History · EcoScan</title>
        <meta
          name="description"
          content="Everything you've scanned and sorted."
        />
      </Head>
      <View style={styles.filters}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {CATEGORIES.map((c) => (
            <Pressable
              key={c}
              style={[styles.chip, category === c && styles.chipActive]}
              onPress={() => setCategory(c)}
            >
              <Text
                style={[
                  styles.chipText,
                  category === c && styles.chipTextActive,
                ]}
              >
                {c}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        <View style={styles.rangeRow}>
          {RANGES.map((r, i) => (
            <Pressable
              key={r.label}
              style={[styles.chip, rangeIdx === i && styles.chipActive]}
              onPress={() => setRangeIdx(i)}
            >
              <Text
                style={[
                  styles.chipText,
                  rangeIdx === i && styles.chipTextActive,
                ]}
              >
                {r.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      {sections.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.emptyTitle}>No scans in this range</Text>
          <Text style={styles.emptyBody}>
            Head to the Scan tab to recycle your first item.
          </Text>
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(e) => e.id}
          renderSectionHeader={({ section }) => (
            <Text style={styles.dayHeader}>{section.title}</Text>
          )}
          renderItem={({ item }) => {
            const chipColor =
              CATEGORY_COLORS[item.material as Category] ??
              CATEGORY_COLORS.other;
            return (
              <View style={styles.row}>
                <View style={styles.rowMain}>
                  <Text style={styles.item} numberOfLines={1}>
                    {item.item}
                  </Text>
                  <View
                    style={[styles.categoryChip, { backgroundColor: chipColor }]}
                  >
                    <Text style={styles.categoryText}>{item.material}</Text>
                  </View>
                </View>
                <View style={styles.rowSide}>
                  <Text style={styles.points}>+{item.points}</Text>
                  <Text style={styles.time}>{timeLabel(item.created_at)}</Text>
                </View>
              </View>
            );
          }}
          contentContainerStyle={styles.listContent}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
    backgroundColor: '#ffffff',
  },
  filters: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
  },
  rangeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  chip: {
    borderRadius: 9999,
    backgroundColor: '#f4f4f5',
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginRight: 8,
  },
  chipActive: {
    backgroundColor: '#16a34a',
  },
  chipText: {
    fontSize: 13,
    color: '#3f3f46',
    textTransform: 'capitalize',
  },
  chipTextActive: {
    color: '#ffffff',
    fontWeight: '600',
  },
  error: {
    color: '#dc2626',
    fontSize: 13,
    paddingHorizontal: 16,
  },
  dayHeader: {
    fontSize: 13,
    fontWeight: '700',
    color: '#71717a',
    textTransform: 'uppercase',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 4,
    backgroundColor: '#ffffff',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e4e4e7',
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginRight: 8,
  },
  item: {
    fontSize: 15,
    flexShrink: 1,
  },
  categoryChip: {
    borderRadius: 9999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  categoryText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#ffffff',
    textTransform: 'capitalize',
  },
  rowSide: {
    alignItems: 'flex-end',
  },
  points: {
    fontSize: 15,
    fontWeight: '700',
    color: '#16a34a',
  },
  time: {
    fontSize: 12,
    color: '#a1a1aa',
  },
  listContent: {
    paddingBottom: 24,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  emptyBody: {
    fontSize: 14,
    color: '#71717a',
    textAlign: 'center',
  },
  signedOutTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  signedOutBody: {
    fontSize: 14,
    color: '#71717a',
    textAlign: 'center',
  },
  primaryButton: {
    backgroundColor: '#16a34a',
    borderRadius: 8,
    paddingHorizontal: 24,
    paddingVertical: 12,
    marginTop: 8,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontWeight: '600',
  },
});
