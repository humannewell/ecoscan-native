import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Head } from 'expo-router/head';

import BadgeGrid, { UserBadge } from '../../components/BadgeGrid';
import SignInSheet from '../../components/SignInSheet';
import StatRow, { ProfileStats } from '../../components/StatRow';
import { signOut, useSession } from '../../lib/auth';
import { supabase } from '../../lib/supabase';

interface ProfileData {
  name: string;
  stats: ProfileStats;
  badges: UserBadge[];
}

// Profile tab. Signed-in: username edit (profiles.name — uniqueness is the
// server's concern via the profiles trigger), stats, badge grid. Signed-out:
// sign-in sheet. Avatar renders the name initial — profiles has no
// avatar_url column yet.
export default function ProfileScreen() {
  const { session, user, loading } = useSession();
  const [data, setData] = useState<ProfileData | null>(null);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);

  const loadProfile = useCallback(async (uid: string) => {
    setFetching(true);
    setError(null);
    try {
      const [profileRes, countRes, badgesRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('name, points, current_streak')
          .eq('id', uid)
          .single(),
        supabase
          .from('recycling_entries')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', uid),
        supabase
          .from('user_badges')
          .select('badge_id, created_at, badge:badges ( name, description, image_url )')
          .eq('user_id', uid)
          .order('created_at', { ascending: false }),
      ]);

      if (profileRes.error) throw new Error(profileRes.error.message);
      if (countRes.error) throw new Error(countRes.error.message);
      if (badgesRes.error) throw new Error(badgesRes.error.message);

      const p = profileRes.data as {
        name: string | null;
        points: number | null;
        current_streak: number | null;
      };
      setData({
        name: p.name ?? 'recycler',
        stats: {
          totalScans: countRes.count ?? 0,
          points: p.points ?? 0,
          currentStreak: p.current_streak ?? 0,
        },
        badges: (badgesRes.data ?? []) as unknown as UserBadge[],
      });
      setNameDraft(p.name ?? 'recycler');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load profile');
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    if (user) void loadProfile(user.id);
  }, [user, loadProfile]);

  // Signed out (once session state resolves): nudge to sign in.
  useEffect(() => {
    if (!loading && !session) setSheetOpen(true);
  }, [loading, session]);

  const saveName = async () => {
    if (!user) return;
    const name = nameDraft.trim();
    if (name.length === 0) return;
    setSavingName(true);
    const { error: err } = await supabase
      .from('profiles')
      .update({ name })
      .eq('id', user.id);
    setSavingName(false);
    if (err) {
      setError(err.message);
      return;
    }
    setData((d) => (d ? { ...d, name } : d));
    setEditingName(false);
  };

  if (loading || (session && (fetching || (data === null && !error)))) {
    return (
      <View style={styles.center}>
        <Head>
          <title>Profile · EcoScan</title>
          <meta name="description" content="Your points, streak and badges." />
        </Head>
        <ActivityIndicator />
      </View>
    );
  }

  if (!session) {
    return (
      <View style={styles.center}>
        <Head>
          <title>Profile · EcoScan</title>
          <meta name="description" content="Your points, streak and badges." />
        </Head>
        <Text style={styles.signedOutTitle}>You're browsing signed out</Text>
        <Text style={styles.signedOutBody}>
          Sign in to track your scans, points, streak and badges.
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
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <Head>
        <title>Profile · EcoScan</title>
        <meta name="description" content="Your points, streak and badges." />
      </Head>
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Text style={styles.avatarInitial}>
            {(data?.name ?? '?').charAt(0).toUpperCase()}
          </Text>
        </View>
        {editingName ? (
          <View style={styles.nameEditRow}>
            <TextInput
              style={styles.nameInput}
              value={nameDraft}
              onChangeText={setNameDraft}
              maxLength={40}
              autoFocus
            />
            <Pressable
              style={styles.nameSave}
              disabled={savingName || nameDraft.trim().length === 0}
              onPress={() => {
                void saveName();
              }}
            >
              <Text style={styles.nameSaveText}>Save</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable onLongPress={() => setEditingName(true)}>
            <Text style={styles.username}>{data?.name ?? 'recycler'}</Text>
            <Text style={styles.editHint}>Long-press name to edit</Text>
          </Pressable>
        )}
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      {data && (
        <>
          <StatRow stats={data.stats} />

          <Text style={styles.sectionTitle}>Badges</Text>
          <BadgeGrid badges={data.badges} />

          <Pressable
            style={styles.signOut}
            onPress={() => {
              void signOut();
            }}
          >
            <Text style={styles.signOutText}>Sign out</Text>
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
    scroll: {
      flex: 1,
      backgroundColor: '#ffffff',
    },
    content: {
      padding: 16,
      gap: 16,
    },
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
      gap: 8,
      backgroundColor: '#ffffff',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    avatar: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: '#dcfce7',
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarInitial: {
      fontSize: 24,
      fontWeight: '700',
      color: '#16a34a',
    },
    username: {
      fontSize: 20,
      fontWeight: '700',
    },
    editHint: {
      fontSize: 12,
      color: '#a1a1aa',
    },
    nameEditRow: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    nameInput: {
      flex: 1,
      borderWidth: 1,
      borderColor: '#d4d4d8',
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 6,
      fontSize: 16,
    },
    nameSave: {
      backgroundColor: '#16a34a',
      borderRadius: 8,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    nameSaveText: {
      color: '#ffffff',
      fontWeight: '600',
    },
    sectionTitle: {
      fontSize: 16,
      fontWeight: '700',
      marginTop: 8,
    },
    error: {
      color: '#dc2626',
      fontSize: 13,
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
    signOut: {
      alignItems: 'center',
      paddingVertical: 12,
      marginTop: 16,
    },
    signOutText: {
      color: '#dc2626',
      fontWeight: '600',
    },
});
