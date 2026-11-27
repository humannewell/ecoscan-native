import { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';

import { signInWithApple, signUpEmail, verifyOtp } from '../lib/auth';

// Email-OTP sign-in sheet (plus Sign in with Apple on iOS). Send code ->
// paste 6-digit code -> verified. The parent closes the sheet on
// onSignedIn; useSession() updates everywhere via onAuthStateChange.
export default function SignInSheet({
  visible,
  onClose,
  onSignedIn,
}: {
  visible: boolean;
  onClose: () => void;
  onSignedIn: () => void;
}) {
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendCode = async () => {
    setError(null);
    setBusy(true);
    try {
      await signUpEmail(email.trim());
      setCodeSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the code');
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setError(null);
    setBusy(true);
    try {
      await verifyOtp(email.trim(), token.trim());
      onSignedIn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Invalid or expired code');
    } finally {
      setBusy(false);
    }
  };

  const apple = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithApple();
      onSignedIn();
    } catch (e) {
      // User cancel is a normal flow, not an error worth surfacing.
      const code =
        typeof e === 'object' && e !== null && 'code' in e
          ? String((e as { code: unknown }).code)
          : '';
      if (code !== 'ERR_REQUEST_CANCELED') {
        setError(e instanceof Error ? e.message : 'Apple sign-in failed');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Sign in to ecoscan</Text>

          <TextInput
            style={styles.input}
            placeholder="you@example.com"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            value={email}
            editable={!codeSent}
            onChangeText={setEmail}
          />

          {codeSent && (
            <TextInput
              style={styles.input}
              placeholder="6-digit code"
              keyboardType="number-pad"
              value={token}
              onChangeText={setToken}
            />
          )}

          {error && <Text style={styles.error}>{error}</Text>}

          {busy ? (
            <ActivityIndicator style={styles.spinner} />
          ) : codeSent ? (
            <Pressable style={styles.button} onPress={verify}>
              <Text style={styles.buttonText}>Verify</Text>
            </Pressable>
          ) : (
            <Pressable
              style={[styles.button, email.trim().length === 0 && styles.buttonDisabled]}
              disabled={email.trim().length === 0}
              onPress={sendCode}
            >
              <Text style={styles.buttonText}>Send code</Text>
            </Pressable>
          )}

          {Platform.OS === 'ios' && !codeSent && (
            <AppleAuthentication.AppleAuthenticationButton
              style={styles.appleButton}
              cornerRadius={8}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
              onPress={() => {
                void apple();
              }}
            />
          )}

          <Pressable onPress={onClose} style={styles.cancel}>
            <Text style={styles.cancelText}>Not now</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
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
    gap: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  input: {
    borderWidth: 1,
    borderColor: '#d4d4d8',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  button: {
    backgroundColor: '#16a34a',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  appleButton: {
    width: '100%',
    height: 44,
  },
  spinner: {
    marginVertical: 12,
  },
  error: {
    color: '#dc2626',
    fontSize: 13,
  },
  cancel: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  cancelText: {
    color: '#71717a',
    fontSize: 14,
  },
});
