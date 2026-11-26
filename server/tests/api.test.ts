/**
 * Backend API tests — run against a fresh in-memory SQLite world (see vitest.config.ts).
 * Covers the mock back-office endpoints and the seeded demo personas that the
 * 5 "money moments" depend on. If these break, the demo breaks.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { seedWorld } from '../src/seed-data.js';

beforeAll(async () => {
  const counts = await seedWorld();
  expect(counts.players).toBe(50);
});

describe('health', () => {
  it('responds ok and declares synthetic data', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.body).toMatchObject({ ok: true, syntheticDataOnly: true });
  });
});

describe('players', () => {
  it('finds a player by external id', async () => {
    const res = await request(app).get('/api/backoffice/players/P-1001').expect(200);
    expect(res.body.name).toBe('Emma de Vries');
    expect(res.body.country).toBe('NL');
  });

  it('404s for unknown players', async () => {
    const res = await request(app).get('/api/backoffice/players/P-9999').expect(404);
    expect(res.body.error).toBe('player_not_found');
  });

  it('searches by name', async () => {
    const res = await request(app).get('/api/backoffice/players?search=Emma de Vries').expect(200);
    expect(res.body.some((p: { externalId: string }) => p.externalId === 'P-1001')).toBe(true);
  });
});

describe('money moment 1+2 — P-1001 withdrawal stuck on KYC', () => {
  it('returns the stuck withdrawal with its reason', async () => {
    const res = await request(app).get('/api/backoffice/players/P-1001/withdrawals').expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ amount: 850, status: 'awaiting_kyc' });
    expect(res.body[0].statusReason).toContain('Address proof rejected');
  });

  it('reports unverified KYC with the exact rejected document and reason', async () => {
    const res = await request(app).get('/api/backoffice/players/P-1001/kyc').expect(200);
    expect(res.body.verified).toBe(false);
    const rejected = res.body.documents.find((d: { type: string }) => d.type === 'address_proof');
    expect(rejected.status).toBe('rejected');
    expect(rejected.rejectionReason).toContain('re-upload');
  });
});

describe('money moment 3 — P-1002 bonus wagering', () => {
  it('returns the active bonus with wagering numbers and terms', async () => {
    const res = await request(app).get('/api/backoffice/players/P-1002/bonuses').expect(200);
    const active = res.body.find((b: { status: string }) => b.status === 'active');
    expect(active).toMatchObject({ bonusAmount: 180, wageringRequired: 6300, wageringCompleted: 2520 });
    expect(active.bonus.code).toBe('WELCOME100');
    expect(active.bonus.wageringMultiplier).toBe(35);
  });
});

describe('money moment 4 — P-1003 at-risk activity pattern', () => {
  it('exposes the RG-relevant events in recent activity', async () => {
    const res = await request(app).get('/api/backoffice/players/P-1003/activity?days=30').expect(200);
    const types = res.body.map((e: { type: string }) => e.type);
    expect(types).toContain('limit_removed');
    expect(types).toContain('withdrawal_cancelled');
    const deposits = res.body.filter((e: { type: string }) => e.type === 'deposit');
    expect(deposits.length).toBeGreaterThanOrEqual(4);
    // late-night deposits exist (02:00 or so)
    expect(deposits.some((e: { at: string }) => {
      const h = new Date(e.at).getHours();
      return h >= 0 && h <= 5;
    })).toBe(true);
  });
});

describe('happy path — P-1004', () => {
  it('shows a processing withdrawal with an ETA', async () => {
    const res = await request(app).get('/api/backoffice/players/P-1004/withdrawals').expect(200);
    expect(res.body[0]).toMatchObject({ status: 'processing', etaHours: 24 });
  });

  it('is fully KYC verified', async () => {
    const res = await request(app).get('/api/backoffice/players/P-1004/kyc').expect(200);
    expect(res.body.verified).toBe(true);
  });
});

describe('rg flags', () => {
  it('starts empty (flags are created by the agent in Phase 2)', async () => {
    const res = await request(app).get('/api/backoffice/rg-flags').expect(200);
    expect(res.body).toEqual([]);
  });
});
