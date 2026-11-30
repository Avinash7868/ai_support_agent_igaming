import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Tests run against a fresh in-memory SQLite DB, never the dev database.
    // AGENT_MODE=mock guarantees tests never call the live Claude API (no spend).
    // Tests never load secrets: dotenv is pointed at a file that does not exist,
    // so .env (and the API key in it) is never read, and the key is blanked too.
    env: {
      DATABASE_URL: 'sqlite::memory:',
      AGENT_MODE: 'mock',
      DOTENV_CONFIG_PATH: '.env.none',
      ANTHROPIC_API_KEY: '',
    },
    fileParallelism: false,
    testTimeout: 30000,
  },
});
