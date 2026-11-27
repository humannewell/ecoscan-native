// Identify result card: item name, category chip, bin, tip and the animated
// +points moment. Shows the commit outcome inline (recording / recorded /
// queued offline / failed) so the card never sits in a dead state.
import { useEffect, useRef } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type { Category, IdentifyResult } from '../lib/types';

export type CommitState = 'committing' | 'committed' | 'queued' | 'failed';

interface ResultCardProps {
  result: IdentifyResult;
  commitState: CommitState;
  onScanAgain: () => void;
}

const CHIP_COLORS: Record<Category, string> = {
  plastic: '#2196F3',
  paper: '#8D6E63',
  glass: '#26C6DA',
  metal: '#78909C',
  organic: '#66BB6A',
  ewaste: '#5C6BC0',
  hazardous: '#EF5350',
  other: '#9E9E9E',
};

const COMMIT_COPY: Record<CommitState, string> = {
  committing: 'Recording your scan…',
  committed: 'Scan recorded.',
  queued: 'Saved offline — will sync when you are back online.',
  failed: 'Could not record the scan. Scan again to retry.',
};

export default function ResultCard({
  result,
  commitState,
  onScanAgain,
}: ResultCardProps) {
  const pointsAnim = useRef(new Animated.Value(0)).current;

  // +points pops in once, with a short delay so the card lands first.
  useEffect(() => {
    Animated.sequence([
      Animated.delay(250),
      Animated.spring(pointsAnim, {
        toValue: 1,
        useNativeDriver: true,
        bounciness: 8,
      }),
    ]).start();
  }, [pointsAnim]);

  const providerLabel = result.provider === 'manual' ? 'Manually picked' : 'AI identified';

  return (
    <View style={styles.container}>
      <Animated.View
        style={[
          styles.pointsBadge,
          {
            opacity: pointsAnim,
            transform: [
              {
                translateY: pointsAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-14, 0],
                }),
              },
              {
                scale: pointsAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.7, 1],
                }),
              },
            ],
          },
        ]}
      >
        <Text style={styles.pointsText}>+{result.points}</Text>
        <Text style={styles.pointsUnit}>pts</Text>
      </Animated.View>

      <Text style={styles.item}>{result.item}</Text>
      <Text style={styles.provider}>{providerLabel}</Text>

      <View style={styles.chipRow}>
        <View
          style={[styles.chip, { backgroundColor: CHIP_COLORS[result.category] }]}
        >
          <Text style={styles.chipText}>{result.category}</Text>
        </View>
        <View style={styles.binPill}>
          <Text style={styles.binText}>{result.bin}</Text>
        </View>
      </View>

      <Text style={styles.tip}>{result.tip}</Text>

      <Text
        style={[
          styles.commitLine,
          commitState === 'failed' && styles.commitLineError,
          commitState === 'queued' && styles.commitLineQueued,
        ]}
      >
        {COMMIT_COPY[commitState]}
      </Text>

      <Pressable
        style={({ pressed }) => [
          styles.againButton,
          pressed && styles.againPressed,
        ]}
        onPress={onScanAgain}
      >
        <Text style={styles.againText}>Scan again</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F4',
    alignItems: 'center',
    padding: 24,
    paddingTop: 64,
  },
  pointsBadge: {
    flexDirection: 'row',
    alignItems: 'baseline',
    backgroundColor: '#111',
    borderRadius: 999,
    paddingHorizontal: 20,
    paddingVertical: 10,
    marginBottom: 20,
  },
  pointsText: { color: '#fff', fontSize: 28, fontWeight: '700' },
  pointsUnit: { color: '#bbb', fontSize: 14, marginLeft: 4 },
  item: { fontSize: 24, fontWeight: '700', color: '#111', textAlign: 'center' },
  provider: {
    fontSize: 13,
    color: '#888',
    marginTop: 4,
    marginBottom: 16,
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  chipText: { color: '#fff', fontSize: 13, fontWeight: '600', textTransform: 'uppercase' },
  binPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#ccc',
    backgroundColor: '#fff',
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  binText: { color: '#333', fontSize: 13, fontWeight: '600' },
  tip: {
    fontSize: 15,
    lineHeight: 22,
    color: '#444',
    textAlign: 'center',
    marginBottom: 20,
  },
  commitLine: { fontSize: 14, color: '#2E7D32', marginBottom: 24 },
  commitLineError: { color: '#C62828' },
  commitLineQueued: { color: '#B26A00' },
  againButton: {
    backgroundColor: '#111',
    borderRadius: 12,
    paddingHorizontal: 32,
    paddingVertical: 14,
  },
  againPressed: { opacity: 0.8 },
  againText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
