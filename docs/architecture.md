# Architecture

How the support agent works, and why it is built this way.

## Overview

```mermaid
flowchart LR
    P["Player chat widget<br/>(React)"] --> S
    T["Staff console<br/>(React)"] --> S
    subgraph S["Express server"]
        direction TB
        R["RG screen<br/>Claude Haiku 5.5"] --> A["Agent<br/>Claude Opus 5.5 + tools"]
    end
    A -- "player-scoped tools" --> B[("Back office<br/>withdrawals · KYC · bonuses · activity")]
    S --> D[("Conversations · messages · RG flags")]
```

Two processes: the React client (Vite) and one Express server. The agent lives
inside the server. The "AI" is a set of model calls whose tools query the back
office, so a separate AI service would add deployment and network complexity
without adding capability.

The back office here is a mock REST layer over a synthetic database. In a real
deployment it is replaced by the operator's platform API. That boundary is kept
explicit on purpose: the agent only knows what the back office returns.

## Life of a player message

```mermaid
sequenceDiagram
    participant W as Player widget
    participant S as Server
    participant RG as RG screen (Haiku)
    participant AG as Agent (Opus)
    participant BO as Back office
    participant C as Staff console

    W->>S: player message
    S->>S: store message
    S->>RG: classify for gambling-harm signals
    RG-->>S: risk none / low / medium / high
    opt risk is medium or high
        S->>S: create RG flag (in code, not by the model)
    end
    S->>AG: conversation + player context
    loop until the reply is ready (max 6 rounds)
        AG->>BO: tool calls, e.g. get_withdrawal_status
        BO-->>AG: facts for this player only
    end
    AG-->>S: reply
    S->>S: store as draft (hidden from the player)
    C->>S: staff approves, edits or rejects
    S-->>W: approved reply becomes visible
```

## Safety by design

These guarantees come from the architecture, not only from instructions to the
model.

**Answers come from data, not from the model's memory.** The agent may state an
account fact (amount, status, date, document problem) only if a tool returned it
in this conversation. With no tool result, it says it will check with the team
and escalates.

**One player per conversation, by construction.** Tools take no player ID. The
server binds every tool call to the player who owns the conversation, so the
model cannot look up another player's data even if a message tries to make it.

**At-risk players are flagged before the agent replies.** Every player message
goes through a fast classifier first. Medium or high risk creates a compliance
flag in code, so the flag exists whatever the model does next. The agent is then
told to reply with care: no bonuses or promotions, and information about deposit
limits, time-outs and self-exclusion. If the classifier call fails, a keyword
screen takes over, so a flag is never silently skipped.

**A human approves every reply.** Replies are stored as drafts that players
cannot see. Staff approve, edit or reject them in the console. Switching simple
question types to automatic replies later is a configuration change, not a
rebuild.

**Failures go to a human.** If the model declines to answer, runs out of tool
rounds or errors, the conversation is escalated instead of sending a guess.

**Read-only by default.** The agent cannot approve withdrawals, verify documents,
credit bonuses or change limits. It explains the next step and escalates when an
account change is needed.

## Tools

| Tool | Returns |
|---|---|
| `get_withdrawal_status` | The player's withdrawals with status, reason and ETA |
| `get_kyc_status` | Each verification document with its status and rejection reason |
| `get_bonus_status` | Active bonuses with wagering progress, game restrictions and expiry |
| `get_recent_activity` | Recent deposits, sessions and limit changes |
| `escalate_to_human` | Hands the conversation to staff with a reason |
| `flag_responsible_gambling` | Records an additional compliance flag |

Tools use strict input schemas. When the model calls several tools at once, all
results go back together in a single turn.

## Languages

The agent replies in the language of the player's latest message, as a human
support agent would. When a message has no clear language ("ok", "?", a number),
it continues in the language of the conversation, or falls back to the language
on the player's account.

In mock mode, replies are English templates whatever the input language, but
intent detection and the risk screen recognise Dutch, German and Swedish as well
as English, so the demo questions reach the right lookups. The keyword screen is
also the live classifier's fallback, so those languages stay covered if the
classifier call fails.

## Mock mode

With `AGENT_MODE=mock` (or no API key), a deterministic pipeline replaces the
model calls. It still detects intent, calls the real tools against the real
database and screens for risk, then fills reply templates. The full product
works offline and at no cost, and all automated tests use it, so the test suite
never spends API credits.

## Data model

**Synthetic back office.** In production these are replaced by the operator's API.

| Table | Why it exists |
|---|---|
| `players` | Every lookup starts here; carries language, VIP level and responsible-gambling settings |
| `withdrawals` | Payout pipeline (`pending_review → awaiting_kyc → processing → approved → paid`) with the reason the agent quotes |
| `kyc_documents` | One row per document type, with the rejection reason that tells the player what to re-upload |
| `bonuses`, `player_bonuses` | Bonus terms and per-player wagering progress, so answers come with exact numbers |
| `activity_events` | Deposits, sessions and limit changes, so risk patterns are visible in data |

**Product tables.** These stay in production.

| Table | Why it exists |
|---|---|
| `conversations` | One thread per chat; status drives the staff queue |
| `chat_messages` | Full transcript; `isDraft` is the draft-mode mechanism |
| `rg_flags` | The compliance record: who, why, severity, review status |

The seed uses a fixed random seed, so `npm run seed` always builds the same 50
players. Demos are repeatable and tests can rely on exact values.

## Stack

| Layer | Choice |
|---|---|
| Language | TypeScript (strict) across server and client |
| Server | Express, Sequelize ORM |
| Database | PostgreSQL, or SQLite when no `DATABASE_URL` is set |
| AI | Anthropic API: Claude Opus 5.5 (agent), Claude Haiku 5.5 (risk screen) |
| Client | React 19, Vite, Tailwind CSS v4 |
| Tests | Vitest + Supertest (API), Playwright in headless Chromium (end to end) |
