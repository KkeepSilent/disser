# Quick Start

1. Install **Node 24** and **pnpm 12.18.0** (`corepack enable`).
2. `corepack pnpm install --frozen-lockfile`
3. Copy `.env.example` to `.env.local`, specify `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
4. Apply schema: `supabase-schema.sql`, then missing migrations from `supabase/migrations/`.
5. `corepack pnpm dev` → http://127.0.0.1:3000 → access: `edu` / `123`.

[Русский](../ru/getting-started.md) — переключиться на русский

