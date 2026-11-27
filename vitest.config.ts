import { defineConfig } from 'vitest/config';

// Client tests only. The Deno tests under supabase/functions/_shared run via
// `deno test --allow-env` (see T4), not vitest.
export default defineConfig({
  test: {
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    environment: 'node',
  },
});
