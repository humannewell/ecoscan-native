import { useRouter } from 'expo-router';
import Head from 'expo-router/head';
import { Platform } from 'react-native';

// Web-first-visit hero. Never navigated to on native; guarded below so a
// stray deep link can't render it there. Rendered with plain DOM elements —
// this build of react-native-web drops the `className` prop on RN primitives.
export default function Welcome() {
  const router = useRouter();

  if (Platform.OS !== 'web') return null;

  const start = () => {
    try {
      window.localStorage.setItem('eco-welcomed', '1');
    } catch {
      // storage unavailable (private mode) — proceed anyway
    }
    router.replace('/');
  };

  return (
    <div className="eco-welcome">
      <Head>
        <title>EcoScan</title>
      </Head>

      {/* Wordmark */}
      <div className="eco-wm eco-rise eco-rise-wm">
        <span className="eco-dot" aria-hidden="true" />
        <span className="eco-wordmark">EcoScan</span>
      </div>

      {/* Display heading + CTA */}
      <div className="eco-center">
        <span className="eco-display eco-display-l1 eco-rise eco-rise-1">
          Scan.
        </span>
        <span className="eco-display eco-display-l2 eco-rise eco-rise-2">
          Recycle.
        </span>
        <span className="eco-display eco-display-l3 eco-rise eco-rise-3">
          Watch your impact add up.
        </span>
        <button
          type="button"
          className="eco-cta eco-rise eco-rise-cta"
          onClick={start}
        >
          Start scanning
        </button>
      </div>

      {/* Honesty line */}
      <div className="eco-footwrap">
        <span className="eco-foot eco-rise eco-rise-foot">
          Web preview — the full experience ships on iOS.
        </span>
      </div>
    </div>
  );
}
