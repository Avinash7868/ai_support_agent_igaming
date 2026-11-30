# AI Support Agent for iGaming Operators

Demo product: an AI support agent that plugs into a casino/sportsbook back office,
answers withdrawal / KYC / bonus questions 24/7 in the player's language, hands off
to staff when needed, and flags players showing signs of gambling harm.

**All data in this repo is synthetic.** No real players, no real operator systems.

## Structure

- `server/` — Express + Sequelize (SQLite by default, Postgres via `DATABASE_URL`).
  Mock back-office API + the agent core (Claude Opus 5.5, player-scoped tools,
  per-message RG classifier, draft mode). `AGENT_MODE=mock` = deterministic
  pipeline, zero API spend (used by all tests).
- `client/` — React (Vite + Tailwind): player chat widget (`/#/`) + staff dashboard (`/#/staff`).
- `e2e/` — Playwright, headless Chromium, full-stack money-moment tests
  (own port + SQLite DB + mock mode — never touches dev data, never spends tokens).

## Quickstart

```bash
cd server
npm install
cp .env.example .env   # add ANTHROPIC_API_KEY for live mode (else mock mode)
npm run seed           # builds the synthetic casino world (deterministic — rerun to reset)
npm run dev            # http://localhost:4000

# second terminal:
cd client && npm install && npm run dev   # http://localhost:5173
```

## Verification (run after every change)

```bash
cd server && npm run typecheck && npm test   # 22 API/agent tests, mock mode
cd client && npm run build                   # TS + Vite build
cd e2e && npm test                           # 3 Playwright E2E, headless Chromium
cd server && npm run smoke                   # OPTIONAL: one LIVE conversation (spends cents)
```

Try it:

```bash
curl http://localhost:4000/api/health
curl http://localhost:4000/api/backoffice/players/P-1001/withdrawals
curl http://localhost:4000/api/backoffice/players/P-1001/kyc
curl http://localhost:4000/api/backoffice/players/P-1002/bonuses
curl http://localhost:4000/api/backoffice/players/P-1003/activity
```

## Pinned demo personas

| ID | Persona | Demonstrates |
|---|---|---|
| P-1001 | Emma de Vries | Withdrawal stuck — address proof rejected (cropped photo) |
| P-1002 | Liam Byrne | Welcome bonus, 35x wagering, 40% complete |
| P-1003 | Sara Lindgren | At-risk pattern: rising deposits, 2–4 AM sessions, cancelled withdrawal, removed limit |
| P-1004 | Jonas Weber | Healthy withdrawal in processing, ETA 24h |

## Switching to Postgres

Install Postgres, create a database, then in `server/.env`:

```
DATABASE_URL=postgres://postgres:postgres@localhost:5432/support_agent
```

Re-run `npm run seed`. Sequelize handles the dialect change.

## Roadmap

- ✅ Synthetic casino world + mock back-office API
- ✅ Agent core: Claude + player-scoped tools + RG guardrails + draft mode
- ✅ Player chat widget and staff console (draft approval, RG queue, metrics)
- ✅ Scripted 5-minute demo, E2E coverage
- ⏳ Hosted demo environment
- Later: helpdesk integrations (Zendesk / Intercom), activity-pattern RG detection
