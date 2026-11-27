import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { follow, isFollowing, unfollow } from '../lib/api';
import { useSession } from '../lib/auth';

// Follow/Unfollow pill. Reads the current state on mount, toggles
// optimistically and rolls back on failure. Anonymous taps route to
// onAnonTap (the feed opens the sign-in sheet); Alert is the fallback.
export default function FollowButton({
  userId,
  onAnonTap,
  onChange,
}: {
  userId: string;
  onAnonTap?: () => void;
  onChange?: (following: boolean) => void;
}) {
  const { user } = useSession();
  const [following, setFollowing] = useState<boolean | null>(null); // null = loading
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let mounted = true;
    if (!user) {
      setFollowing(false);
      return;
    }
    isFollowing(userId)
      .then((f) => {
        if (mounted) setFollowing(f);
      })
      .catch(() => {
        if (mounted) setFollowing(false);
      });
    return () => {
      mounted = false;
    };
  }, [userId, user]);

  const toggle = async () => {
    if (!user) {
      if (onAnonTap) onAnonTap();
      else Alert.alert('Sign in', 'Sign in to follow people.');
      return;
    }
    if (following === null || busy) return;
    const next = !following;
    setBusy(true);
    setFollowing(next); // optimistic
    try {
      if (next) {
        await follow(userId);
      } else {
        await unfollow(userId);
      }
      onChange?.(next);
    } catch (e) {
      setFollowing(!next); // rollback
      Alert.alert('Error', e instanceof Error ? e.message : 'Could not update follow');
    } finally {
      setBusy(false);
    }
  };

  if (following === null) {
    return (
      <View style={[styles.pill, styles.pillLoading]}>
        <ActivityIndicator size="small" color="#16a34a" />
      </View>
    );
  }

  return (
    <Pressable
      style={[styles.pill, following ? styles.pillFollowing : styles.pillFollow]}
      disabled={busy}
      onPress={() => {
        void toggle();
      }}
    >
      <Ionicons
        name={following ? 'checkmark' : 'person-add-outline'}
        size={14}
        color={following ? '#3f3f46' : '#ffffff'}
      />
      <Text style={[styles.label, following && styles.labelFollowing]}>
        {following ? 'Following' : 'Follow'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignSelf: 'flex-start',
  },
  pillLoading: {
    paddingHorizontal: 20,
  },
  pillFollow: {
    backgroundColor: '#16a34a',
  },
  pillFollowing: {
    backgroundColor: '#f4f4f5',
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#ffffff',
  },
  labelFollowing: {
    color: '#3f3f46',
  },
});
