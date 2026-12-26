import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

const DEFAULT_API_PROXY_TARGET = 'http://localhost:8080';

/**
 * Backend origin for the dev proxy (#133). `API_PROXY_TARGET` comes from the shell or a `.env*`
 * file next to this config. It has no `VITE_` prefix, so it never reaches the browser bundle.
 * Only an http(s) origin is accepted: a path would be put in front of `/v1`.
 */
function apiProxyTarget(mode: string): string {
  // '.' is where Vite itself reads .env files when no root is set; `npm run dev` runs in this folder.
  const value = loadEnv(mode, '.', 'API_PROXY_TARGET').API_PROXY_TARGET?.trim() || DEFAULT_API_PROXY_TARGET;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`API_PROXY_TARGET must be a URL such as ${DEFAULT_API_PROXY_TARGET} (got "${value}").`);
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`API_PROXY_TARGET must be an http(s) origin without a path, such as ${DEFAULT_API_PROXY_TARGET} (got "${value}").`);
  }
  return url.origin;
}

export default defineConfig(({ command, mode }) => ({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    // Dev and preview servers only (preview reuses server.proxy): /v1/... is forwarded unchanged to
    // the backend, as nginx does in production. Builds and tests don't read API_PROXY_TARGET.
    ...(command === 'serve' && mode !== 'test' ? { proxy: { '/v1': { target: apiProxyTarget(mode) } } } : {}),
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
    coverage: {
      // Coverage gate for S3-27. The 50% line threshold comes from the Sprint 3 brief.
      // Scope and metric follow S3-23.
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**'],
      // lcov.info is for SonarQube (S4-30), with paths from the repository root.
      reporter: ['text', 'json-summary', 'html', ['lcovonly', { projectRoot: '..' }]],
      reportsDirectory: './coverage',
      thresholds: {
        lines: 50,
      },
    },
  },
}));
