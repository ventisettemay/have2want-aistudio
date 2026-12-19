import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.{test,spec}.{ts,tsx,js,jsx}'],
    exclude: ['node_modules/**', 'dist/**', 'HAVE2WANT-PLUS_v2.0_2026-12-16/**'],
    setupFiles: ['./tests/setup.ts'],
    env: {
      // Placeholder: la Web API key reale arriva da env, mai dal repository.
      VITE_FIREBASE_API_KEY: 'test-firebase-web-api-key',
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: [
        'src/lib/politicalGlobeTexture.ts',
        'src/lib/piSdkService.ts',
        'src/lib/communityRewardsService.ts'
      ],
      exclude: ['node_modules/**', 'dist/**'],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
