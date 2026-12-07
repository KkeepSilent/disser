# Architecture

TradeMind Education follows a layered architecture:

- **Frontend:** Next.js 15 App Router, React 19, Tailwind 3, Recharts
- **Backend:** Next.js serverless functions (API Routes)
- **Database:** Supabase (PostgreSQL + PostgREST)
- **Authentication:** HTTP-only cookie sessions via Supabase

Key modules:

- `Simulator` — trading interface, chart, order entry
- `Mentor` — rule-based feedback after each trade
- `UserManagement` — admin panel for users and balance
- `LiveMarket` — server-side random price generation with HMAC-SHA-256

[Русский](../ru/architecture.md) — переключиться на русский

