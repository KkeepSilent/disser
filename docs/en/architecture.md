# Architecture

TradeMind Education is a single Rust server:

- **Web server:** Axum; pages rendered on the server with maud; HTML forms work without JavaScript
- **Live screen:** a small script (`assets/app.js`) polls `POST /ui/simulator` once a second and swaps in server-rendered HTML fragments
- **Chart:** candlesticks and volume drawn on the server as SVG ([chart.rs](https://github.com/KkeepSilent/disser/blob/main/src/chart.rs))
- **Database:** Supabase (PostgreSQL + PostgREST), accessed only by the server with the secret key
- **Authentication:** HTTP-only cookie sessions; staff passwords hashed with scrypt (compatible with the previous version)

Key modules:

- `market.rs` — scenarios, HMAC-SHA-256 price path, the single live RPC
- `mentor.rs` — rule-based feedback after each trade
- `routes/api.rs` — JSON API (same routes and responses as before)
- `routes/ui.rs`, `pages.rs`, `admin.rs` — pages, forms, staff dashboard and lesson editor

Tests run against an in-memory PostgREST mock and cover every route; parity tests check that price paths and password hashes match the previous Node.js implementation.

[Русский](../ru/architecture.md) — переключиться на русский
