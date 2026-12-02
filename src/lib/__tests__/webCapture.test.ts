import { describe, expect, it, vi } from 'vitest';

// expo-image-manipulator pulls in expo internals that need __DEV__; mock it
// (canUseWebCamera never touches it).
vi.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: {} }));

import { canUseWebCamera } from '../webCapture';

describe('canUseWebCamera', () => {
  it('returns false when mediaDevices is missing (insecure context / old browser)', () => {
    expect(canUseWebCamera(undefined as unknown as Navigator)).toBe(false);
    expect(
      canUseWebCamera({} as unknown as Navigator)
    ).toBe(false);
  });

  it('returns true when getUserMedia is available', () => {
    const nav = {
      mediaDevices: { getUserMedia: () => Promise.resolve(null) },
    } as unknown as Navigator;
    expect(canUseWebCamera(nav)).toBe(true);
  });
});
