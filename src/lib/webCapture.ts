// Web-only capture support: decide between live camera and a file-picker
// fallback, and turn a picked file into the same (<=1024px, base64 JPEG)
// payload the camera path hands to the identify flow.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

// Must match CameraView's MAX_EDGE — the identify function takes the same
// downscaled payload either way.
const MAX_EDGE = 1024;
const JPEG_QUALITY = 0.8;

export function canUseWebCamera(
  nav?: Pick<Navigator, 'mediaDevices'>
): boolean {
  if (!nav || typeof nav.mediaDevices === 'undefined') return false;
  return typeof nav.mediaDevices.getUserMedia === 'function';
}

// Read a File's natural dimensions via an Image element (works in browsers;
// ImageManipulator needs the target size before render).
async function imageDimensions(uri: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => reject(new Error('could not read image'));
    img.src = uri;
  });
}

export async function fileToBase64Jpeg(
  file: File
): Promise<{ base64: string; uri: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const { w, h } = await imageDimensions(objectUrl);
    const context = ImageManipulator.manipulate(objectUrl);
    if (Math.max(w, h) > MAX_EDGE) {
      // One dimension only — the other scales proportionally (same as the
      // camera path's toBase64Jpeg).
      if (w >= h) context.resize({ width: MAX_EDGE });
      else context.resize({ height: MAX_EDGE });
    }
    const rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      compress: JPEG_QUALITY,
      format: SaveFormat.JPEG,
      base64: true,
    });
    // objectURL is revoked in finally AFTER saveAsync completes; uri returned
    // is the manipulator's own output, not the revoked input.
    return { base64: saved.base64 ?? '', uri: saved.uri };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
