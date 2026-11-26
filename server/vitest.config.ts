import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Tests run against a fresh in-memory SQLite DB — never the dev database.
    // AGENT_MODE=mock guarantees tests NEVER call the live Claude API (no spend),
    // even though dotenv loads ANTHROPIC_API_KEY from .env.
    env: { DATABASE_URL: 'sqlite::memory:', AGENT_MODE: 'mock' },
    fileParallelism: false,
    testTimeout: 30000,
  },
});
