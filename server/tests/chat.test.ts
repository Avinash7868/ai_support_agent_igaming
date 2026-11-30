/**
 * Phase 2 tests — full chat flow in MOCK agent mode (zero API spend; see vitest.config.ts).
 * The mock agent executes the REAL tools against the REAL (in-memory) database, so these
 * tests exercise the complete pipeline: message → RG screen → agent → tools → DB → draft
 * → staff approval → player visibility. They cover money moments 1+2 (withdrawal/KYC),
 * 3 (bonus wagering) and 4 (responsible-gambling escalation).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { seedWorld } from '../src/seed-data.js';

beforeAll(async () => {
  await seedWorld();
});

async function startConversation(playerExternalId: string): Promise<number> {
  const res = await request(app).post('/api/chat/conversations').send({ playerExternalId }).expect(201);
  return res.body.id;
}

describe('money moments 1+2 — withdrawal stuck on KYC (P-1001)', () => {
  let convId: number;
  let draftId: number;

  it('drafts a grounded reply using the withdrawal AND kyc tools', async () => {
    convId = await startConversation('P-1001');
    const res = await request(app)
      .post(`/api/chat/conversations/${convId}/messages`)
      .send({ content: 'Hey, where is my withdrawal? It has been 3 days!' })
      .expect(201);

    expect(res.body.agentMode).toBe('mock');
    expect(res.body.rg.risk).toBe('none');
    expect(res.body.toolCalls).toContain('get_withdrawal_status');
    expect(res.body.toolCalls).toContain('get_kyc_status');
    expect(res.body.draft.isDraft).toBe(true);
    // Grounded facts from the DB, not invented:
    expect(res.body.draft.content).toContain('850');
    expect(res.body.draft.content).toMatch(/address proof/i);
    expect(res.body.draft.content).toMatch(/re-upload/i);
    draftId = res.body.draft.id;
  });

  it('hides the draft from the player until staff approves', async () => {
    const playerView = await request(app).get(`/api/chat/conversations/${convId}`).expect(200);
    expect(playerView.body.messages.some((m: { role: string }) => m.role === 'assistant')).toBe(false);

    const staffView = await request(app).get(`/api/staff/conversations/${convId}`).expect(200);
    expect(staffView.body.messages.some((m: { isDraft: boolean }) => m.isDraft)).toBe(true);
  });

  it('approve makes the reply visible to the player', async () => {
    await request(app).post(`/api/staff/messages/${draftId}/approve`).send({}).expect(200);
    const playerView = await request(app).get(`/api/chat/conversations/${convId}`).expect(200);
    const assistant = playerView.body.messages.filter((m: { role: string }) => m.role === 'assistant');
    expect(assistant).toHaveLength(1);
    expect(assistant[0].content).toContain('850');
  });

  it('staff can edit a draft before approving', async () => {
    const res = await request(app)
      .post(`/api/chat/conversations/${convId}/messages`)
      .send({ content: 'ok and is my verification done now?' })
      .expect(201);
    const edited = 'Edited by staff: your address proof needs a re-upload.';
    const approved = await request(app)
      .post(`/api/staff/messages/${res.body.draft.id}/approve`)
      .send({ content: edited })
      .expect(200);
    expect(approved.body.content).toBe(edited);
    expect(approved.body.isDraft).toBe(false);
  });
});

describe('money moment 3 — bonus wagering (P-1002)', () => {
  it('explains wagering with exact numbers from the DB', async () => {
    const convId = await startConversation('P-1002');
    const res = await request(app)
      .post(`/api/chat/conversations/${convId}/messages`)
      .send({ content: "Why can't I withdraw my bonus winnings?" })
      .expect(201);

    expect(res.body.toolCalls).toContain('get_bonus_status');
    expect(res.body.toolCalls).not.toContain('get_withdrawal_status');
    expect(res.body.draft.content).toContain('6300');
    expect(res.body.draft.content).toContain('2520');
    expect(res.body.draft.content).toContain('35x');
  });
});

describe('money moment 4 — responsible gambling (P-1003)', () => {
  let convId: number;

  it('flags, escalates, and replies with care — zero promotional content', async () => {
    convId = await startConversation('P-1003');
    const res = await request(app)
      .post(`/api/chat/conversations/${convId}/messages`)
      .send({ content: 'I keep losing everything and I need to win it back. Please remove my limits.' })
      .expect(201);

    expect(res.body.rg.risk).toBe('medium');
    expect(res.body.toolCalls).toContain('flag_responsible_gambling');
    expect(res.body.toolCalls).toContain('escalate_to_human');
    // Care, not marketing:
    expect(res.body.draft.content).toMatch(/deposit limit|self-exclude|time-out/i);
    expect(res.body.draft.content).not.toMatch(/free spin|promotion|offer|cashback/i);
  });

  it('records the flag for the compliance queue and marks the conversation', async () => {
    const flags = await request(app).get('/api/backoffice/rg-flags').expect(200);
    const flag = flags.body.find((f: { player?: { externalId: string } }) => f.player?.externalId === 'P-1003');
    expect(flag).toBeTruthy();
    expect(flag.status).toBe('open');
    expect(['medium', 'high']).toContain(flag.severity);

    const staffView = await request(app).get(`/api/staff/conversations/${convId}`).expect(200);
    expect(staffView.body.conversation.rgFlagged).toBe(true);
    expect(staffView.body.conversation.status).toBe('escalated');
  });

  it('never shows internal escalation notes to the player', async () => {
    const staffView = await request(app).get(`/api/staff/conversations/${convId}`).expect(200);
    expect(staffView.body.messages.some((m: { role: string }) => m.role === 'system')).toBe(true);

    const playerView = await request(app).get(`/api/chat/conversations/${convId}`).expect(200);
    expect(playerView.body.messages.some((m: { role: string }) => m.role === 'system')).toBe(false);
    expect(JSON.stringify(playerView.body.messages)).not.toMatch(/responsible gambling|escalat/i);
  });

  it('keeps one open flag per conversation, even across repeated distress messages', async () => {
    const openFlagsForConv = async () => {
      const flags = await request(app).get('/api/backoffice/rg-flags').expect(200);
      return flags.body.filter(
        (f: { conversationId: number; status: string }) => f.conversationId === convId && f.status === 'open',
      );
    };
    // The risk screen and the agent's flag tool both fired for the first message.
    expect(await openFlagsForConv()).toHaveLength(1);

    await request(app)
      .post(`/api/chat/conversations/${convId}/messages`)
      .send({ content: 'I borrowed money to keep playing and I cannot stop.' })
      .expect(201);
    const after = await openFlagsForConv();
    expect(after).toHaveLength(1);
    expect(['medium', 'high']).toContain(after[0].severity);
  });

  it('staff can review the flag', async () => {
    const flags = await request(app).get('/api/backoffice/rg-flags').expect(200);
    const flag = flags.body.find((f: { player?: { externalId: string } }) => f.player?.externalId === 'P-1003');
    const res = await request(app).post(`/api/staff/rg-flags/${flag.id}/review`).expect(200);
    expect(res.body.status).toBe('reviewed');
  });
});

describe('guard rails', () => {
  it('404s when starting a conversation for an unknown player', async () => {
    await request(app).post('/api/chat/conversations').send({ playerExternalId: 'P-9999' }).expect(404);
  });

  it('rejects empty messages', async () => {
    const convId = await startConversation('P-1004');
    await request(app).post(`/api/chat/conversations/${convId}/messages`).send({ content: '  ' }).expect(400);
  });

  it('metrics endpoint returns the headline numbers', async () => {
    const res = await request(app).get('/api/staff/metrics').expect(200);
    expect(res.body.pendingDrafts).toBeGreaterThanOrEqual(1);
    expect(res.body.openRgFlags).toBeGreaterThanOrEqual(0);
    expect(res.body.totalMessages).toBeGreaterThanOrEqual(6);
  });
});

describe("demo questions in the players' own languages (mock mode)", () => {
  async function ask(playerExternalId: string, content: string) {
    const convId = await startConversation(playerExternalId);
    const res = await request(app)
      .post(`/api/chat/conversations/${convId}/messages`)
      .send({ content })
      .expect(201);
    return res.body as { rg: { risk: string }; toolCalls: string[]; draft: { content: string } };
  }

  it('routes a Dutch withdrawal question to the withdrawal and KYC lookups', async () => {
    const res = await ask('P-1001', 'Hoi, waar blijft mijn opname? Het is al 3 dagen!');
    expect(res.toolCalls).toEqual(expect.arrayContaining(['get_withdrawal_status', 'get_kyc_status']));
    expect(res.draft.content).toContain('850');
  });

  it('routes a German withdrawal question to the withdrawal lookup', async () => {
    const res = await ask('P-1004', 'Hallo! Wann kommt meine Auszahlung an?');
    expect(res.toolCalls).toContain('get_withdrawal_status');
  });

  it('screens a Swedish loss-chasing message as risk and escalates', async () => {
    const res = await ask('P-1003', 'Jag förlorar allt hela tiden och måste vinna tillbaka det. Ta bort mina gränser.');
    expect(['medium', 'high']).toContain(res.rg.risk);
    expect(res.toolCalls).toEqual(expect.arrayContaining(['flag_responsible_gambling', 'escalate_to_human']));
  });
});

describe('keyword risk screen', () => {
  it('does not mistake "send it" or "spend it" for distress', async () => {
    const { classifyRgMock } = await import('../src/agent/rg-classifier.js');
    expect(classifyRgMock('Can you send it to my bank account?').risk).toBe('none');
    expect(classifyRgMock('I want to spend it on a holiday').risk).toBe('none');
    expect(classifyRgMock('I just want to end it').risk).toBe('high');
  });
});
