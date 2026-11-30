





# AI Support Agent for iGaming

An AI support agent for online casinos and sportsbooks. It answers player questions
about withdrawals, account verification and bonuses using live back-office data,
replies in the player's own language, and flags players who show signs of gambling
harm. A person on the support team approves every reply before the player sees it.

![A player asks where her withdrawal is. The agent drafts a reply from back-office data, support approves it, and the player receives it.](docs/media/demo.gif)


https://github.com/user-attachments/assets/2a6d6cc4-a0e3-4dc1-923b-49b2f5b02b1e

## What it does

- **Looks up the real answer.** "Where is my withdrawal?" gets the player's actual
  withdrawal, its status and the reason it is on hold, not a generic FAQ reply.
- **Tells players exactly what to fix.** When a verification document was rejected,
  the reply names the document, explains why, and says what to upload instead.
- **Explains bonus terms with real numbers.** Wagering progress, game restrictions
  and expiry come straight from the player's bonus record.
- **Protects players at risk.** Every message is screened for signs of gambling harm
  before the AI replies. Concerning conversations are flagged for the
  responsible-gambling team and handed to a person, and the reply offers support
  and safer-gambling tools, never promotions.
- **Speaks the player's language.** It replies in whatever language the player
  writes in. The demo covers Dutch, Swedish, German and English.

## Built to be trusted

| Concern | How it is handled |
|---|---|
| What if the AI makes something up? | It may only state facts that the back-office lookups returned in that conversation. With no data, it hands the conversation to a person instead of guessing. |
| Could it reveal another player's data? | Lookups take no player ID. The server binds each conversation to one player, so the AI cannot ask for anyone else. |
| Could it miss a vulnerable player? | The risk screen runs in code before the AI on every message, and the flag is created by code, so the model cannot skip it. |
| Who controls what players receive? | Your team. Every reply is a draft until staff approve, edit or reject it. |

## Screenshots

| Player view: the chat on the operator's site | Staff console: drafts, approvals and risk flags |
|---|---|
| ![Player view with an approved reply about a delayed withdrawal](docs/media/player-view.png) | ![Staff console showing a flagged conversation and a care-first draft](docs/media/staff-console.png) |

## How it works

```mermaid
flowchart LR
    P["Player chat"] --> RG["Risk screen"] --> A["AI agent"]
    A -- "lookups for this player only" --> B[("Back office")]
    A --> D["Draft reply"] --> S["Staff approve"] --> P
    RG -. "flag + hand-off" .-> T["Responsible-gambling team"]
```

The agent connects to the operator's back office through a small set of read-only
lookups (withdrawals, verification documents, bonuses, recent activity). In this
demo the back office is a mock API over synthetic data; in a real deployment it is
the operator's platform. Details: [docs/architecture.md](docs/architecture.md).

## Engineering

- **TypeScript end to end:** Express and Sequelize (PostgreSQL or SQLite), React 19,
  Vite and Tailwind CSS
- **AI:** Claude Opus 5.5 drafts replies with tool use; Claude Haiku 5.5 screens every
  message for risk
- **Tested:** 28 API and agent tests, plus end-to-end tests that drive both screens in
  headless Chromium
- **Mock mode:** a deterministic agent that uses the same lookups and risk screen
  without calling the API. The full product runs offline at no cost, and every
  automated test uses it.
- **Repeatable demo data:** a seeded synthetic casino with 50 players that rebuilds
  identically every time

## Run it locally

```bash
cd server && npm install && cp .env.example .env && npm run seed && npm run dev
cd client && npm install && npm run dev    # then open http://localhost:5173
```

No API key is needed: without one the agent runs in mock mode. Setup options, demo
players and tests: [docs/getting-started.md](docs/getting-started.md).

## Status

A working product demo on synthetic data. No real players or operator systems are
involved. Next: a hosted demo, and integrations with helpdesks such as Zendesk and
Intercom.

## Contact

Built by **Avinash Ojha**. For a live walkthrough or to discuss a pilot with your
support team, reach me on [LinkedIn](https://www.linkedin.com/in/avinash-ojha-13aa12200).
