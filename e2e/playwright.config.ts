import { defineConfig } from '@playwright/test';

/**
 * E2E: full stack in headless Chromium.
 * - API server on :4100, AGENT_MODE=mock (ZERO API spend), own SQLite db, reseeded every run.
 * - Vite dev server on :5173 proxying /api to :4100.
 * The dev Postgres database is never touched.
 */
export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://localhost:5173',
    headless: true,
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'npm run seed && npm run start',
      cwd: '../server',
      url: 'http://localhost:4100/api/health',
      env: {
        ...process.env,
        AGENT_MODE: 'mock',
        DATABASE_URL: 'sqlite:data/e2e.sqlite',
        PORT: '4100',
        // Never load secrets in E2E: dotenv reads a file that does not exist
        // instead of server/.env, and the API key is blanked as a backstop.
        DOTENV_CONFIG_PATH: '.env.none',
        ANTHROPIC_API_KEY: '',
      },
      reuseExistingServer: false,
      timeout: 90_000,
    },
    {
      command: 'npm run dev',
      cwd: '../client',
      url: 'http://localhost:5173',
      env: { ...process.env, VITE_API_TARGET: 'http://localhost:4100' },
      reuseExistingServer: false,
      timeout: 90_000,
    },
  ],
});
