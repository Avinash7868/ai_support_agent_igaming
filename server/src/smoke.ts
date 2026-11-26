/**
 * LIVE smoke test — spends real API tokens (one short conversation, a few cents).
 * Run MANUALLY with `npm run smoke` against a running server in live mode.
 * NOT part of `npm test` (tests run in mock mode with zero spend).
 */
const BASE = process.env.SMOKE_BASE ?? 'http://localhost:4000';
const PLAYER = process.argv[2] ?? 'P-1001';
const MESSAGE = process.argv[3] ?? 'Hi, where is my withdrawal? It has been 3 days already!';

async function main() {
  const health = await (await fetch(`${BASE}/api/health`)).json();
  console.log('Health:', health);
  if (health.agentMode !== 'live') {
    console.error('Server is not in live mode — set ANTHROPIC_API_KEY in server/.env and restart. Aborting (no spend).');
    process.exit(1);
  }

  const conv = await (await fetch(`${BASE}/api/chat/conversations`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ playerExternalId: PLAYER }),
  })).json();
  console.log(`Conversation #${conv.id} for ${PLAYER}`);

  console.log(`\n> Player: ${MESSAGE}`);
  const started = Date.now();
  const res = await fetch(`${BASE}/api/chat/conversations/${conv.id}/messages`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ content: MESSAGE }),
  });
  const body = await res.json();
  if (!res.ok) {
    console.error('FAILED:', res.status, body);
    process.exit(1);
  }
  console.log(`\n[${((Date.now() - started) / 1000).toFixed(1)}s, mode=${body.agentMode}, rg=${body.rg.risk}]`);
  console.log('Tools used:', body.toolCalls.join(', ') || '(none)');
  console.log(`\n< Draft reply:\n${body.draft.content}`);
}

main().catch((err) => { console.error(err); process.exit(1); });
