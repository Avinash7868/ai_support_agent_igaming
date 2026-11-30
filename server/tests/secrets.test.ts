/**
 * Tests must never hold the real API key, not even in memory: vitest.config.ts points
 * dotenv at a non-existent file and blanks the key. Importing the app runs
 * `dotenv/config`, so these checks run after the point where .env would be loaded.
 */
import { describe, expect, it } from 'vitest';
import '../src/app.js';
import { agentMode } from '../src/agent/rg-classifier.js';

describe('test environment holds no secrets', () => {
  it('has not loaded the API key from .env', () => {
    expect(process.env.ANTHROPIC_API_KEY ?? '').toBe('');
  });

  it('runs the agent in mock mode', () => {
    expect(agentMode()).toBe('mock');
  });
});
