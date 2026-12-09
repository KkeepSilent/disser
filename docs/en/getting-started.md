# Quick Start

1. Install **Rust 1.85+** (`rustup`).
2. Copy `.env.example` to `.env.local`, specify `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
3. Apply schema: `supabase-schema.sql`, then missing migrations from `supabase/migrations/`; seed lessons with `supabase/seed-learning.sql`.
4. `cargo run` → http://127.0.0.1:3000 → access: `edu` / `123`.
5. Create the first administrator: `cargo run -- bootstrap-admin` (credentials go to `.local/admin-credentials.json`).
6. Run the tests: `cargo test` (no Supabase needed).

[Русский](../ru/getting-started.md) — переключиться на русский
