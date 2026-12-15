import { defineConfig, devices } from '@playwright/test';

// E2E da PWA (E6, RNF-06) contra o stack Supabase LOCAL. Precisa do build de produção: o servidor
// de desenvolvimento não gera o service worker. O banco é resetado no globalSetup.
export default defineConfig({
  testDir: './tests/e2e-pwa',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    locale: 'pt-BR',
    serviceWorkers: 'allow',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
