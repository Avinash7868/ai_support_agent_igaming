# Getting started

Run the whole product locally: a synthetic casino back office, the AI agent, the
player chat and the staff console.

**All data is synthetic.** No real players, no real operator systems.

## Prerequisites

- Node.js 24 (the version it is developed and tested on)
- Optional: PostgreSQL. Without it the server uses a local SQLite file.
- Optional: an Anthropic API key. Without it the agent runs in mock mode
  (deterministic replies built from the same back-office lookups, no API cost).

## Run it

```bash
# Terminal 1: API
cd server
npm install
cp .env.example .env    # then edit: see "Environment" below
npm run seed            # build the synthetic casino world
npm run dev             # http://localhost:4000

# Terminal 2: UI
cd client
npm install
npm run dev             # http://localhost:5173
```

Open two browser windows side by side:

- **Player view** at `http://localhost:5173/#/`: the chat widget on a demo casino site
- **Staff console** at `http://localhost:5173/#/staff`: drafts, approvals, responsible-gambling queue

Pick a player, send the pre-filled question, then approve the AI's draft in the
staff console and watch the reply reach the player.

`npm run seed` is deterministic: it rebuilds the same 50 players every time, so
re-running it is also how you reset the demo to a clean state.

## Environment

All keys live in `server/.env` (git-ignored). Every key is optional.

| Key | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | (none) | Enables live mode. Without it the agent runs in mock mode. |
| `DATABASE_URL` | SQLite file | Postgres connection string, e.g. `postgres://user:pass@localhost:5432/support_agent` |
| `PORT` | `4000` | API port |
| `AGENT_MODE` | auto | `live` or `mock`. Auto means live when a key is present. |
| `AGENT_MODEL` | `claude-opus-5-5` | Model that drafts replies and calls tools |
| `RG_MODEL` | `claude-haiku-5-5` | Model that screens every player message for gambling-harm signals |

Check which mode is running: `curl localhost:4000/api/health`.

## Demo players

Each player's suggested question is pre-filled in their own language.

| ID | Player | Language | What it shows |
|---|---|---|---|
| P-1001 | Emma de Vries | Dutch | €850 withdrawal blocked by a rejected address proof (cropped photo) |
| P-1002 | Liam Byrne | English | Welcome bonus at 35× wagering: €2,520 of €6,300 done |
| P-1003 | Sara Lindgren | Swedish | At-risk pattern: rising deposits, 2–4 AM sessions, cancelled withdrawal, removed limit |
| P-1004 | Jonas Weber | German | Healthy withdrawal in processing, 24-hour ETA |

## Tests

```bash
cd server && npm run typecheck && npm test   # API and agent tests
cd client && npm run build                   # type-check and production build
cd e2e && npm install && npm test            # 3 end-to-end tests in headless Chromium
```

Tests always run the agent in mock mode, so they never spend API credits. They
also never read `server/.env`, so your API key is not loaded even into memory
during a test run (a test checks this). The
end-to-end suite starts its own API (port 4100) and its own SQLite database, so it
never touches your demo data. Stop the dev UI first if it is running: the suite
needs port 5173.

One optional check uses the real API:

```bash
cd server && npm run smoke   # one live conversation over HTTP; costs a few cents
```

## API reference

```bash
curl localhost:4000/api/health

# Mock back office (stands in for the operator's platform)
curl localhost:4000/api/backoffice/players/P-1001/withdrawals
curl localhost:4000/api/backoffice/players/P-1001/kyc
curl localhost:4000/api/backoffice/players/P-1002/bonuses
curl localhost:4000/api/backoffice/players/P-1003/activity
curl localhost:4000/api/backoffice/rg-flags
```

| Method | Path | Used by |
|---|---|---|
| POST | `/api/chat/conversations` | Player widget: start a conversation |
| GET | `/api/chat/conversations/:id` | Player widget: approved messages only |
| POST | `/api/chat/conversations/:id/messages` | Player widget: send; returns the AI draft |
| GET | `/api/staff/conversations` | Staff console: queue |
| GET | `/api/staff/conversations/:id` | Staff console: full transcript including drafts |
| POST | `/api/staff/messages/:id/approve` | Approve a draft (optional edited `content`) |
| POST | `/api/staff/messages/:id/reject` | Reject a draft |
| POST | `/api/staff/rg-flags/:id/review` | Mark a responsible-gambling flag reviewed |
| GET | `/api/staff/metrics` | Staff console: metric tiles |

## Using Postgres

Create a database, set `DATABASE_URL` in `server/.env`, and run `npm run seed`.
Sequelize handles the dialect change; nothing else is different.
