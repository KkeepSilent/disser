# Architecture

TradeMind Education follows a layered architecture:

- **Frontend:** Next.js 15 App Router, React 19, Tailwind 3, Recharts
- **Backend:** Next.js serverless functions (API Routes)
- **Database:** Supabase (PostgreSQL + PostgREST)
- **Authentication:** HTTP-only cookie sessions via Supabase

Key modules:

- `Simulator` вЂ” trading interface, chart, order entry
- `Mentor` вЂ” rule-based feedback after each trade
- `UserManagement` вЂ” admin panel for users and balance
- `LiveMarket` вЂ” server-side random price generation with HMAC-SHA-256

[Р СѓСЃСЃРєРёР№](../architecture.md) вЂ” РїРµСЂРµРєР»СЋС‡РёС‚СЊСЃСЏ РЅР° СЂСѓСЃСЃРєРёР№

