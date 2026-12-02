// Scan tab: camera -> identify -> result card -> auto commitScan, with a
// manual category picker fallback when identification fails (one automatic
// retry first) and an offline queue indicator. Signed-out users are prompted
// to sign in at capture time.
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Head } from 'expo-router/head';

import CameraView from '../../components/CameraView';
import ResultCard, { type CommitState } from '../../components/ResultCard';
import {
  ApiError,
  commitScan,
  flushOfflineQueue,
  identify,
  isNetworkError,
} from '../../lib/api';
import { OAuthCanceledError, signInWithProvider, signUpEmail, useSession, verifyOtp } from '../../lib/auth';
import { queuedCount } from '../../lib/offlineQueue';
import type { Category, IdentifyResult } from '../../lib/types';
import { CATALOG } from '../../../supabase/functions/_shared/catalog';
import { pointsFor } from '../../../supabase/functions/_shared/points';

type ScanPhase = 'camera' | 'identifying' | 'result' | 'picker';

const CATEGORIES: Category[] = [
  'plastic',
  'paper',
  'glass',
  'metal',
  'organic',
  'ewaste',
  'hazardous',
  'other',
];

export default function ScanScreen() {
  const { session, user, loading: sessionLoading } = useSession();

  const [phase, setPhase] = useState<ScanPhase>('camera');
  const [result, setResult] = useState<IdentifyResult | null>(null);
  const [commitState, setCommitState] = useState<CommitState>('committing');
  const [imageUri, setImageUri] = useState<string>('');
  const [pendingQueued, setPendingQueued] = useState(0);
  const [authOpen, setAuthOpen] = useState(false);

  const refreshQueued = useCallback(async () => {
    try {
      setPendingQueued(await queuedCount());
    } catch {
      setPendingQueued(0);
    }
  }, []);

  // Drain anything queued from previous offline sessions on entry.
  useEffect(() => {
    flushOfflineQueue()
      .catch(() => undefined)
      .finally(() => {
        refreshQueued();
      });
  }, [refreshQueued]);

  // ---------------------------------------------------------------------------
  // Identify flow (one automatic retry, then the manual picker)
  // ---------------------------------------------------------------------------

  const identifyWithRetry = async (base64: string): Promise<IdentifyResult> => {
    try {
      return await identify(base64);
    } catch (err) {
      const retriable =
        isNetworkError(err) ||
        (err instanceof ApiError && (err.status === 502 || err.status >= 500));
      if (retriable) return await identify(base64);
      throw err;
    }
  };

  const startCommit = useCallback(
    (identified: IdentifyResult, uri: string) => {
      setResult(identified);
      setImageUri(uri);
      setCommitState('committing');
      setPhase('result');

      commitScan(identified, uri)
        .then(() => setCommitState('committed'))
        .catch((err: unknown) => {
          if (err instanceof ApiError && err.status === 0) {
            // Transport failure — the entry is now in the offline queue.
            setCommitState('queued');
            refreshQueued();
          } else {
            setCommitState('failed');
          }
        });
    },
    [refreshQueued]
  );

  const handleCaptured = useCallback(
    async (base64: string, uri: string) => {
      if (!session) {
        setAuthOpen(true);
        return;
      }
      setPhase('identifying');
      try {
        const identified = await identifyWithRetry(base64);
        startCommit(identified, uri);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          // Session expired mid-flow — prompt sign-in, stay on camera.
          setAuthOpen(true);
          setPhase('camera');
          return;
        }
        // Identification failed (providers down or offline) — manual picker.
        setPhase('picker');
      }
    },
    [session, startCommit]
  );

  const handleManualPick = useCallback(
    (category: Category) => {
      const entry = CATALOG[category];
      startCommit(
        {
          item: entry.item,
          category: entry.category,
          bin: entry.bin,
          tip: entry.tip,
          // Manual fallback: reduced points, confidence 0.
          points: pointsFor(category, 0),
          provider: 'manual',
        },
        imageUri
      );
    },
    [imageUri, startCommit]
  );

  const resetToCamera = useCallback(() => {
    setResult(null);
    setPhase('camera');
  }, []);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  if (sessionLoading) {
    return (
      <View style={[styles.fill, styles.center]}>
        <Head>
          <title>Scan · EcoScan</title>
          <meta
            name="description"
            content="Point your camera at an item to identify its material."
          />
        </Head>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      <Head>
        <title>Scan · EcoScan</title>
        <meta
          name="description"
          content="Point your camera at an item to identify its material."
        />
      </Head>
      {phase === 'camera' && (
        <>
          <CameraView
            onCaptured={handleCaptured}
            locked={!session}
            onLockedPress={() => setAuthOpen(true)}
          />
          {pendingQueued > 0 && (
            <View style={styles.queuedBanner}>
              <Text style={styles.queuedText}>
                {pendingQueued} scan{pendingQueued === 1 ? '' : 's'} queued —
                will sync when back online
              </Text>
            </View>
          )}
        </>
      )}

      {phase === 'identifying' && (
        <View style={[styles.fill, styles.center, styles.identifyingBox]}>
          <ActivityIndicator size="large" />
          <Text style={styles.identifyingText}>Identifying item…</Text>
        </View>
      )}

      {phase === 'result' && result && (
        <ResultCard
          result={result}
          commitState={commitState}
          onScanAgain={resetToCamera}
        />
      )}

      {phase === 'picker' && (
        <ManualPickerSheet
          onPick={handleManualPick}
          onCancel={resetToCamera}
        />
      )}

      <AuthSheet visible={authOpen} onClose={() => setAuthOpen(false)} />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Manual picker — bottom sheet listing the Category union. Each pick awards
// reduced points via the shared pointsFor fallback (confidence 0).
// ---------------------------------------------------------------------------

function ManualPickerSheet({
  onPick,
  onCancel,
}: {
  onPick: (category: Category) => void;
  onCancel: () => void;
}) {
  return (
    <View style={[styles.fill, styles.pickerBox]}>
      <Text style={styles.pickerTitle}>Pick what you scanned</Text>
      <Text style={styles.pickerSubtitle}>
        Identification is unavailable right now. Choosing a category still
        records your scan with reduced points.
      </Text>
      <ScrollView contentContainerStyle={styles.pickerList}>
        {CATEGORIES.map((category) => {
          const entry = CATALOG[category];
          return (
              <Pressable
                key={category}
                style={({ pressed }) => [
                  styles.pickerRow,
                  pressed && styles.pickerRowPressed,
                ]}
                onPress={() => onPick(category)}
              >
                <View style={styles.pickerTextWrap}>
                  <Text style={styles.pickerItem}>{entry.item}</Text>
                  <Text style={styles.pickerBin}>{entry.bin}</Text>
                </View>
                <Text style={styles.pickerPoints}>
                  +{pointsFor(category, 0)}
                </Text>
          </Pressable>
        );
      })}
      </ScrollView>
      <Pressable style={styles.cancelButton} onPress={onCancel}>
        <Text style={styles.cancelText}>Cancel</Text>
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Sign-in sheet — social OAuth + email OTP (shown at capture time).
// ---------------------------------------------------------------------------

function AuthSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [stage, setStage] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setStage('email');
    setCode('');
    setError(null);
    setBusy(false);
  }, [visible]);

  const sendCode = async () => {
    setError(null);
    setBusy(true);
    try {
      await signUpEmail(email.trim());
      setStage('code');
    } catch {
      setError('Could not send the code. Check the address and try again.');
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setError(null);
    setBusy(true);
    try {
      await verifyOtp(email.trim(), code.trim());
      onClose(); // useSession picks the session up via onAuthStateChange
    } catch {
      setError('That code did not match. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const social = async (provider: 'google' | 'facebook') => {
    setError(null);
    setBusy(true);
    try {
      await signInWithProvider(provider);
      onClose(); // useSession picks the session up via onAuthStateChange
    } catch (e) {
      // User closing the browser is a normal flow, not an error worth surfacing.
      if (!(e instanceof OAuthCanceledError)) {
        setError(e instanceof Error ? e.message : 'Sign-in failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.sheetOverlay}>
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Sign in to scan</Text>
            <Pressable onPress={onClose} hitSlop={12}>
              <Text style={styles.sheetClose}>Close</Text>
            </Pressable>
          </View>
          <Text style={styles.sheetBody}>
            Browsing the feed works without an account. Scanning needs one so
            your points and streak are yours.
          </Text>

          <Pressable
            style={({ pressed }) => [
              styles.socialButton,
              pressed && styles.pressed,
            ]}
            onPress={() => {
              void social('google');
            }}
            disabled={busy}
          >
            <Text style={styles.socialButtonText}>Continue with Google</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [
              styles.facebookButton,
              pressed && styles.pressed,
            ]}
            onPress={() => {
              void social('facebook');
            }}
            disabled={busy}
          >
            <Text style={styles.primaryButtonText}>Continue with Facebook</Text>
          </Pressable>

          {stage === 'email' ? (
            <>
              <TextInput
                style={styles.input}
                placeholder="you@example.com"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
              />
              <Pressable
                style={[styles.primaryButton, !email.trim() && styles.disabled]}
                onPress={sendCode}
                disabled={busy || !email.trim()}
              >
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryButtonText}>Send code</Text>
                )}
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.codeSent}>
                Code sent to {email.trim()}. Check your inbox.
              </Text>
              <TextInput
                style={styles.input}
                placeholder="6-digit code"
                autoCapitalize="none"
                keyboardType="number-pad"
                value={code}
                onChangeText={setCode}
              />
              <Pressable
                style={[styles.primaryButton, !code.trim() && styles.disabled]}
                onPress={verify}
                disabled={busy || !code.trim()}
              >
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryButtonText}>Verify</Text>
                )}
              </Pressable>
            </>
          )}

          {error && <Text style={styles.errorText}>{error}</Text>}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#F5F5F4' },
  center: { alignItems: 'center', justifyContent: 'center' },
  queuedBanner: {
    position: 'absolute',
    top: 16,
    left: 16,
    right: 16,
    backgroundColor: 'rgba(0,0,0,0.8)',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  queuedText: { color: '#fff', fontSize: 13, textAlign: 'center' },
  identifyingBox: { gap: 16, padding: 24 },
  identifyingText: { fontSize: 16, color: '#555' },
  pickerBox: { padding: 24, paddingBottom: 32 },
  pickerTitle: { fontSize: 22, fontWeight: '700', color: '#111' },
  pickerSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: '#666',
    marginTop: 8,
    marginBottom: 16,
  },
  pickerList: { gap: 10, paddingBottom: 8 },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e2e0',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  pickerRowPressed: { backgroundColor: '#ECECEA' },
  pickerTextWrap: { flex: 1 },
  pickerItem: { fontSize: 16, fontWeight: '600', color: '#111' },
  pickerBin: { fontSize: 13, color: '#888', marginTop: 2 },
  pickerPoints: { fontSize: 15, fontWeight: '700', color: '#111' },
  cancelButton: { alignItems: 'center', paddingVertical: 14 },
  cancelText: { fontSize: 15, color: '#777' },
  sheetOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 24,
    paddingBottom: 40,
    gap: 14,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: '#111' },
  sheetClose: { fontSize: 15, color: '#888' },
  sheetBody: { fontSize: 14, lineHeight: 20, color: '#666' },
  socialButton: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  socialButtonText: { color: '#111', fontSize: 16, fontWeight: '600' },
  facebookButton: {
    backgroundColor: '#1877f2',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: '#111',
  },
  primaryButton: {
    backgroundColor: '#111',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  disabled: { opacity: 0.4 },
  primaryButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  codeSent: { fontSize: 14, color: '#666' },
  errorText: { fontSize: 14, color: '#C62828' },
  pressed: { opacity: 0.8 },
});
