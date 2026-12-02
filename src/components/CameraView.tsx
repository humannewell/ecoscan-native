// Camera capture for the Scan tab. Handles permission states (explainer +
// settings deep-link on denial), takes a picture and downscales to <=1024px
// base64 JPEG before handing it to the scan flow for the identify call.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useRef, useState } from 'react';
import { Platform } from 'react-native';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { canUseWebCamera, fileToBase64Jpeg } from '../lib/webCapture';

// Upper bound on the longest image edge sent to the identify edge function —
// classifiers do not need more and the upload payload stays small.
const MAX_EDGE = 1024;
const JPEG_QUALITY = 0.8;

interface CameraViewProps {
  onCaptured: (imageBase64: string, imageUri: string) => void;
  // When true the shutter does not capture; onLockedPress runs instead
  // (used to prompt sign-in at capture time).
  locked?: boolean;
  onLockedPress?: () => void;
}

export default function CameraCapture({
  onCaptured,
  locked = false,
  onLockedPress,
}: CameraViewProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [capturing, setCapturing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Mobile-web blank-preview workaround: remount the camera via key.
  const [reloadKey, setReloadKey] = useState(0);
  const [pickerError, setPickerError] = useState<string | null>(null);
  // No getUserMedia (insecure context / unsupported browser) -> photo picker.
  const showWebPicker =
    Platform.OS === 'web' && !canUseWebCamera(navigator as Navigator);

  const handleShutter = async () => {
    if (locked) {
      onLockedPress?.();
      return;
    }
    if (capturing) return;
    setCapturing(true);
    try {
      const photo = await cameraRef.current?.takePictureAsync({
        base64: true,
        quality: JPEG_QUALITY,
        skipProcessing: true,
      });
      if (!photo) return;
      const base64 = await toBase64Jpeg(photo);
      onCaptured(base64, photo.uri);
    } finally {
      setCapturing(false);
    }
  };

  const handlePickerPress = () => {
    if (locked) {
      onLockedPress?.();
      return;
    }
    fileInputRef.current?.click();
  };

  // Web without camera support -> photo picker producing the same payload
  // the camera path hands to the identify flow.
  if (showWebPicker) {
    return (
      <View style={[styles.container, styles.center]}>
        <input
          ref={fileInputRef as React.RefObject<HTMLInputElement>}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            // Reset so re-picking the same file fires change again.
            e.target.value = '';
            if (!file) return;
            setPickerError(null);
            setCapturing(true);
            fileToBase64Jpeg(file)
              .then((r) => onCaptured(r.base64, r.uri))
              .catch(() => setPickerError('Could not read that photo. Try another.'))
              .finally(() => setCapturing(false));
          }}
        />
        {pickerError && <Text style={styles.retryText}>{pickerError}</Text>}
        {capturing ? (
          <ActivityIndicator />
        ) : (
          <Pressable
            onPress={handlePickerPress}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.shutterPressed,
              locked && styles.primaryButtonAlone,
            ]}
          >
            <Text style={styles.primaryButtonText}>
              {locked ? 'Sign in to scan' : 'Choose a photo'}
            </Text>
          </Pressable>
        )}
      </View>
    );
  }

  // Permission still loading (null) or already granted -> camera UI.
  if (permission === null) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={[styles.container, styles.center, styles.permissionBox]}>
        <Text style={styles.permissionTitle}>Camera access needed</Text>
        <Text style={styles.permissionBody}>
          We use the camera only to photograph items you want to recycle.
          Photos are processed to identify the material — nothing is stored
          without your scan.
        </Text>
        {permission.canAskAgain && (
          <Pressable style={styles.primaryButton} onPress={requestPermission}>
            <Text style={styles.primaryButtonText}>Try Again</Text>
          </Pressable>
        )}
        <Pressable
          style={[
            styles.primaryButton,
            !permission.canAskAgain && styles.primaryButtonAlone,
          ]}
          onPress={() => Linking.openSettings()}
        >
          <Text style={styles.primaryButtonText}>Open Settings</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {Platform.OS === 'web' && (
        <Pressable onPress={() => setReloadKey((k) => k + 1)}>
          <Text style={styles.retryText}>Camera not loading? Retry</Text>
        </Pressable>
      )}
      <CameraView
        key={reloadKey}
        ref={cameraRef}
        style={styles.camera}
        facing="back"
        mode="picture"
      />
      <View style={styles.shutterRow}>
        <Pressable
          style={({ pressed }) => [
            styles.shutter,
            pressed && styles.shutterPressed,
            locked && styles.shutterLocked,
          ]}
          onPress={handleShutter}
          disabled={capturing}
        >
          {capturing ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.shutterLabel}>
              {locked ? 'Sign in to scan' : 'Scan'}
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

// Downscales the capture so the longest edge is <= MAX_EDGE and returns the
// JPEG payload as raw base64 (no data: prefix — the identify function takes
// the bare string). Skips manipulation when the photo is already small enough
// and carries base64 from takePictureAsync.
async function toBase64Jpeg(photo: {
  uri: string;
  width: number;
  height: number;
  base64?: string;
}): Promise<string> {
  const longEdge = Math.max(photo.width, photo.height);
  if (longEdge <= MAX_EDGE && photo.base64) return photo.base64;

  const context = ImageManipulator.manipulate(photo.uri);
  if (longEdge > MAX_EDGE) {
    // One dimension only — the other scales proportionally.
    if (photo.width >= photo.height) context.resize({ width: MAX_EDGE });
    else context.resize({ height: MAX_EDGE });
  }
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({
    compress: JPEG_QUALITY,
    format: SaveFormat.JPEG,
    base64: true,
  });
  return saved.base64 ?? '';
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  camera: { flex: 1 },
  // Mobile-web blank-preview mitigation (expo#35279) — remount hint above the
  // shutter.
  retryText: {
    color: '#A0A0A0',
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 8,
  },
  permissionBox: { backgroundColor: '#F5F5F4', gap: 16 },
  permissionTitle: { fontSize: 20, fontWeight: '600', color: '#111' },
  permissionBody: {
    fontSize: 15,
    lineHeight: 21,
    color: '#555',
    textAlign: 'center',
  },
  primaryButton: {
    backgroundColor: '#111',
    borderRadius: 12,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  primaryButtonAlone: { backgroundColor: '#444' },
  primaryButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  shutterRow: {
    position: 'absolute',
    bottom: 32,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  shutter: {
    width: 160,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(17,17,17,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterPressed: { transform: [{ scale: 0.96 }], opacity: 0.8 },
  shutterLocked: { width: 200, backgroundColor: 'rgba(0,0,0,0.9)' },
  shutterLabel: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
