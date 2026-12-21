# Architecture

## Scope
MarketLab is an educational environment for learning exchange trading with virtual funds, practice, tests and AI guidance. It is not a real-money exchange.

## Stack
- Next.js: web interface and server-side application logic.
- Supabase: authentication, PostgreSQL, access control and persistent application data.
- OpenAI API: previously used for AI assistance; verify the active implementation and model configuration.
- Telegram: planned integration; verify current implementation before changing it.

Avoid introducing extra paid infrastructure by default. Verify framework versions, deployment setup, routes and package scripts in the repository.

## Logical boundaries
| Domain | Responsibility |
|---|---|
| Identity | Authenticated identity, profile, platform roles |
| Wallet | Authoritative balances of virtual currencies |
| Trading | Asset selection, execution, order integrity |
| Portfolio | Holdings, positions, history, valuation derived from authoritative data |
| Education | Lessons, tests, progress, practice access |
| B2B | Classes, membership, separate practice, private feedback, class-only content |
| Engagement | Profile statistics, streak, achievements, rewards |
| Telegram | Account linking and notification preferences |
| AI | Educational guidance and limited, scoped context |

These are conceptual boundaries, not claims about existing folders or services.

## Data flow and invariants
- Browser → authenticated server/API → database with verified access checks.
- Wallet and trading share the same personal balances, not duplicated ledgers.
- Portfolio is a derived view; it must not create another independently mutable balance.
- B2B class activity has its own scope; personal trades and portfolios must remain unchanged.
- AI and Telegram may access only the data required by the authenticated request.

## Cross-cutting rules
Keep secrets on the server. Validate input, authorize every resource access, enforce data isolation, handle failures, and use idempotency for retryable mutations. Use database constraints and transactions for consistency. Avoid logging tokens, private notes or full sensitive payloads.

See DATABASE.md for data integrity and module docs for behavior. Inspect actual code and migrations before selecting implementation details.
