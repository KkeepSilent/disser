# Quick Start

1. Install **Node 24** and **pnpm 12.18.0** (`corepack enable`).
2. `corepack pnpm install --frozen-lockfile`
3. Copy `.env.example` to `.env.local`, specify `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
4. New Supabase: run `supabase-schema.sql`. Existing: apply only missing migrations.
5. `corepack pnpm dev` → open http://127.0.0.1:3000 → log in: `edu` / `123`.

---

[Русский](../getting-started.md) — переключиться на русский
