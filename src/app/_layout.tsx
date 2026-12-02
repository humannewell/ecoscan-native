import { useEffect } from 'react';
import * as WebBrowser from 'expo-web-browser';
import { Stack, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

// Complete the OAuth in-app-browser session when the app cold-starts on the
// ecoscan:// return URL (expo-web-browser contract; no-op in Expo Go).
WebBrowser.maybeCompleteAuthSession();

function AppTree() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider style={{ flex: 1 }}>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
        </Stack>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

// Root stack: the (tabs) shell is the only group in v0 — later flows push over it.
export default function RootLayout() {
  const pathname = usePathname();
  const router = useRouter();

  // Web only: first visit lands on the welcome hero; returning visitors go
  // straight in. Deep links (/scan, …) stay put.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (pathname !== '/') return;
    try {
      if (!window.localStorage.getItem('eco-welcomed')) {
        router.replace('/welcome');
      }
    } catch {
      // storage unavailable (private mode) — skip the welcome gate
    }
  }, [pathname, router]);

  if (Platform.OS === 'web') {
    return (
      <div id="eco-web-root" className="eco-dotgrid">
        <AppTree />
      </div>
    );
  }
  return <AppTree />;
}
